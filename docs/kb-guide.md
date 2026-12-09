# How this knowledge base works

## Structure

```text
docs/
  README.md                 home and map
  kb-guide.md               this page: conventions and templates
  system/                   cross-cutting: architecture, data model, security, costs, environments
    decisions/              ADRs: one decision each, never rewritten after acceptance (superseded instead)
  features/
    <mega-feature>/
      README.md             the mega feature index (template below)
      <sub-feature>.md      one page per sub-feature (template below)
  operations.md, releasing.md, setup-google.md   runbooks
  design/                   voice, palette, mockups
  work-in-progress/         task handoff folders
```

- A **mega feature** is a product area a reader would name: Library, Reading, Review. Backend services are mega features too: Drive Gateway, Control plane.
- A **sub-feature** is one behaviour with its own data, flows and acceptance scenarios: "Book import", "Sync API", "Manual sync limits".
- **System** pages hold what crosses features: the full data model, security model, environments, costs. Feature pages link to them instead of repeating them.
- **ADRs** record why a decision was taken. Feature pages record what the system does now. When they disagree, the feature page is current and the ADR gets a "Superseded by" line.

## Rules

1. **Change the page with the code.** A PR that changes behaviour, data, an API, a limit or a flow updates the matching page in the same PR. A PR that adds a feature adds its row to the mega feature index.
2. **Design before code.** New sub-features start as a page with status *Proposed*. The owner approves it (status *Approved*) before implementation.
3. **One fact, one place.** Link to the page that owns a fact; do not copy tables between pages.
4. **Status is explicit.** Every mega and sub-feature has one of: *Live*, *In development*, *Approved*, *Proposed*, *Planned*, *Retired*.
5. **Name the code.** Pages link to source paths and tests so a reader can go from design to code and back.
6. **No secrets, no real reader data.** Use invented examples.
7. **Pages written later are marked.** A sub-feature that is live but not yet described in depth shows *Page pending* in its mega index; it is written the next time that feature is changed.

## Mega feature index template

```markdown
# <Mega feature>

**Status:** … · **Owner repo:** app | backend · **Related:** links

## Purpose and scope
What it is for. In scope. Out of scope.

## Sub-features
| Sub-feature | Status | Page | Code | Tests |

## Data owned
Tables, documents or services this area writes; link to system/data-model.md for fields.

## Interfaces
What other areas call here, and what this area calls.

## Cross-cutting rules
Rules every sub-feature here must keep (offline, RTL, sync compatibility, limits).

## Open questions
```

## Sub-feature page template

```markdown
# <Sub-feature>

**Status:** … · **Mega feature:** link · **Last reviewed:** date

## Summary
Two or three sentences.

## Scope
In scope / out of scope.

## Data model
Records, fields, keys, indexes, where each lives (device, Drive, ledger, Postgres), retention.

## Interfaces and APIs
Endpoints, methods or events: request, response, errors, limits.

## Flows
Step-by-step sequences (a fenced text diagram is enough).

## Rules and edge cases
Offline, conflicts, partial failure, retries, limits reached, old data, RTL, multiple devices, sign-out.

## Scenarios (acceptance)
Given / when / then, one per behaviour that must hold. These become tests.

## Configuration
Remote config keys and server limits with defaults and ranges.

## Code and tests
Source paths, unit tests, browser scenarios.

## Decisions and open questions
Links to ADRs; questions waiting for the owner.
```
