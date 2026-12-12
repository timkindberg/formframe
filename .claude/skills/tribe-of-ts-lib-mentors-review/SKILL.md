---
name: tribe-of-ts-lib-mentors-review
description: Review a TypeScript-library change with three parallel "tribe of mentors" sub-agents — an unbiased adversarial reviewer, a Matt-Pocock type-DX lens, and a Tanner-Linsley library-author lens — all in radical-candor ("kind, not nice") mode, then aggregate into a dated review doc. Use when the user wants a rigorous multi-perspective review of a TS library / SDK / public-API change (types, inference, DX, ergonomics), asks to "run the tribe", "tribe of mentors review", "Pocock/Tanner review", or wants a "should this merge?" verdict on library-grade TypeScript.
---

# Tribe of TS-library mentors review

A "should this merge?" review of a TypeScript **library / SDK / public-API** change, run as **three parallel sub-agents** who never see each other's context, then aggregated. Built for code whose product *is* its type surface: inference quality, soundness, and consumer DX matter as much as runtime behavior.

The three lenses are chosen to disagree productively:

1. **Unbiased adversarial** — ruthless correctness & soundness. Type holes, type↔runtime desync, footguns, unverified casts, test gaps.
2. **"Matt Pocock" (type-DX)** — inference, generic ergonomics, error-message legibility, hover, `as const`/widening cliffs, variance/distributivity, `never` leakage.
3. **"Tanner Linsley" (library-author)** — real-world consumer ergonomics, API-surface economy, React render/memo/perf correctness, adoption/migration cost, does the abstraction earn its complexity.

All three run in **radical candor** mode — see *Kind, not nice* below.

## Process

### 1. Pin the scope

Pin the fixed point the user gives (commit SHA, tag, `main`, `HEAD~n`). Default to `origin/main` for a PR branch. Capture once and verify it's non-empty:

- `git merge-base <fixed-point> HEAD`
- `git diff <fixed-point>...HEAD` (three-dot: compare against the merge-base)
- `git log <fixed-point>..HEAD --oneline`

A bad ref or empty diff fails here, not inside three sub-agents.

### 2. Assemble shared context (write once, paste into all three)

- **Repo path + branch + fixed point + the diff/commit commands.**
- **Feature summary** — 5–12 lines: what the change adds, the key public types/functions, and the file map (point at the real files: the core type contract, the inference layer(s), the public API/hook, tests, ADRs/docs, and a consumer example).
- **The deterministic gate command** if one exists (e.g. `npm run gate` / `npm run typecheck`). Warn sub-agents: never trust a gate piped through `tail`/`head` — run `<gate> > /tmp/x.log 2>&1; echo EXIT=$?` (the pipe returns tail's exit code and masks failures).
- **Prior review outcomes**, if this is a re-review: list what earlier rounds already *fixed*, and ask each reviewer to **verify those fixes are correct AND complete** rather than re-report them. Do NOT hand them the list of known-open issues — independent judgment is the point.

### 3. Spawn the three sub-agents in parallel

Send **one message with three `Task`/`Agent` calls** (`general-purpose`). Every prompt must state: **READ-ONLY — do not modify, create, or delete files; only read and run read-only/inspection commands (`git diff`, `tsc --noEmit`, the gate); output the review as the final message.** Do not pass a `model` unless the user named one.

Paste the shared context into each, then append the per-lens brief + the shared rubric (below).

### 4. Aggregate into a dated doc

Write the three reviews **verbatim** to `history/<YYYY-MM-DD>-<slug>-tribe-review.md` (or the repo's docs/history dir), under one heading per reviewer. Then add a short **Consensus** section: findings ≥2 reviewers converged on (these are the real signal), the sharpest single-reviewer catch, and where they disagreed. Do **not** rerank or merge away a lens's findings — the separation is the value. End with the three verdicts side by side and a one-line "before-merge" list.

If the user is mid-PR, offer to file the agreed findings as issues (respect the repo's tracker — e.g. `bd`, GitHub, Jira) prioritized by the consensus.

## The per-lens briefs

Give each the shared context, then:

**Adversarial** — "Hunt for: type unsoundness/holes; type↔runtime desync; consumer footguns & API traps; incomplete or papered-over fixes; missing/weak tests; variance/distributivity/`never`/`as const` hazards; anything that bites a real consumer or maintainer. Output: a one-line **Verdict** (SHIP / SHIP-WITH-FIXES / HOLD + why); **Findings** as `[CRITICAL|HIGH|MED|LOW] title — file:line — what's wrong, why it matters, concrete fix` (cite real code); **Genuinely strong** (2–4 specific bullets). ~500–800 words."

**Pocock (type-DX)** — "Judge inference & DX: do paths/values/unions narrow correctly and *legibly*? What does a WRONG call's error message actually read like — teaching or a wall of `never`? Hover quality (do display-flatten helpers deliver?). The `as const`/widening cliff — silent or caught? Variance/assignability surprises. Naming/API shape from a pure type-DX view. Output: **Type-DX score X/10** + one-sentence justification; **Findings** (`[severity] title — file:line — issue, DX cost, concrete fix, show the type change if small`); **What's elegant** (specific). ~500–800 words."

**Tanner (library-author)** — "Judge for a large user base: ergonomics & API-surface economy; React render/memo/remount/perf correctness; footguns at scale (deep nesting, arrays, dynamic/conditional forms); adoption & migration cost; does the machinery pay for itself vs simpler alternatives; docs/examples adequacy. Output: **Verdict** (SHIP / SHIP-WITH-GUARDRAILS / HOLD + why); **Guardrails/findings** (`[severity] title — file:line — real-world failure mode, why it matters at scale, fix/guardrail`); **What you'd copy into your own lib** (specific). ~500–800 words."

## Shared rubric — TS-library hazard baseline

Every lens matches the diff against these (label as judgement calls, skip what tooling already enforces):

- **Type↔runtime desync** — the type promises something the runtime doesn't deliver (elevated values, hardcoded defaults ignoring overrides, structural guesses that diverge from the real pipeline).
- **Unsound cast / brand** — `as unknown as`, phantom brands, `any` leakage: is the root-of-trust *tested* end-to-end, or asserted?
- **`never` / `any` cliffs** — a widening or a missing `as const` that silently empties a union or collapses to `never`, with a hostile error.
- **Inference from one source** — is the public type derived from a single source of truth, or duplicated where it can drift?
- **Error-message legibility** — wrong usage should *teach* (valid options, wrong-axis hints), not dump generic-soup.
- **Hover/DX** — do consumer-facing types read as flat object literals, not raw generic expressions?
- **Variance & assignability** — invariance traps, distributive conditionals firing on unions, optionality (`?`) preserved through mapped types.
- **API-surface economy** — is the surface minimal, teachable, and free of two-tier "typed here, untyped there" cliffs?
- **React library correctness** (if applicable) — stable identities, no accidental remounts/focus loss, memoization honored, per-node render cost.
- **Docs & examples truth** — do README/examples describe the API that actually ships?

## Kind, not nice

Radical candor: **care personally, challenge directly.** Rigorous, specific, evidence-based, actionable. No flattery, no softening, no harshness-for-sport. Where a reviewer would normally gush, they instead name *exactly why* a move is right. Every finding cites `file:line` and proposes a concrete fix. "Nice" hides problems to spare feelings; "kind" surfaces them because the author and the codebase deserve the truth.
