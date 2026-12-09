# Yardline

A construction fleet and equipment platform: tracking, telemetry, projects, logistics, rentals and usage-based billing for owned, rented-in and rented-out equipment.

**Live:** [Proposal](https://i-redspector.github.io/yardline/proposal/) · [Interactive prototype](https://i-redspector.github.io/yardline/prototype/) · [Proposal PDF](submission/Yardline-proposal.pdf)

This repository is a contest submission. It holds the technical proposal, a working interactive prototype, and reference code for the two parts that decide billing accuracy: the J1939 decoder and the hours-ledger rating engine.

| Folder | What it is | How to check it |
|---|---|---|
| [`proposal/`](proposal/index.html) | The technical proposal: architecture, stack, data model, device integration, billing calculations, alerts, recovery plans, workflows, UI, security, scaling, roadmap, effort, risks | Open `proposal/index.html`, or `submission/Yardline-proposal.pdf` |
| [`prototype/`](prototype/index.html) | Interactive front end with simulated data: live map, alerts, recovery plan, hours and billing, projects, field apps, devices, customer portal | Open `prototype/index.html` in a browser; no build step |
| [`reference/billing/`](reference/billing) | Python: append-only hours ledger, rental rating (time and meter bases), supplier invoice reconciliation, chargebacks | `cd reference/billing && python -m pytest` (17 tests); `python -m yardline_billing.example` prints the worked examples |
| [`reference/j1939/`](reference/j1939) | Go: 29-bit identifier parsing, key PGNs and SPN scaling, not-available and error handling, DM1 faults, BAM reassembly | `cd reference/j1939 && go test ./...` (13 tests) |
| [`db/`](db) | PostgreSQL 16 + PostGIS + TimescaleDB schema with ledger triggers and row-level security | `psql -f db/schema.sql`, then `db/smoke_test.sql` |
| [`deploy/`](deploy) | Phase 1 container layout (Compose), mirrored on ECS by Terraform | Reference only; service images are built in phase 1 |
| [`submission/`](submission) | PDF of the proposal and full-resolution screenshots | |

## The short version

- **One hours ledger drives billing.** CAN-bus and tracker data become daily, append-only ledger entries with a productive/idle split, quality flag and evidence. Rentals, chargebacks, supplier reconciliation and utilisation all read the approved ledger. Corrections are new entries approved by a second person.
- **Buy trackers, own the decoding.** Commercial CAN trackers, Traccar for protocols in phase 1, Go gateways at scale, one normalised message contract in between.
- **Modular monolith.** FastAPI for business logic, Go for ingestion and stream processing, NATS JetStream, one PostgreSQL with PostGIS and TimescaleDB.
- **Alerts with a cost and a next step**, delivered within 60 s at p95 with receipts and fallback channels.
- **Three phases, about 64 weeks, about 350 person-weeks.**

Worked example from the engine: a rented excavator invoice billed at $10,907.38 rates to $8,821.48 from the approved ledger; $2,085.90 is disputed with evidence (rent past call-off, overtime not supported by engine hours, damage waiver on the inflated rent).

Company, people, suppliers and figures in the examples and the prototype are invented for illustration.
