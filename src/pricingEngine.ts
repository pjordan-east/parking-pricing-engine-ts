import {
  AppliedDiscount,
  AppliedRule,
  BasePricingRule,
  DiscountRule,
  Duration,
  Instant,
  Money,
  PercentageDiscountRule,
  FixedDiscountRule,
  PricingBreakdown,
  PricingRequest,
  PricingRuleSet,
  assertNever,
} from "./types";

// ---- Generic Money helpers (pure, side-effect free) ----

export function money(amount: number, currency: Money["currency"]): Money {
  return { amount, currency };
}

export function addMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new Error(`Currency mismatch: ${a.currency} vs ${b.currency}`);
  }
  return money(roundToCents(a.amount + b.amount), a.currency);
}

export function subtractMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new Error(`Currency mismatch: ${a.currency} vs ${b.currency}`);
  }
  return money(roundToCents(a.amount - b.amount), a.currency);
}

export function multiplyMoney(a: Money, factor: number): Money {
  return money(roundToCents(a.amount * factor), a.currency);
}

function roundToCents(value: number): number {
  return Math.round(value * 100) / 100;
}

// ---- Time & duration helpers ----

export function durationBetween(entry: Instant, exit: Instant): Duration {
  const diffMs = exit.value.getTime() - entry.value.getTime();
  if (diffMs <= 0) {
    throw new Error("Exit time must be after entry time");
  }
  const minutes = Math.ceil(diffMs / 60000);
  return { minutes };
}

export function minuteOfDay(instant: Instant): number {
  const d = instant.value;
  return d.getHours() * 60 + d.getMinutes();
}

// ---- Rule matching ----

function baseRuleApplies(
  rule: BasePricingRule,
  ctx: PricingRequest & { dayCategory: string; duration: Duration }
): boolean {
  if (rule.appliesWhen) {
    const { vehicleType, customerTier, dayCategory } = rule.appliesWhen;
    if (vehicleType && vehicleType !== ctx.vehicleType) return false;
    if (customerTier && customerTier !== ctx.customerTier) return false;
    if (dayCategory && dayCategory !== ctx.dayCategory) return false;
  }

  if (rule.timeWindow) {
    const entryMinute = minuteOfDay(ctx.entry);
    const { startMinuteOfDay, endMinuteOfDay } = rule.timeWindow;
    if (entryMinute < startMinuteOfDay || entryMinute >= endMinuteOfDay) {
      return false;
    }
  }

  if ("maxDurationMinutes" in rule && rule.maxDurationMinutes != null) {
    if (ctx.duration.minutes > rule.maxDurationMinutes) {
      return false;
    }
  }

  return true;
}

function discountRuleApplies(
  rule: DiscountRule,
  ctx: PricingRequest & { dayCategory: string }
): boolean {
  if (!rule.appliesWhen) return true;
  const { vehicleType, customerTier, dayCategory } = rule.appliesWhen;
  if (vehicleType && vehicleType !== ctx.vehicleType) return false;
  if (customerTier && customerTier !== ctx.customerTier) return false;
  if (dayCategory && dayCategory !== ctx.dayCategory) return false;
  return true;
}

// ---- Base pricing evaluation ----

function applyFlatRule(
  rule: Extract<BasePricingRule, { kind: "flat" }>,
  currency: Money["currency"],
  duration: Duration
): AppliedRule | null {
  if (rule.price.currency !== currency) {
    throw new Error(
      `Rule ${rule.id} currency mismatch: ${rule.price.currency} vs ${currency}`
    );
  }
  if (rule.maxDurationMinutes && duration.minutes > rule.maxDurationMinutes) {
    return null;
  }
  return {
    id: rule.id,
    kind: rule.kind,
    label: rule.label,
    contribution: rule.price,
  };
}

function applyHourlyRule(
  rule: Extract<BasePricingRule, { kind: "hourly" }>,
  currency: Money["currency"],
  duration: Duration
): AppliedRule {
  if (rule.hourlyRate.currency !== currency) {
    throw new Error(
      `Rule ${rule.id} currency mismatch: ${rule.hourlyRate.currency} vs ${currency}`
    );
  }

  const hours = duration.minutes / 60;
  const billableHours = rule.roundUpToHour ? Math.ceil(hours) : hours;
  let charge = multiplyMoney(rule.hourlyRate, billableHours);

  if (rule.minimumCharge) {
    if (rule.minimumCharge.currency !== currency) {
      throw new Error(
        `Rule ${rule.id} minimumCharge currency mismatch: ${rule.minimumCharge.currency} vs ${currency}`
      );
    }
    if (charge.amount < rule.minimumCharge.amount) {
      charge = rule.minimumCharge;
    }
  }

  if (rule.dailyCap) {
    if (rule.dailyCap.currency !== currency) {
      throw new Error(
        `Rule ${rule.id} dailyCap currency mismatch: ${rule.dailyCap.currency} vs ${currency}`
      );
    }
    if (charge.amount > rule.dailyCap.amount) {
      charge = rule.dailyCap;
    }
  }

  return {
    id: rule.id,
    kind: rule.kind,
    label: rule.label,
    contribution: charge,
  };
}

function evaluateBaseRule(
  rule: BasePricingRule,
  currency: Money["currency"],
  duration: Duration
): AppliedRule | null {
  switch (rule.kind) {
    case "flat":
      return applyFlatRule(rule, currency, duration);
    case "hourly":
      return applyHourlyRule(rule, currency, duration);
    default:
      return assertNever(rule);
  }
}

// ---- Discount evaluation ----

function applyPercentageDiscount(
  rule: PercentageDiscountRule,
  baseAmount: Money
): AppliedDiscount | null {
  if (rule.percentage <= 0) return null;
  if (rule.percentage > 1) {
    throw new Error(`Rule ${rule.id} percentage must be between 0 and 1`);
  }

  const rawDiscount = baseAmount.amount * rule.percentage;
  const cappedDiscount =
    rule.maxDiscountAmount != null
      ? Math.min(rawDiscount, rule.maxDiscountAmount)
      : rawDiscount;
  if (cappedDiscount <= 0) return null;

  const discountMoney = money(
    roundToCents(cappedDiscount),
    baseAmount.currency
  );

  return {
    id: rule.id,
    kind: rule.kind,
    label: rule.label,
    discountAmount: discountMoney,
  };
}

function applyFixedDiscount(
  rule: FixedDiscountRule,
  baseAmount: Money
): AppliedDiscount | null {
  if (rule.amount.currency !== baseAmount.currency) {
    throw new Error(
      `Rule ${rule.id} currency mismatch: ${rule.amount.currency} vs ${baseAmount.currency}`
    );
  }
  if (rule.amount.amount <= 0) return null;

  const discountAmount = Math.min(rule.amount.amount, baseAmount.amount);
  const discountMoney = money(
    roundToCents(discountAmount),
    baseAmount.currency
  );

  if (discountMoney.amount <= 0) return null;

  return {
    id: rule.id,
    kind: rule.kind,
    label: rule.label,
    discountAmount: discountMoney,
  };
}

function evaluateDiscountRule(
  rule: DiscountRule,
  baseAmount: Money
): AppliedDiscount | null {
  switch (rule.kind) {
    case "percentage-discount":
      return applyPercentageDiscount(rule, baseAmount);
    case "fixed-discount":
      return applyFixedDiscount(rule, baseAmount);
    default:
      return assertNever(rule);
  }
}

// ---- Public API: main pricing function ----

export function priceParking(
  rules: PricingRuleSet,
  request: PricingRequest
): PricingBreakdown {
  const { currency, baseRules, discountRules = [] } = rules;

  const duration = durationBetween(request.entry, request.exit);
  const dayCategory = request.dayCategoryResolver(request.entry);

  const ctx = { ...request, dayCategory, duration };

  const applicableBaseRules = baseRules.filter((r) => baseRuleApplies(r, ctx));
  if (!applicableBaseRules.length) {
    throw new Error("No applicable base pricing rule found");
  }

  const evaluatedBaseRules = applicableBaseRules
    .map((rule) => evaluateBaseRule(rule, currency, duration))
    .filter((r): r is AppliedRule => r != null);

  if (!evaluatedBaseRules.length) {
    throw new Error("All applicable base rules yielded null charges");
  }

  const bestBaseRule = evaluatedBaseRules.reduce((best, current) =>
    current.contribution.amount < best.contribution.amount ? current : best
  );

  const baseAmount = bestBaseRule.contribution;

  const applicableDiscounts: AppliedDiscount[] = discountRules
    .filter((r) => discountRuleApplies(r, { ...request, dayCategory }))
    .map((rule) => evaluateDiscountRule(rule, baseAmount))
    .filter((d): d is AppliedDiscount => d != null);

  const totalDiscount = applicableDiscounts.reduce<Money>(
    (sum, d) => addMoney(sum, d.discountAmount),
    money(0, currency)
  );

  const finalAmount = subtractMoney(baseAmount, totalDiscount);

  return {
    currency,
    baseAmount,
    discounts: applicableDiscounts,
    finalAmount,
    duration,
    appliedBaseRule: bestBaseRule,
  };
}
