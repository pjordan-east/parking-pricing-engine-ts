## Parking Pricing Engine (TypeScript)

A small but expressive **TypeScript parking pricing engine** intended as a portfolio-quality demo.  
It showcases strong typing, discriminated unions, value objects, and a clean pricing API with tests.

### What this project is

- **Library-style pricing engine**: no HTTP server, just a reusable function that you can call from any Node/TypeScript app.
- **Domain-driven flavour**: explicit value objects (`Money`, `Duration`, `Instant`) and domain enums (`VehicleType`, `CustomerTier`, `DayCategory`).
- **Rules, not if/else chains**: pricing is expressed as data (`PricingRuleSet`) instead of hard‑coded branching logic.

### Production-readiness

- **Strict TypeScript**: `strict` mode, unused checks, declaration output, and clean `npm run typecheck`.
- **Tests**: Vitest suite covering flat rates, hourly rules, discounts, caps, and error cases.
- **Linting**: ESLint flat config for `src` and `tests` (`npm run lint`).
- **Build output**: compiled JS and `.d.ts` files in `dist/`, wired via `main` and `types` in `package.json`.

### Getting started

```bash
cd parking-pricing-engine-ts
npm install

# Run tests
npm test

# Lint and type-check
npm run lint
npm run typecheck

# Build the library (outputs to dist/)
npm run build
```

To run the small console demo:

```bash
npm run demo
```

### Core concepts

- **`PricingRuleSet`**: defines the currency, base rules, and discount rules.
- **`PricingRequest`**: describes a parking session (`entry`, `exit`, `vehicleType`, `customerTier`) plus a `dayCategoryResolver`.
- **`priceParking`**: pure function that returns a `PricingBreakdown` containing:
  - `baseAmount`
  - `discounts` (array)
  - `finalAmount`
  - `duration`
  - `appliedBaseRule`

### Example usage (as a library)

```ts
import {
  priceParking,
  money,
  type PricingRuleSet,
  type PricingRequest,
  type Instant,
} from "parking-pricing-engine-ts";

const rules: PricingRuleSet = {
  currency: "USD",
  baseRules: [
    {
      kind: "hourly",
      id: "standard-hourly",
      label: "Standard hourly (rounded up, capped per day)",
      appliesWhen: { dayCategory: "weekday" },
      hourlyRate: money(5, "USD"),
      roundUpToHour: true,
      minimumCharge: money(5, "USD"),
      dailyCap: money(30, "USD"),
    },
  ],
  discountRules: [
    {
      kind: "percentage-discount",
      id: "vip-10",
      label: "VIP 10% off",
      appliesWhen: { customerTier: "vip" },
      percentage: 0.1,
      maxDiscountAmount: 5,
    },
  ],
};

const instant = (iso: string): Instant => ({ value: new Date(iso) });

const request: PricingRequest = {
  vehicleType: "car",
  customerTier: "vip",
  entry: instant("2024-01-02T10:00:00Z"),
  exit: instant("2024-01-02T18:00:00Z"),
  dayCategoryResolver: () => "weekday",
};

const breakdown = priceParking(rules, request);

console.log(breakdown.finalAmount); // { amount: 27, currency: 'USD' }
```

### Architecture at a glance

- **`src/types.ts`**: domain model and rule types (value objects, discriminated unions, `PricingRuleSet`, `PricingRequest`, `PricingBreakdown`).
- **`src/pricingEngine.ts`**: pure pricing logic (`priceParking`) plus helpers for money, durations, and rule/discount evaluation.
- **`src/index.ts`**: library entrypoint re-exporting types and the engine.
- **`src/demo.ts`**: small script wiring up a rule set and logging a sample breakdown.
- **`tests/pricingEngine.test.ts`**: Vitest tests that exercise the engine in realistic scenarios.

### Using this in your own codebase

- **As a standalone repo**: clone, run the scripts above, and import from the built `dist/` directory in another project.
- **As a package**:
  - Rename the `"name"` field in `package.json` if needed.
  - Optionally publish to npm and install via `npm install <your-package-name>`.
  - Wire up CI (e.g. GitHub Actions) to run `npm test`, `npm run lint`, and `npm run typecheck` on each push.

