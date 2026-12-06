---
name: blog-docs
description: Create or update documentation under docs/ in astro-blog (architecture, references, design proposals, and ADRs) using the repository templates, keeping indexes in sync, and writing clear, human-readable Chinese docs. Use only when explicitly writing a design doc or ADR, documenting a subsystem, or syncing an existing doc whose described behavior or contract changed—not for routine bug fixes or small internal changes.
---

# Writing astro-blog documentation

Start from [docs/README.md](../../../docs/README.md) to check the current document map and existing
files before adding or editing anything under `docs/`.

Do not create new docs for routine bug fixes or small internal changes. Only touch `docs/` when
explicitly asked to write documentation, or when a change alters behavior or contracts already
described in an existing `architecture/` or `references/` file (then update only the affected
part).

## 1. Choose the document type

| Goal | Path | Template | Maintenance |
| --- | --- | --- | --- |
| Explain how a subsystem works today (boundaries, state, flow, constraints, recovery) | `docs/architecture/<topic>.md` | `docs/templates/architecture.md` | Update alongside implementation changes |
| Explain how to deploy, configure, or troubleshoot | `docs/guides/<topic>.md` | `docs/templates/guide.md` | Update when workflows change |
| Document exact conventions, configuration, or API contracts | `docs/references/<topic>.md` | `docs/templates/reference.md` | Keep strictly in sync with code |
| Propose a feature or substantial refactor | `docs/designs/<NN>-<kebab-title>/README.md` | `docs/templates/design-proposal.md` | Mark `Implemented` when done; fold durable behavior into `architecture/` or `references/` |
| Record a single long-lived architectural decision | `docs/designs/adrs/ADR-<NNNN>-<kebab-title>.md` | `docs/templates/adr.md` | Append-only; supersede with a new ADR instead of editing old conclusions |

`docs/guides/` does not exist yet; the first guide creates it with its own `README.md` index, and
`docs/README.md` gains a row. Running and deploying are currently covered by the root `README.md`.

### Numbering and attachments

- New design proposal: increment from the highest two-digit prefix in `docs/designs/` (e.g.
  `03-my-feature`).
- New ADR: increment from the highest four-digit prefix in `docs/designs/adrs/` (e.g.
  `ADR-0002-my-decision.md`).
- Duplicate numeric prefixes from parallel branches are allowed; keep existing directories and
  files as-is without renumbering.
- Store design-specific diagrams, sample configs, or schemas inside that design's directory and
  reference them with relative links.

## 2. Metadata rules

Read dates and commit SHAs from the environment rather than guessing:

- Use `date +%F` for dates.
- Use `git rev-parse HEAD` for `Base Commit` (full SHA for designs and ADRs; short SHA is fine for
  `architecture/`).
- Preserve `Created` and `Base Commit` when editing an existing design or ADR.
- If a design relies on uncommitted working-tree changes, state that explicitly.

## 3. Readability standards

Write clear, direct Chinese that a reader can follow without reading every source file:

- **Lead with the summary**: open with 2–4 plain sentences stating what the subject is, what
  problem it solves, and how it works at a high level.
- **Explain domain terms on first use**: define project-specific terms (`baseSha`, blob sha, 组密钥,
  `content_index`) in plain language when introduced.
- **Use diagrams, tables, and short examples**: Mermaid (`flowchart`, `sequenceDiagram`,
  `stateDiagram-v2`) for flows, tables for comparisons and contracts, short realistic examples
  instead of whole source files.
- **Omit empty sections**: drop template sections that do not apply.
- **Keep one place per fact**: mechanics in `architecture/`, contracts and conventions in
  `references/`, steps in guides; link between them instead of duplicating tables.
- **Separate current state from plans**: distinguish implemented behavior, known limitations, and
  proposed changes clearly.
- **An implemented design keeps its text**: record divergences in its implementation notes
  (`实现说明` / `实现备注`), not by rewriting the body.
- **No private details**: passwords, tokens, private repository URLs, Tailscale addresses and
  host names stay out of tracked docs. `docs/memory/` is local and untracked; it is not a source
  for public docs.

## 4. Keep indexes synchronized

- Update `docs/README.md` and the corresponding directory index (`docs/architecture/README.md`,
  `docs/designs/README.md`, or `docs/designs/adrs/README.md`) whenever adding, moving, renaming, or
  changing the status of a document.
- When a design proposal is implemented, set its status to `Implemented`, note divergences in its
  implementation notes, and update the affected `docs/architecture/*.md` and
  `docs/references/*.md`.
- Strip template HTML comments (`<!-- ... -->`) before finishing a new document.

## 5. Verification

- Verify all relative links in new or edited docs and updated indexes point to existing files.
- Check that no private details leaked into the docs.
- Run `git diff --check`.
- Leave a new or substantially rewritten design proposal uncommitted until the author has reviewed
  it and asked to commit.
