import { describe, it, expect } from 'vitest';
import { priceParking } from '../src/pricingEngine';
import { PricingRuleSet, PricingRequest, Instant, money } from '../src';

function instantAt(dateStr: string): Instant {
  return { value: new Date(dateStr) };
}

const ruleSet: PricingRuleSet = {
  currency: 'USD',
  baseRules: [
    {
      kind: 'flat',
      id: 'early-bird',
      label: 'Early bird before 9am, max 8h',
      appliesWhen: { dayCategory: 'weekday' },
      timeWindow: { startMinuteOfDay: 0, endMinuteOfDay: 9 * 60 },
      price: money(12, 'USD'),
      maxDurationMinutes: 8 * 60,
    },
    {
      kind: 'hourly',
      id: 'standard-hourly',
      label: 'Standard hourly',
      appliesWhen: { dayCategory: 'weekday' },
      hourlyRate: money(5, 'USD'),
      roundUpToHour: true,
      minimumCharge: money(5, 'USD'),
      dailyCap: money(30, 'USD'),
    },
  ],
  discountRules: [
    {
      kind: 'percentage-discount',
      id: 'vip-10',
      label: 'VIP 10% off',
      appliesWhen: { customerTier: 'vip' },
      percentage: 0.1,
      maxDiscountAmount: 5,
    },
    {
      kind: 'fixed-discount',
      id: 'staff-5',
      label: 'Staff $5 off',
      appliesWhen: { customerTier: 'staff' },
      amount: money(5, 'USD'),
    },
  ],
};

const weekdayResolver = () => 'weekday' as const;

describe('priceParking', () => {
  it('applies early bird flat rate when conditions are met', () => {
    const request: PricingRequest = {
      vehicleType: 'car',
      customerTier: 'standard',
      entry: instantAt('2024-01-02T07:30:00Z'),
      exit: instantAt('2024-01-02T14:30:00Z'),
      dayCategoryResolver: weekdayResolver,
    };

    const result = priceParking(ruleSet, request);

    expect(result.baseAmount.amount).toBe(12);
    expect(result.appliedBaseRule?.id).toBe('early-bird');
    expect(result.finalAmount.amount).toBe(12);
  });

  it('falls back to hourly rule when early bird max duration exceeded', () => {
    const request: PricingRequest = {
      vehicleType: 'car',
      customerTier: 'standard',
      entry: instantAt('2024-01-02T07:30:00Z'),
      exit: instantAt('2024-01-02T16:00:00Z'),
      dayCategoryResolver: weekdayResolver,
    };

    const result = priceParking(ruleSet, request);

    // duration ≈ 8.5h => rounded up to 9h * $5 = $45, capped at $30
    expect(result.baseAmount.amount).toBe(30);
    expect(result.appliedBaseRule?.id).toBe('standard-hourly');
    expect(result.finalAmount.amount).toBe(30);
  });

  it('applies VIP percentage discount with cap', () => {
    const request: PricingRequest = {
      vehicleType: 'car',
      customerTier: 'vip',
      entry: instantAt('2024-01-02T10:00:00Z'),
      exit: instantAt('2024-01-02T18:00:00Z'),
      dayCategoryResolver: weekdayResolver,
    };

    const result = priceParking(ruleSet, request);

    // 8h rounded => 8 * $5 = $40, capped to $30
    expect(result.baseAmount.amount).toBe(30);

    // 10% of 30 is 3, below maxDiscountAmount=5
    expect(result.discounts).toHaveLength(1);
    expect(result.discounts[0].id).toBe('vip-10');
    expect(result.discounts[0].discountAmount.amount).toBe(3);

    expect(result.finalAmount.amount).toBe(27);
  });

  it('applies staff fixed discount but not below zero', () => {
    const request: PricingRequest = {
      vehicleType: 'car',
      customerTier: 'staff',
      entry: instantAt('2024-01-02T10:00:00Z'),
      exit: instantAt('2024-01-02T11:00:00Z'),
      dayCategoryResolver: weekdayResolver,
    };

    const result = priceParking(ruleSet, request);

    expect(result.baseAmount.amount).toBe(5);
    expect(result.finalAmount.amount).toBe(0);
  });

  it('throws when no base rule applies', () => {
    const emptyRules: PricingRuleSet = {
      currency: 'USD',
      baseRules: [],
    };

    const request: PricingRequest = {
      vehicleType: 'car',
      customerTier: 'standard',
      entry: instantAt('2024-01-02T10:00:00Z'),
      exit: instantAt('2024-01-02T11:00:00Z'),
      dayCategoryResolver: weekdayResolver,
    };

    expect(() => priceParking(emptyRules, request)).toThrowError('No applicable base pricing rule found');
  });
});


