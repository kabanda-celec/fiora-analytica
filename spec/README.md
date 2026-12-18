# Specification workspace

This directory will contain the Fiora Analytica specification. There are currently **no ratified normative requirements**.

## Proposed document layout

- `overview.md` — purpose, scope, terminology, and use cases.
- `data-model.md` — core entities and their semantics.
- `formats/` — serialization and schema definitions.
- `security-privacy.md` — threat model, minimization, consent, and sensitive data.
- `compatibility.md` — versioning, extensions, and migration rules.

Documents will be added when there is a concrete proposal and review plan, rather than filled with premature requirements.

## Maturity labels

- **Exploratory:** collects questions and use cases; not a design commitment.
- **Draft:** proposed behavior open for review; may change incompatibly.
- **Candidate:** technically reviewed and implemented by at least two independent implementations before stabilization is considered.
- **Stable:** versioned normative requirements with compatibility policy and conformance tests.
- **Deprecated:** superseded or scheduled for removal, with migration guidance.

A document must state its maturity and version. Only **Stable** requirements are normative. Where normative terminology is needed, use RFC 2119 terms consistently and define their scope.
