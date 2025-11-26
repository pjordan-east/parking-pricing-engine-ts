import { priceParking, money, type PricingRuleSet, type PricingRequest, type Instant } from './index';

const instant = (iso: string): Instant => ({ value: new Date(iso) });

const rules: PricingRuleSet = {
  currency: 'USD',
  baseRules: [
    {
      kind: 'hourly',
      id: 'standard-hourly',
      label: 'Standard hourly (rounded up, capped per day)',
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
  ],
};

const request: PricingRequest = {
  vehicleType: 'car',
  customerTier: 'vip',
  entry: instant('2024-01-02T10:00:00Z'),
  exit: instant('2024-01-02T18:00:00Z'),
  dayCategoryResolver: () => 'weekday',
};

const breakdown = priceParking(rules, request);

// Simple console output for manual runs
// eslint-disable-next-line no-console
console.log('Duration (minutes):', breakdown.duration.minutes);
// eslint-disable-next-line no-console
console.log('Base amount:', breakdown.baseAmount);
// eslint-disable-next-line no-console
console.log('Discounts:', breakdown.discounts);
// eslint-disable-next-line no-console
console.log('Final amount:', breakdown.finalAmount);


