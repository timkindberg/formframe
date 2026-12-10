# Architecture & Design Decisions

This document captures FormFrame's architecture: what Core is, how adapters hang off it, and how rendering/customization works. For the decision history behind each section, see `architecture_records/`. For vocabulary, see `CONTEXT.md`.

## Core: the form-tree IR

**Core is the form tree** — an intermediate representation (IR) — plus the recursive fold over it. It is stateless, framework-agnostic, and imports nothing ([ADR 006](./architecture_records/006_core_as_form_tree_ir_with_adapters.md)).

Earlier drafts described Core as a JSON Schema *parser* inside a five-layer linear stack. That framing is superseded: JSON Schema and Zod are separate **front-ends** (`jsonSchemaToTree` / `zodToTree`) that compile into the same tree; a TypeScript type could do the same. React then binds source-agnostic behavior with `useFormTree(tree)` (ADR 035).

We deliberately do not commit to a layered-stack vs. hub-and-spoke diagram. The dependency reality is more hub-and-spoke than linear — validation is framework-agnostic and rides directly on Core, not "above" React; a UI kit may ship its own form-state. The one firm invariant is the **stubborn Core boundary**: Core imports nothing, holds no state, touches no DOM or framework.

### Adapters: front-ends and consumers

Everything outside Core is an adapter, and adapters are first-class and **user-writable** — the extension model is "write an adapter," never "fork Core."

- **Front-end** — compiles a source schema *into* the tree (JSON Schema and Zod today).
- **Consumer** — folds *over* the tree to produce something: a framework binding, validation, form-state, rendered UI.

### Capability slots

A **capability slot** is a swappable responsibility: structure, validation, framework-binding, form-state, presentation. Swappability is per-slot — one package may fill several slots at once (e.g. a UI kit that ships its own form-state). Slots are filled by adapters; which slots exist and how they're divided is allowed to evolve as real second implementations force the seams (see "Swappability," below).

## The Tree Structure

Core's primary job is to compile a schema into a **navigable tree structure** representing the shape of the form.

### Node Types

```typescript
type NodeType = 'root' | 'group' | 'field'
```

**Field Node** (leaf): a single form input — path, widget type, required flag, HTML attrs, schema reference, and `parts` (the framework-agnostic render structure for that field).

**Group Node** (branch): a nested object — path, title, description, required flag, children. Can contain Fields or other Groups. Objects in JSON Schema carry their own metadata (title, description, required status), so they deserve their own node type.

**Root Node**: the top-level container — children, plus query methods for both tree traversal and flat access.

### Tree Traversal Patterns

```typescript
// Pattern 1: Tree walking (preserves hierarchy)
form.root.children.forEach(node => {
  if (node.nodeType === 'group') {
    node.children.forEach(field => {
      // render inputs
    })
  }
})

// Pattern 2: Flat access (convenience)
form.getAllFields()           // => Array of all leaf fields
form.getField('address.street') // => Direct path access, relative to the calling group
```

### Widget Determination

Core keeps widget types **minimal and unopinionated**: the default widget is `'input'`, with a computed `attrs` object carrying HTML attributes (type, min, max, etc.). Framework and presentation adapters can override or extend this — Core doesn't know what UI components consumers want, so it stays flexible.

## Product model: schema generates, JSX customizes

**A schema generates the form automatically** — that's the reason the library exists. Hand-authoring a whole form node-by-node is a non-goal ([ADR 007](./architecture_records/007_schema_generates_jsx_customizes.md)).

Customization has two surfaces:

- **JSX (code)** — the first-class, default surface. Override any node with your own JSX and re-enter the default renderer for that node's subtree. This is the differentiator vs. RJSF.
- **Serializable schema (data)** — for DB-driven cases where the customization itself must be stored, not just the schema. This heavier path is pushed into adapters (including user-written ones), and its precise shape is deliberately deferred.

**Guardrail:** never grow the *core* schema vocabulary to solve a customization problem. A new core `ui_schema` keyword is a smell that the form is actually static and should use JSX instead.

## Rendering & customization: the continuation model

The React renderer is built on **one recursive primitive: the continuation** ([ADR 010](./architecture_records/010_recursive_continuation_rendering.md)), re-entered through two stable JSX components ([ADR 017](./architecture_records/017_component_re_entry_layer.md)). Recursion lives in the engine; the user re-enters it by mounting a handle:

- `intercept(node, { Default, Children })` — the per-node hook the renderer calls while walking the tree (historically `renderNode`). Return custom JSX to intercept a node, or `<Default of={node} />` to keep the current **defaults**. The helpers are injected (also importable).
- `<Default of={node} />` — render this node's default composition (the merged defaults table); descendants still pass through `intercept`.
- `<Children of={node} />` — render this node's child nodes through the resolver.
- `<Default of={node.children.x} />` — render one specific child node (any handle on `of`; `of={null/undefined}` renders nothing).
- `<Default of={node} parts={{ partName: (part) => <JSX/> }} />` — override individual parts of a field; each part is itself a handle (`<Default of={part} />`), so "augment" and "replace" are the same signature.

**Three moves at every node:** take the default whole; keep the default layout and swap sub-pieces; or place the sub-pieces yourself with custom JSX. This is progressive disclosure — work at the highest level (`<SchemaFields/>`, all defaults) and drop down precisely where you need control: swap a part, place the sub-pieces, or fall all the way to the raw `walk`.

**Fully fractal** — `<SchemaFields/>` resolves the form tree to its defaults. `<SchemaFields layout={(root, { Default }) => …} />` places yourself at the root ([ADR 053](./architecture_records/053_schemafields_layout_prop.md)); that is not JSX children and not `intercept`. `layout` keys `root.children` off the tree’s `FormShape` ([ADR 055](./architecture_records/055_layout_children_formshape.md)) — bound (`useFormTree`) or unbound (`<SchemaFields form={…}/>`, which reads the brand off `form`). Where the kind genuinely isn’t known — an unbranded runtime tree, or a dynamic `child(path)` — the handle carries every kind’s surface with `undefined` where that kind has none, so `node.parts.addButton` and `node.children?.street` need no `isArray`/`isGroup` guard, and `if (node.isArray)` still narrows. A bare placement inside `layout` goes through `intercept`, then the template ([ADR 054](./architecture_records/054_layout_placements_resolve.md)); adding `parts` to that placement makes it a template call instead, since an intercept that replaces the node has nowhere to apply part overrides. `<Default of={group} layout={…} intercept={…} />` is the same pair scoped to that node, and the callback receives a handle rebound to that scope, so `<Children of={group} />` resolves through it too. `SchemaFields` renders the form's *content only* — the chrome (the `<form>` element, submit, reset/cancel) is the consumer's, not a root part (ADR 013); the root's *children* are the top-level fields/groups. `intercept` without `layout` on `<Default>` is a scoped resolver — nearest scope wins. A field bottoms node-recursion (it has parts, no child nodes); an atomic part bottoms part-recursion.

The React **adoption** path is `useFormTree(tree, { defaults })` plus `<SchemaFields intercept={…} />` ([ADR 051](./architecture_records/051_defaults_and_intercept.md)): **defaults** are the template + parts table `<Default />` draws; **intercept** is this node (function floor, or a dotted-path map / `{ paths, where }` bag). Kind-wide look and form-lib wiring live on defaults, not on a winning registrar rule. The numbered gallery walks up to the intercept function on purpose (App_08). See the README customize section. Consumers invent capabilities on top of those foundations; FormFrame adds a generic surface only when the recipe is not canonically correct ([ADR 052](./architecture_records/052_consumers_build_on_foundations.md)).

`Default`/`Children` are stable, module-level components that delegate to the node's own callable re-entry points — the callables are generic over the result type `R` and owned by Core's `createContinuation` (ADR 014), so the JSX layer (ADR 017) is React-only sugar with no remount (ADR 016). Core's node stays headless data; enrichment wraps it with these handles at fold time.

A typed-factory skin (`<fields.address.street/>`, `.Default`-free, keyed and renderable) is planned on top of the same engine once shape inference lands — see ADR 010 for status.

## Swappability: earned, not designed

Designing every swap seam up front requires taste and tends to produce speculative, wrong abstractions from a single example. Instead, **swappability is earned by a second implementation** ([ADR 008](./architecture_records/008_swappability_earned_by_second_implementation.md)):

- **Phase A** — Core plus the **zero-dependency reference stack**: React, native `<form>` + FormData (uncontrolled, submit-time, zero value-driven re-renders) for form-state, no validation, bare default UI templates. The stubborn Core boundary is the only hard architectural gate.
- **Phase B** — fill/swap one slot at a time, letting each *first real adapter* carve its seam (contract tests + a throwaway fake adapter written at that moment). Original priority was **validation and UI first** (visible, high-investment swaps), **form-state last and optional** ([ADR 011](./architecture_records/011_form_state_is_a_shallow_slot.md)); validation's place in that list is superseded — see below:
  - ~~Validation → AJV, then Zod (via Standard Schema)~~ — validation production turned out to compete with the form frameworks consumers already use (RHF, TanStack) rather than earning its own library slot; it is now a non-goal, and **UI remains the primary swap axis** ([ADR 050](./architecture_records/050_validation_is_a_non_goal.md))
  - Presentation → Chakra, then raw React + Tailwind
  - Form-state → RHF / TanStack Form, justified only by reactivity needs or interop with existing infrastructure — never swapped for its own sake
  - Framework stays React for now (no second framework yet — YAGNI)

**Rule-of-three:** an abstraction is not extracted until a second real adapter demands it. Phase-A "everything else" stays honestly decomposed into well-named files/folders even while cross-importing freely, so a later seam extraction is "promote a folder to a package," not "untangle a hairball."

**Performance is per-adapter, not a universal guarantee.** Some form libraries are inherently slower than others; we gate only our own non-degradation — the library must add no re-renders on top of whatever reactivity the host form-state adapter provides.

## Form-state is a shallow slot

In a schema-driven form, the end user never sees the form-state library — it's plumbing slotted into an adapter, unlike UI, which is visible and where teams have real existing investment ([ADR 011](./architecture_records/011_form_state_is_a_shallow_slot.md)). Validation is visible too, but per [ADR 050](./architecture_records/050_validation_is_a_non_goal.md) it is produced by whichever form framework (or recipe) the app already chose, not swapped as a library slot.

- The default form-state adapter is **headless**: it wraps no external library. The minimal headless adapter is native `<form>` + FormData — uncontrolled, submit-time, zero dependencies, covering the static majority of forms.
- External form-lib adapters (RHF, TanStack Form) are **optional**, justified only by:
  1. **Reactivity** — live/conditional behavior (show B when A==X, live validation errors, dirty/touched, reactive arrays) that submit-time FormData can't do.
  2. **Interop** — backing forms with a team's existing form infrastructure (shared resolver, submit pipeline, devtools).
- We do not chase every form library — native plus at most RHF/TanStack.
- *Live* validation display requires a reactive form-state adapter; submit-time validation works fine on the native adapter.

Unknown-shape `rule_schema` is the same trigger: FormFrame does **not** evaluate it ([ADR 056](./architecture_records/056_field_mode_is_a_recipe_result.md)). A host engine folds into **field mode** (hidden / required / read-only) and **value effects**; the copyable recipe is `createFieldMode` + `createAjvValidator(schema, { fieldMode })`. Live rules need a reactive form-state adapter — native FormData snapshots go stale. Field-mode changes project **data and errors**; they do not mutate `schema.required` or recompile AJV.

A first-party reactive store (dependency-free live behavior without reaching for RHF/TanStack) is a deferred idea — YAGNI until a concrete need forces it.

## Type System Decisions

We use **`json-schema-typed`** (draft-07) for the JSON Schema front-end's types: battle-tested (120M+ downloads), supports modern drafts, no known vulnerabilities, and stable enough that its type definitions don't need constant updates. Since Core is schema-agnostic (ADR 033), this dependency and the `JSONSchema` type live in **`@formframe/input-jsonschema`**, which re-exports it:

```typescript
export type { JSONSchema } from 'json-schema-typed/draft-07'
```

This lets consumers import the schema type from the JSON Schema front-end without knowing its internal dependencies; Core itself imports no schema language.

### Input support catalogs

Every maintained **input** package publishes an evidence-backed **`SUPPORT_CATALOG.md`** (linked from its `README.md`, included in npm pack output) documenting current compile behavior: supported, qualified, degraded, ignored, and rejected shapes, plus validation-only semantics where relevant. Update the catalog and relevant capability tests (e.g. `zodToTree.test.ts` for Zod) in the same change as compiler behavior — not every catalog row needs its own test; source in compile/introspection modules is sufficient evidence for straightforward dispatch.

Use the catalogs for triage — don't assume a keyword or Zod construct works before checking current behavior (e.g. JSON Schema `anyOf`, Zod non-literal unions).

- JSON Schema: [packages/input-jsonschema/SUPPORT_CATALOG.md](./packages/input-jsonschema/SUPPORT_CATALOG.md) (bead `jsonschema-form-00s`)
- Zod v4: [packages/input-zod/SUPPORT_CATALOG.md](./packages/input-zod/SUPPORT_CATALOG.md) (bead `jsonschema-form-5ss.6`)
- ArkType 3: [packages/input-arktype/SUPPORT_CATALOG.md](./packages/input-arktype/SUPPORT_CATALOG.md) (#183)

## What We Decided Against

### ❌ High-Level "Kitchen Sink" Components
```typescript
// We DON'T provide this
<JsonSchemaForm schema={schema} onSubmit={handleSubmit} />
```
Too opinionated — teams might build this themselves, but it's not this library's job. We provide building blocks.

### ❌ Vanilla/HTML String Layer
We explored a pure HTML string renderer (`renderToHTML(form, values) // => '<form>...'`) as a first rendering surface. Nobody would actually use it in practice; it was unnecessary indirection. We go straight to framework adapters (React first).

### ❌ Stateful Core
We considered having Core manage form values directly (`core.setValue(...)`, `core.getValue(...)`). Different form-state adapters want to manage state differently; keeping Core stateless gives maximum flexibility and avoids competing with form libraries on their own turf.

### ❌ Baked-in Validation
Validation libraries are framework-agnostic and should never be forced into Core or any single layer's architecture. This anti-goal now goes further than "side-loaded": [ADR 050](./architecture_records/050_validation_is_a_non_goal.md) makes validation *production* a non-goal for the library entirely — the library renders errors via the `<Default of={field} errors={…} />` seam, and recipes (native/RHF/TanStack) produce them. There is no maintained `validation-*` package; JSON Schema + AJV lives in example recipes (`ajvValidator.recipe.ts`).

### ❌ Designing all swap seams up front
Speculative, taste-heavy, premature abstraction — and not verifiable by the gate suite. See "Swappability," above.

---

**Last Updated:** 2026-06-19
**Contributors:** Tim Kindberg
