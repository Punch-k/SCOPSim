# SCOPSim architecture

## Today
| File | Role |
|---|---|
| `play/scenarios/automotive.js` | Industry scenario pack: pure data (markets, demand, seasonality, products, suppliers, freight, cities, starting stock, rivals) |
| `play/engine.js` | Core engine: helpers, `initGame`, `advanceWeek`, layer registries; reads only the active pack |
| `play/index.html` | UI: React 18 (in-browser Babel), D3 + TopoJSON map, Firebase Auth (Google sign-in) and Firestore saves |
| `tests/engine.test.js` | `node tests/engine.test.js`: golden season, seed determinism, save-and-reload replay; runs on every push |

**Engine:** `advanceWeek(game, decisions) → game` is a discrete-time weekly model. One call runs:
- material arrivals and quantity-break pricing;
- inbound freight with random transit delays;
- production capped by plant hours and materials;
- shipments to DCs;
- regional price-elasticity demand against three rivals, with a service-level memory;
- carrying, handling and demurrage costs;
- the utilization penalty and the logistics budget variance.

Randomness comes from a seeded generator whose state is saved with each game. Each week appends a history record with the results, plus utilization, inventory by site and lost sales for the charts.

**Data:** `scopsim_sessions/{uid}` holds `game`, `dec`, `decisionLog` and `past` (archived seasons). Firestore rules allow:
- the owning student to read and write their own game;
- instructor emails to read all games;
- `scopsim_trials` to accept create-only demo requests.

## Target: one shared engine, three layers

```
            ┌──────────────────────────── Cohort config (instructor) ───────────────────────────┐
            │ scenario · streams on/off · weeks · restart policy · grading weights · start date │
            └───────────────────────────────────────────────────────────────────────────────────┘
 Industry layer      scenario pack: products, BOM, suppliers, markets and demand curves, rivals, events
 Functional streams  stream module: decision panels, extra controls, reports, scoring weights
 Core engine         weekly tick over shared state: flows (materials → plant → DCs → customers), cash, scoring
```

| Layer | Owns | Examples |
|---|---|---|
| **Core engine** | State shape, weekly tick, stochastic draws, accounting, scoring, history | `advanceWeek`, seeded RNG, ledger |
| **Industry scenario pack** | Pure data plus small hooks: products, BOM, suppliers and freight tables, market map and seasonality, rival profiles, scripted events | Automotive parts manufacturing (current), FMCG baby products, data center energy |
| **Functional stream module** | Which decisions a learner controls in depth, which reports and charts they see, how their score is weighted | Logistics and operations (current), Marketing (segmentation, positioning, pricing, promotion, channels, forecasting), Finance, People, Product development, General management |

**Rules for the split**
- The core engine never names an industry: it reads everything from the active scenario pack.
- A stream never changes the physics. It exposes controls, adds reports, and changes score weights and what is auto-piloted for learners outside that stream.
- In a unified course every stream is on. In a deeper-stream course, controls outside the learner's stream run on a sensible auto-policy.

## Migration steps
1. **Done.** Scenario and stream registries in `play/index.html`; each saved game records `scenario` and `stream`.
2. **Done.** Automotive data in `play/scenarios/automotive.js`, engine in `play/engine.js`, regression tests against a recorded golden season (any engine change that alters results must update the golden file on purpose).
3. Cohort config document (`scopsim_cohorts/{code}`), with join codes and per-cohort instructor lists in the rules.
4. Marketing stream: segments, positioning, channel mix and a forecasting panel. Auto-policy for logistics when marketing is the focus.
5. Second scenario pack (FMCG baby products): short shelf life, retailer promotions, safety-stock pressure.
6. Event system (port strike, supplier failure, demand spike) driven by the scenario pack and triggerable by the instructor.
7. Build step (Vite) once there is more than one file of logic, so in-browser Babel can go.
