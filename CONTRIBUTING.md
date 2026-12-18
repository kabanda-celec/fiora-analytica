# Contributing to Fiora Analytica

Thanks for your interest in improving an open analytics ecosystem. Contributions may include specification proposals, documentation, examples, schemas, tests, and implementations.

## Before you start

1. Search existing issues and pull requests to avoid duplicating work.
2. For a substantial change, open an issue or discussion first so the problem and scope can be agreed before implementation.
3. Keep proposals focused. Explain the problem, users affected, alternatives, compatibility impact, and privacy implications.

## Pull requests

- Use a focused branch and a descriptive title.
- Explain what changed, why, and how it was validated.
- Link related issues or proposals.
- Update relevant documentation and examples with behavior changes.
- Do not include credentials, personal data, or production analytics payloads.
- Keep normative language (`MUST`, `SHOULD`, `MAY`) for specification text and use it consistently with [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119).

A maintainer may request changes, ask for a separate proposal, or defer a change until the specification direction is clearer. No contribution is automatically accepted by opening a pull request.

## Specification proposals

Proposals should state whether they affect the data model, transport, semantics, privacy, security, or compatibility. Breaking changes require an explicit migration path and versioning discussion. See [`spec/README.md`](spec/README.md) for maturity labels.

## Tests and documentation

Include reproducible examples and tests for implementation changes. For specification changes, include positive and negative examples where useful. Do not present an unratified proposal as a stable requirement.

## Licensing

By submitting a contribution, you agree that it is provided under the repository's Apache-2.0 license. You retain copyright in your contribution.
