/**
 * Core domain types for the parking pricing engine.
 * The goal is to be expressive, intention-revealing, and fully type-safe.
 */

// ---- Value Objects ----

export type CurrencyCode = "USD" | "EUR" | "GBP";

export interface Money {
  readonly amount: number; // stored in major units e.g. 12.50
  readonly currency: CurrencyCode;
}

export interface Duration {
  /** Duration in minutes */
  readonly minutes: number;
}

export interface Instant {
  /** JavaScript Date wrapper to keep domain pure. */
  readonly value: Date;
}

// ---- Domain Enums / Discriminated Unions ----

export type VehicleType = "car" | "motorcycle" | "truck";

export type CustomerTier = "standard" | "vip" | "staff";

export type DayCategory = "weekday" | "weekend" | "holiday";

export interface TimeOfDayWindow {
  /** Inclusive start in minutes-from-midnight, e.g. 8:30 => 8 * 60 + 30 */
  readonly startMinuteOfDay: number;
  /** Exclusive end in minutes-from-midnight */
  readonly endMinuteOfDay: number;
}

export interface RuleContext {
  readonly vehicleType: VehicleType;
  readonly customerTier: CustomerTier;
  readonly dayCategory: DayCategory;
  readonly entry: Instant;
  readonly exit: Instant;
}

// ---- Pricing Rules ----

/** Flat rate regardless of time spent (within a maxDuration if provided). */
export interface FlatRateRule {
  readonly kind: "flat";
  readonly id: string;
  readonly label?: string;
  readonly appliesWhen?: Partial<
    Pick<RuleContext, "vehicleType" | "customerTier" | "dayCategory">
  >;
  readonly timeWindow?: TimeOfDayWindow;
  readonly price: Money;
  /** Optional: only valid up to this duration (in minutes). */
  readonly maxDurationMinutes?: number;
}

/** Per-hour pricing with optional caps and minimums. */
export interface HourlyRateRule {
  readonly kind: "hourly";
  readonly id: string;
  readonly label?: string;
  readonly appliesWhen?: Partial<
    Pick<RuleContext, "vehicleType" | "customerTier" | "dayCategory">
  >;
  readonly timeWindow?: TimeOfDayWindow;
  readonly hourlyRate: Money;
  /** Round up to the next full hour if true; otherwise bill pro rata. */
  readonly roundUpToHour?: boolean;
  readonly minimumCharge?: Money;
  readonly dailyCap?: Money;
}

/** Percentage-based discount applied after base price calculation. */
export interface PercentageDiscountRule {
  readonly kind: "percentage-discount";
  readonly id: string;
  readonly label?: string;
  readonly appliesWhen?: Partial<
    Pick<RuleContext, "vehicleType" | "customerTier" | "dayCategory">
  >;
  /** 0–1 (e.g. 0.1 for 10% off). */
  readonly percentage: number;
  /** Optional maximum discount in the same currency as the base price. */
  readonly maxDiscountAmount?: number;
}

/** Fixed-amount discount (e.g. staff or VIP voucher). */
export interface FixedDiscountRule {
  readonly kind: "fixed-discount";
  readonly id: string;
  readonly label?: string;
  readonly appliesWhen?: Partial<
    Pick<RuleContext, "vehicleType" | "customerTier" | "dayCategory">
  >;
  readonly amount: Money;
}

export type BasePricingRule = FlatRateRule | HourlyRateRule;
export type DiscountRule = PercentageDiscountRule | FixedDiscountRule;

export interface PricingRuleSet {
  readonly currency: CurrencyCode;
  readonly baseRules: readonly BasePricingRule[];
  readonly discountRules?: readonly DiscountRule[];
}

// ---- Engine Inputs / Outputs ----

export interface PricingRequest {
  readonly vehicleType: VehicleType;
  readonly customerTier: CustomerTier;
  readonly entry: Instant;
  readonly exit: Instant;
  readonly dayCategoryResolver: (instant: Instant) => DayCategory;
}

export interface AppliedRule {
  readonly id: string;
  readonly kind: PricingRule["kind"];
  readonly label?: string;
  readonly contribution: Money;
}

export interface AppliedDiscount {
  readonly id: string;
  readonly kind: DiscountRule["kind"];
  readonly label?: string;
  readonly discountAmount: Money;
}

export interface PricingBreakdown {
  readonly currency: CurrencyCode;
  readonly baseAmount: Money;
  readonly discounts: readonly AppliedDiscount[];
  readonly finalAmount: Money;
  readonly duration: Duration;
  readonly appliedBaseRule: AppliedRule | null;
}

export type PricingRule = BasePricingRule | DiscountRule;

// ---- Utility Type-Level Helpers ----

/** Exhaustive check helper: ensures all discriminated unions are handled. */
export function assertNever(x: never, message = "Unexpected object"): never {
  throw new Error(message + ": " + JSON.stringify(x));
}
