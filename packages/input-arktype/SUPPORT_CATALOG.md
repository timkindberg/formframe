# ArkType front-end support catalog

- **Package:** `@formframe/input-arktype` (MVP, unpublished; #183)
- **Entry point:** `arktypeToTree(type)`
- **Schema dialect:** [ArkType 3](https://arktype.io), read through its node tree (`type.internal`, every node a `Type`). Evidence uses **ArkType 3.0.6** (current lockfile resolution), and the peer range is `~3.0.6` to match. ArkType 2 is out of scope.
- **Internals drift:** the compiler reads ArkType's node tree, not a public API. An unrecognized node kind or an object without `structure.keyOrder` throws `@formframe/input-arktype: … (tested with arktype 3.0.x)` instead of rendering wrong fields.
- **Maintenance:** Update this catalog and its evidence tests in the same change as compiler behavior.

This document records **what the compiler does today**, not what we intend. Status definitions match [input-zod's catalog](../input-zod/SUPPORT_CATALOG.md#status-definitions).

---

## How compilation works

1. **`compileRoot` → `compile.ts`**: direct introspection (`arktypeInternals.ts`) produces neutral `facts` / `parts` / `children` and calls Core's neutral builders.
2. **`present(defaultPresentation)`**: default widget assignment (`@formframe/core`).

The front-end is a **structural transcriber**: it does not validate data. Validation is recipe-owned (ADR 050): pass the same type to `fromStandardSchema` (proven in `standardSchema.test.ts`).

## Node-tree reads

All compiler reads go through `src/arktypeInternals.ts`:

| Helper | Reads |
|--------|-------|
| `unwrap` | Peels `null` and `undefined` unit branches off a `union` (`T \| null` → `T`), and swaps each `morph` for the side a form collects (`formSide`: the output of a string → number/string/Date morph, otherwise the input) |
| `acceptsUndefined` | A `T \| undefined` value makes the field optional |
| `shapeOf` | `intersection` basis (`domain: object` / `proto: Array`) + `structure` (keys, `index`, `sequence`) |
| `readProps` | `structure.keyOrder` (declared order) + `structure.byKey` (`required` / `optional`) |
| `readScalar` | `domain` / `proto` basis; `minLength`, `maxLength`, `exactLength`, `min`, `max`, `divisor`, `pattern` refinements; `meta.format` |
| `readChoices` | `union` of `unit` branches (string/number values); `inner.ordered` for written order |
| `readArray` | `structure.sequence.variadic` + length refinements |
| `readMeta` | Author `meta.title` / `meta.description` (ignores a built-in keyword's own description) |

**Origin preservation:** `facts.origin.source` is `'arktype'`; `facts.origin.schema` is the declared (still-nullable) property `Type`, so `.allows()`, `.assert()` and `.toJsonSchema()` work on it.

---

## By shape

### Root

| Shape | Status | Notes |
|-------|--------|-------|
| `type({ … })` | supported | `GroupNode` root, one child per declared string key |
| Described/configured root object | supported | |
| Non-object root (`'string'`, `'string[]'`, a union of objects) | rejected | Throws `arktypeToTree expects an ArkType object type at the root` |

### Scalars

| ArkType | Status | Default behavior | Evidence |
|---------|--------|------------------|----------|
| `'string'` | supported | `input type=text` | conformance |
| `'number'` | supported | `input type=number` | conformance |
| `'number.integer'` (`divisor: 1`) | supported | `primitive: integer` | conformance |
| Other divisors (`'number % 5'`) | ignored | Validation-only | `readScalar` |
| `'boolean'` (union `false \| true`) | supported | checkbox | conformance |
| `'a <= string <= b'`, `'string == n'` | supported | `minLength` / `maxLength` | conformance, `arktypeToTree.test.ts` |
| `'a <= number <= b'` | supported | `minimum` / `maximum` | conformance |
| `'number > 0'` (exclusive bound) | qualified | Mapped to the inclusive HTML hint, as input-zod does | `arktypeToTree.test.ts` |
| `'0 < number.integer < 10'` (exclusive integer bound) | supported | Exact: `min=1`, `max=9` | `arktypeToTree.test.ts` |
| Regex literal / `/…/` string | supported | `constraints.pattern` (first author-written pattern) | `arktypeToTree.test.ts` |
| Regex with `i`/`m`/`s` flags (`/abc/i`) | qualified | No `pattern` (HTML can't carry flags; validation-only) | `arktypeToTree.test.ts` |
| `'string.email'` | supported | `format: email` → `input type=email`; its regex is not copied to `pattern` | conformance |
| `'string.url'` | supported | `format: uri` → `input type=url` | `arktypeToTree.test.ts` |
| `'string.date.iso'` | supported | `format: date-time` → `datetime-local` | `arktypeToTree.test.ts` |
| Other formatted keywords (`'string.uuid'`, …) | qualified | `facts.format` passes through; `input type=text` | `arktypeToTree.test.ts` |
| `'Date'` | qualified | `format: date` → `input type=date`, but FormData submits a string, which `Date` rejects. Use `'string.date.parse'` | `arktypeToTree.test.ts` |
| `'string.numeric.parse'`, `'string.integer.parse'` | supported | Number/integer input; the morph parses the submitted string. ArkType's safe-integer range is not copied to `min`/`max` | `arktypeToTree.test.ts` |
| `type('string.integer.parse').to('number >= 18')` | supported | Integer input, `min=18` (constraints read from `.to(…)`) | `arktypeToTree.test.ts` |
| `'string.date.parse'` | supported | `input type=date`; the morph parses the string | `arktypeToTree.test.ts` |
| `'string.trim'`, `type('string.trim').to('string >= 2')` | supported | Text input; lengths from `.to(…)`; the trim regex is not a `pattern` | `arktypeToTree.test.ts` |
| `.narrow(fn)` | qualified | Base facts kept; predicate is validation-only | `arktypeToTree.test.ts` |
| `oneOf('a', 'b', …)` (this package) | supported | `radio` (≤5) / `select`; options in the **written order** | conformance, `arktypeToTree.test.ts`, `oneOf.test.ts` |
| `oneOf(…, null)` | supported | Same, key stays required; written order kept | `arktypeToTree.test.ts` |
| Plain string literal union (`"'a' \| 'b'"`, `type.enumerated`) | qualified | Same widgets; options in **ArkType's normalized order** (code-point sorted), not the written order | `arktypeToTree.test.ts` |
| Plain numeric literal union (`'10 \| 9 \| 1'`) | qualified | Same widgets; options **sorted numerically** (ArkType's own order is meaningless for numbers) | `arktypeToTree.test.ts` |
| `oneOf(…).or('null')`, `.exclude(…)`, `.extract(…)` | qualified | A set operation builds a new, normalized union: order lost. Put `null` inside `oneOf` instead | `oneOf.ts` |
| Mixed `oneOf('a', 1)` | qualified | Type-checks, but compiles as `primitive: string` and a form can't submit the number back. Use one primitive per `oneOf` | `oneOf.ts` |
| Lone literal (`"'x'"`, `'42'`) | degraded | Plain input, no `choices` (as input-zod) | `arktypeToTree.test.ts` |
| Non-literal union (`'string \| number'`) | degraded | Plain string input | `arktypeToTree.test.ts` |
| Morph with an opaque output (`type('string').pipe(fn)`) | qualified | Compiled from its input (`string` → text input) | `arktypeToTree.test.ts` |
| `'unknown'`, `'bigint'` | degraded | Plain string input | `arktypeToTree.test.ts` |

### Requiredness

| ArkType | `constraints.required` |
|---------|------------------------|
| `key: T` | required |
| `'key?': T` | optional |
| `key: [T, '=', value]` (default) | optional; default value not prefilled (#75) |
| `key: 'T \| null'` | **required**: key present, value may be null; compiles as `T` |
| `key: 'T \| undefined'` (and `'T \| null \| undefined'`) | optional; compiles as `T` |

### Objects and arrays

| ArkType | Status | Default behavior | Evidence |
|---------|--------|------------------|----------|
| Nested object | supported | Nested `GroupNode`, dotted paths, declared key order | conformance, `arktypeToTree.test.ts` |
| `{}` | qualified | Group with zero children | `arktypeToTree.test.ts` |
| Symbol keys | ignored | Skipped | `arktypeToTree.test.ts` |
| Index signature alongside keys | ignored | Only declared keys become children | `shapeOf` |
| `Record<K, V>` (index only) | degraded | Plain string input (#76) | `arktypeToTree.test.ts` |
| `T[]` / `.array()` | supported | `ArrayNode` + `item` descriptor | conformance |
| Array of literal union | supported | Collapses to `checkboxes` / `multiselect` | conformance |
| Array of objects | supported | `item: { valueShape: 'object', keys }` (declared order) | conformance, `arktypeToTree.test.ts` |
| `T[][]` | supported | `item: { valueShape: 'array' }` | `arktypeToTree.test.ts` |
| Array length bounds | supported | `minItems` / `maxItems`, `minItems` seed items | conformance |
| Tuple (`['string', 'number']`) | degraded | Plain string input (#80) | `arktypeToTree.test.ts` |
| Object or array pipe (`type({ … }).pipe(fn)`) | supported | Compiled from its input: a group / array as usual | `arktypeToTree.test.ts` |
| Root pipe (`arktypeToTree(type({ … }).pipe(fn))`) | supported | Root group from its input | `arktypeToTree.test.ts` |
| Morph props under an object `.narrow()` | degraded | The `.narrow` makes the whole object a morph and ArkType keeps only each prop's input type, so a parse-morph prop compiles as a plain string (#191) | `arktypeToTree.test.ts` |
| Type exported from a `scope(…)` | supported | Accepted by `arktypeToTree`'s types; scope references to non-recursive types compile normally | `arktypeToTree.test.ts` |
| Recursive scope reference (`'parent?': 'User'`) | degraded | An `alias` node: plain string input, which the validator will reject (it wants an object) (#89) | `arktypeToTree.test.ts` |
| Discriminated union of objects (`type({ kind: "'a'", … }).or({ kind: "'b'", … })`) | degraded | One plain string input; as an array element, `item: { valueShape: 'scalar' }` (#191) | `arktypeToTree.test.ts` |

### Metadata

| Source | Status | Maps to |
|--------|--------|---------|
| `.configure({ title })` | supported | `facts.label`, `parts.label` |
| `.describe(…)` / `.configure({ description })` | supported | `facts.description`, `parts.description` |
| Built-in keyword descriptions (`'a UUID'`) | ignored | Not surfaced as help text |
| `description` used as help text | qualified | ArkType also uses `description` as its error phrase ("must be …"). Set `expected` alongside it to keep errors readable (README: Help text vs error text) |
| Meta on a `T \| null` union | supported | Read from the union, then the inner `T` |

---

## Corrections vs common assumptions

- **A plain literal union can't keep its written order.** ArkType unions are unordered and normalize their branches, so `'red' | 'green' | 'blue'` renders blue, green, red, and no trace of the written order survives in the built type (checked by walking every reachable node, getter and ArkType's global registry). Use `oneOf('red', 'green', 'blue')`: ArkType's own ordered union (`type.schema({ branches, ordered: true })`), fully typed, and its error messages and `toJsonSchema()` follow the written order too.
- **Object keys keep declared order**, through `structure.keyOrder`. ArkType's `.json` and `.props` views sort keys; this front-end does not use them.
- **`origin.schema` is the author's ArkType type**, not `toJsonSchema()` output.
