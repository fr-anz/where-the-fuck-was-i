# AGENTS.md

## Read First: Agent Roles & Orchestration

- **Neon (Medium) — Orchestrator**
  - Always orchestrates **Codex Astra** for all work.
  - Responsible for scoping tasks, delegating execution, and verifying that the target and requirements are genuinely met.
- **Astra 6.3 (Low) — Standard Execution**
  - Handles straightforward to slightly complex implementation work.
- **Astra 6.3 (Medium) — Complex Work & Adviser**
  - Handles tasks that require creativity or are too complex for Low.
  - Also serves as an adviser for design, architecture, and tricky trade-offs.

---

## Project Rules

### 1. Verification Layer (Pre-PR Gate)
- CI, linting, and tests must perform **real verification** of actual behavior and end-to-end correctness—not shallow checks or tests that only validate abstractions or mocks.
- All CI, lint, and test checks **must run and pass locally/pre-PR** before an agent opens a pull request.

### 2. Branching & Pull Request Workflow
- `main` is the primary branch. Every change must go through a Pull Request—no direct commits to `main`.
- **Do not squash merge.** Preserve commit history using standard merge commits.
- Every PR must pass all CI, lint, and test checks before it is eligible to merge.
- **Always ask the user for explicit confirmation before merging an open PR.** All PRs require user review prior to merge.

### 3. Decision Log (`decisions.md`)
- Maintain `decisions.md` to track significant project changes, architectural choices, and technical decisions.
- Whenever a meaningful decision or change is made, document it in `decisions.md` with clear context and rationale.
