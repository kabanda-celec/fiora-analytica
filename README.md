# Fiora Analytica

**An open, interoperable analytics specification and reference ecosystem.**

Fiora Analytica aims to make analytics data and behavior easier to understand, exchange, validate, and implement across tools. The long-term goal is a community-led standard with a practical reference ecosystem—not a claim that a standard already exists.

> **Project status: incubation.** This repository establishes the project foundation. No normative specification or compatibility guarantees have been ratified yet.

## Why this project

Analytics systems often use incompatible event models, naming conventions, schemas, and semantics. Fiora Analytica will explore a shared foundation so that teams can move analytics data between products without losing meaning.

## Design principles

- **Open and vendor-neutral:** no single product or provider defines the ecosystem.
- **Interoperable:** specify portable semantics and formats before product-specific behavior.
- **Privacy-conscious:** collect only what is needed and document sensitive-data handling.
- **Extensible:** allow evolution without breaking existing implementations unnecessarily.
- **Testable:** pair normative requirements with examples and conformance tests.
- **Accessible to implementers:** make the specification understandable and practical.

## Project map

- [`spec/`](spec/README.md) — proposed specification structure and status model.
- [`architecture/`](architecture/README.md) — design constraints and architecture notes.
- [`schemas/`](schemas/README.md) — machine-readable schemas, when adopted.
- [`reference/`](reference/README.md) — reference implementation plans.
- [`sdks/`](sdks/README.md) — language SDK plans.
- [`conformance/`](conformance/README.md) — future validation suites.
- [`examples/`](examples/README.md) — illustrative usage and sample data.
- [`docs/`](docs/README.md) — user and contributor documentation.

## Getting involved

Start with [CONTRIBUTING.md](CONTRIBUTING.md), then open an issue for a question, proposal, or implementation idea. Please distinguish a proposal from an accepted requirement: only material marked **Stable** in a versioned specification is normative.

## Governance and safety

See [GOVERNANCE.md](GOVERNANCE.md) for the current decision process, [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community expectations, and [SECURITY.md](SECURITY.md) for private vulnerability reporting.

## License

Fiora Analytica is licensed under the [Apache License 2.0](LICENSE).
