# Tribe review: `@formframe/input-arktype` (round 1)

- **Date:** 2026-12-11
- **PR:** #184 (draft), issue #183, branch `feat/input-arktype`
- **Scope:** `origin/main...HEAD` (merge-base `7261a42`, commit `b5e4f0e`), plus the uncommitted consumer example `examples/basic-react/src/Recipe_NativeForm_ArkType.tsx`
- **Reviewers:** three independent, read-only Claude agents (adversarial, "Matt Pocock" type-DX, "Tanner Linsley" library-author), run with the vendored `.claude/skills/tribe-of-ts-lib-mentors-review` skill. No prior rounds.

## Consensus

### What two or more reviewers found

1. **Morphs flatten to a text input (all 3).** Adversarial [MED], Tanner [HIGH], Pocock (as the reason to use `inferIn`). ArkType has no `z.coerce`, so morphs (`string.numeric.parse`, `string.trim`, `.pipe`) are how people coerce. Today a morph compiles to a bare text input with no constraints, nested object or array morphs collapse to one text box, and a root morph throws. Every morph node exposes `.in`/`.out`. Compile from `.in` (and read `.out` for coercing morphs), which also lets the recipe drop `withNumberInputs`.
2. **The `description` doubling as ArkType's error phrase is documented only in the example (2: Adversarial, Tanner).** Put "pair `description` with `expected`" in the README and the support catalog.
3. **Type the root parameter as `Type<object>` (all 3).** `arktypeToTree(type('string'))` should fail to compile instead of throwing at runtime. Pocock's sharper version, `<S extends Type<object, any>>`, also fixes scoped types (see below).
4. **ArkType internals can drift silently (2: Adversarial, Tanner).** The peer range is `^3` with evidence only for 3.0.6, and `ArkNode` re-declares ArkType's shapes by hand. Add a tripwire that throws "unsupported ArkType internals (tested 3.0.x)" on an unknown node kind or a missing `keyOrder`, then either type `ArkNode` against `arktype/schema` or narrow the peer range to `~3.0.6`.
5. **`oneOf` types are looser than its runtime (all 3).** `oneOf()` type-checks as `Type<never>` and throws. Mixed `oneOf('a', 1)` and `oneOf(1, '1')` type-check but render wrong or can't be submitted. Pocock adds that spreading a non-`const` array silently widens the type to `Type<string>`. Fix: constrain `T` to a non-empty tuple (also catches the spread), and document or guard "one primitive per `oneOf`".
6. **The recipe can't submit numeric choice arrays (2: Adversarial, Tanner).** `oneOf(1,2,3).array()` sends `['1','2']` and `withNumberInputs` skips arrays. Fix this in the morph work, or list it under the recipe's gotchas.
7. **More operations break `oneOf` order than the docs say (2: Adversarial, Tanner).** `.exclude`, `.extract` and `.or(oneOf(...))` re-normalize the order, not just `.or('null')`.

### Sharpest single-reviewer catches

- **Adversarial: `T | undefined` silently compiles wrong ([HIGH]).** `unwrap` only peels `null`, so `'number | undefined'`, `"'a' | 'b' | undefined"` and `'boolean | undefined'` each become a required text input with no choices. Verified independently after the review. This is how ported TS types and `exactOptionalPropertyTypes` code are written.
- **Pocock: scoped types don't type-check ([HIGH]).** `schema: Type` is `Type<unknown, {}>`, so any type exported from a `scope(...)` is rejected with a `never` error about `exportedNames`, even though the runtime handles it. `<S extends Type<object, any>>` fixes it and gives the future typed-paths work its generic.
- **Tanner: silent degrades missing from the catalog.** Discriminated unions become one text input. A cyclic-scope `alias` renders a text field that submits a string where the validator wants an object; this should throw rather than render a field nobody can submit. `'Date'` is listed as supported, but FormData never yields a `Date`.

### Where they disagreed

- **Typed paths:** Pocock rates the "typed in Zod, untyped in ArkType" gap [HIGH] and sketches a cheaper `inferIn`-based design. Tanner calls it a nit as long as the package stays private. Adversarial doesn't raise it. All agree: don't publish before it lands.
- **The `oneOf` name:** only Pocock objects. In a library that compiles JSON Schema, `oneOf` already means "exactly one of these schemas"; `ordered(...)` or `choices(...)` would say what it's for. Also leave room for labeled options.
- **Morph severity:** Tanner [HIGH] (every Zod migrant hits it on day one), Adversarial [MED] (parity with input-zod's `.transform()` degrade).

## Verdicts

| Adversarial | Pocock (type-DX) | Tanner (library author) |
|---|---|---|
| SHIP-WITH-FIXES | 6/10 | SHIP-WITH-GUARDRAILS |

**Before merge:**
1. Peel `undefined` the way `null` is peeled, and make the field optional.
2. Change the root parameter to `<S extends Type<object, any>>` and add a scoped-type test.
3. Compile morphs from `.in`, coercing via `.out`.
4. Add the internals tripwire and narrow the peer range.
5. Make `oneOf` a non-empty tuple and document the order-breaking set operations.
6. README/catalog: `description` + `expected`, plus catalog rows for discriminated unions, `alias`, `Date` and morphs.

**Follow-up issues:**
- typed paths via `inferIn`
- labeled `oneOf` options and its name
- regex flags dropped from `pattern` (also in input-zod)
- exact exclusive bounds for integers

---

## Reviewer 1: Unbiased adversarial

**Verdict: SHIP-WITH-FIXES.** The `oneOf` design is solid and held up through every transform I tried that keeps it intact. The compiler, though, has one silent wrong-widget hole for a common TS idiom (`T | undefined`). It also flattens any morph-wrapped object to one text box, with nothing in the docs to warn about it. Fix the first and document the second (or follow `morph.in`) before this leaves draft. The package is `private`, so the coupling to ArkType internals can be fixed in a follow-up.

Evidence: I ran esbuild-bundled probes against `src/index.ts` with arktype 3.0.6. `npm run gate` passes typecheck (examples included), lint, format, and the input-arktype tests (65/65). The only failure is React browser-mode `listen EPERM`, which is the sandbox, not the code.

## Findings

**[HIGH] `T | undefined` silently compiles to a text input and drops choices, number, and checkbox. `arktypeInternals.ts:107-111`**
`unwrap` peels only `null` units. Any `undefined` branch leaves a 2-branch union, so `readScalar` falls through to `{ primitive: 'string' }`. Probe results:
- `x: 'number | undefined'` → `input type=text`, primitive `string`
- `x: 'boolean | undefined'` → `text`, not a checkbox
- `x: "'a' | 'b' | undefined"` → `text`, **no choices**
- `x: 'number | null | undefined'` → `text`

This is how people port TS types, and how `exactOptionalPropertyTypes` users write optional values. Nothing in `SUPPORT_CATALOG.md` mentions it, so it reads as "supported" by omission. **Fix:** peel `undefined` units in `unwrap` the same way it peels `null` (filter `b.kind === 'unit' && b.unit === undefined`). Return an `optional` flag, as input-zod's `Unwrapped` does, so `compileNode` can set `required: false` when `undefined` is a branch. Add tests for all four probes and a catalog row.

**[MED] Morphs flatten whole subtrees, and a root morph throws. `compile.ts:58-67`, `arktypeInternals.ts:147-149`**
`addr: type({ street, zip }).pipe(fn)` becomes one `input type=text` named `addr`. `type('string[]').pipe(fn)` does the same. `arktypeToTree(type({…}).pipe(fn))` throws `expects an ArkType object type at the root, got "(In: { a: string }) => Out<unknown>"`. The catalog row only mentions scalar morphs (`string.numeric.parse`). Input-zod degrades `.transform()` too, so this is parity. But ArkType has no `z.coerce`, so morphs are the normal way to coerce, which makes this hit ArkType users much harder. A form also collects the morph's *input*. ArkType exposes that input directly: probe shows `node.kind === 'morph'` with `node.in.kind === 'intersection'`, `expression "{ a: string }"`. **Fix:** in `unwrap`/`compileNode`/`compileRoot`, when `kind === 'morph'`, compile structure from `node.in` and keep `origin` as the morph. At minimum, add catalog rows for nested-object, array, and root morphs.

**[MED] The internals contract is hand-rolled and the peer range is wider than the evidence. `arktypeInternals.ts:29-95`, `package.json:60`**
`ArkNode` re-declares `inner.ordered`, `structure.keyOrder`, `byKey`, `sequence.variadic`, `meta.keyword`, `meta.jsonSchema.format`, and more, then casts with `as unknown as`. ArkType ships these types: `arktype/schema` is a public export, `structure.d.ts:70` has `get keyOrder(): Key[]`, and `union.d.ts:20` has `ordered?: true`. A 3.x minor that renames any of them typechecks clean here and fails silently at runtime:
- `oneOf` drops back to sorted order
- formats vanish
- or `for…of undefined` throws a TypeError that explains nothing

Meanwhile the peer range is `arktype: ^3` and the catalog says only 3.0.6 was tested. **Fix:**
1. Type `ArkNode` against `arktype/schema` node types so `tsc` catches drift on a lockfile bump.
2. Narrow the peer range to `~3.0.6` (or add a CI job on latest 3.x) until there's evidence for more.
3. Add a one-time shape assertion in `compileRoot` (`structure.keyOrder` is an array) that throws `input-arktype supports arktype 3.0.x`.

**[MED] `description` doubles as ArkType's error phrase, and only the example warns about it. `compile.ts:97`, `README.md`**
Confirmed: `type({ age: type('number >= 18').describe('Must be 18 or older.') })({ age: 3 })` gives `"age must be Must be 18 or older."`. Help text is the most natural thing to write into `.describe()`, and doing so breaks the error message. Only `Recipe_NativeForm_ArkType.tsx:24-27` mentions this. **Fix:** add a "Metadata" note to the README and a catalog row ("`description` is also ArkType's `expected` phrase; set `expected` alongside it").

**[LOW] `oneOf` types promise more than the runtime delivers. `oneOf.ts:20-25`**
`oneOf()` typechecks as `Type<never>` and throws at runtime (verified with tsc). `oneOf('x')` and `oneOf('a', null)` typecheck but compile to a plain input, not a choice set. **Fix:** constrain to `T extends readonly [OneOfValue, OneOfValue, ...OneOfValue[]]` and keep the runtime throw. Also document that a single non-null value is not a choice set.

**[LOW] Written order is lost by more transforms than `.or('null')`. `oneOf.ts:17-18`, catalog line 70**
Probes, starting from `oneOf('c','b','a')`:
- `.exclude("'a'")` → `b, c`
- `.extract("'a'|'c'")` → `a, c`
- `.or(oneOf('z','y'))` → `a, b, c, y, z`

All of these lose the written order without warning. The order survives `configure`, `describe`, `'x?'`, `.optional()`, `.default()`, `.array()`, `.narrow`, `.brand`, `.and`, scope references, and nesting. **Fix:** change the doc line to "any set operation that builds a new union (`.or`, `.exclude`, `.extract`) re-normalizes".

**[LOW] `arktypeToTree(schema: Type)` accepts any type. `arktypeToTree.ts:22`**
Input-zod and input-jsonschema both guard the root at the type level; this one only throws at runtime. I verified that `Type<object>` accepts `type({…})`, `.describe`, and `.narrow` roots and rejects `type('string')` at compile time. Arrays still get through, since they are objects. **Fix:** `schema: Type<object>`.

**[LOW] Regex flags are dropped, so `pattern` disagrees with the validator. `arktypeInternals.ts:315-321`**
`type({ x: /abc/i })` gives `pattern: "abc"`. ArkType accepts `"ABC"`; HTML `pattern` rejects it. The refinement has `flags: "i"` and nothing reads it. Input-zod has the same bug (`c.pattern.source`), so this predates the PR. **Fix:** skip `pattern` when `flags` contains `i`, `m`, or `s`. Add a test.

**[LOW] The recipe fails on numeric choice arrays. `Recipe_NativeForm_ArkType.tsx:95-123`**
`oneOf(1,2,3).array()` collapses to a `checkboxes` field with primitive `string` and submits string[]. `withNumberInputs` doesn't coerce it, so validation rejects every valid selection. The schema in this recipe doesn't use one yet, but the next author who copies it will hit this. **Fix:** coerce when `facts.choices` values are numbers, or add a comment saying numeric choice arrays aren't handled.

**Test gaps:** add tests for the `undefined` branch, the nested/root morph, `.exclude`/`.extract` order, and regex flags. All of these currently pass without being exercised.

## Genuinely strong
- **`oneOf` uses ArkType's own `ordered: true` union** instead of a side-channel registry. ArkType's error text and `toJsonSchema().enum` follow the written order too, so there is one source of truth. It survived every transform I tried that preserves its identity (listed above). That is the right root of trust.
- **`structure.keyOrder` over `.props`/`.json`**, checked against what authors actually do: `.merge`, `.and` (overridden keys stay in place: `b, a, c`), `.pick`, `.omit`, `.partial`, and `.required` all came out in the right order and requiredness.
- **A single cast boundary, and an honest `origin.schema`:** every nested node is a real `Type`, and the test proves `.allows()` works on it rather than just asserting it. One file to touch when ArkType changes; making that file typed is the MED fix above.
- **Exhaustive `Record<ScenarioId, Type>` conformance:** adding a scenario to the oracle without updating this package fails the build.

---

## Reviewer 2: "Matt Pocock" (type-DX)

**Type-DX score: 6/10.** `oneOf` is close to model-grade: `const T`, a clean `Type<"red" | "green", {}>` hover, and it composes with `type({...})`, `.array()`, `.configure` and scopes. But `arktypeToTree`'s `Type` parameter is both too narrow and too loose. It rejects every scoped type with a wall of ArkType internals, and it accepts non-object roots that then throw at runtime. Add the wide "typed in Zod, untyped in ArkType" cliff on `layout`, and you have the score.

All probes are in `/tmp/claude-503/hc/tribe/pocock-probe/` (`probe*.ts`, `sig.ts`, `cast.ts`, `rt.ts`). Targeted `tsc` and `vitest` pass: 65/65.

## Findings

**[high] `arktypeToTree` rejects every scoped type: `packages/input-arktype/src/arktypeToTree.ts:22`**
`schema: Type` means `Type<unknown, {}>`. A type exported from a scope, `scope({ User: {...} }).export().User`, is `Type<{...}, { User: ... }>`. The `$` parameter makes it unassignable, and the error teaches nothing:
```
Argument of type 'Type<{ name: string; }, { User: { name: string; }; }>' is not assignable to parameter of type 'Type<unknown, {}>'.
  The types of 'as(...).$.exportedNames' are incompatible … Type '"User"' is not assignable to type 'never'.
```
The runtime handles scoped types fine: `rt.ts` "scoped export" compiles and keeps `oneOf` order. So the type is stricter than the runtime, and it blocks a mainstream ArkType idiom with a `never` error. **Fix** (probed in `sig.ts`):
```ts
export function arktypeToTree<S extends Type<object, any>>(schema: S): TypedTree<FormShape, Type>
```
`Type<object, any>` accepts scoped and plain object types. It also turns the runtime throw for `arktypeToTree(type('string'))` and `arktypeToTree(oneOf('a','b'))` ("expects an ArkType object type at the root") into a compile error. Making it generic now costs nothing and is the hook the `infer.ts` follow-up needs. Add an `expectTypeOf` case for a scoped type.

**[high] The typed paths stop at ArkType: `arktypeToTree.ts:22`, `README.md:5`, `Recipe_NativeForm_ArkType.tsx:153`**
Same component, two front-ends (`probe2.tsx`). With `zodToTree`, `layout={(root) => root.children.emial}` errors with `Property 'emial' does not exist … Did you mean 'email'?`. With `arktypeToTree` it compiles silently. The first real consumer already pays for this: `submit((data) => setSubmitted(data as Data))`. The README says so honestly. But `private: true` doesn't stop the example teaching the cast.

This follow-up is cheaper for ArkType than it was for Zod, so it doesn't need to stay a vague "later":
- Derive paths and values from `S['inferIn']`, a plain TS object type, instead of walking schema classes the way `infer.ts` does. Use **`inferIn`, not `infer`**: `'string.numeric.parse'` has input `string` and output `number`, and the form holds the input (`rt.ts` morph-in → `primitive: "string"`).
- Choice arity (radio vs select) can be counted from the literal union, as in Zod.
- `description` is runtime-only (`.configure` doesn't change the type), so `HasDescription = false`, the divergence Zod already documented.
- `string.email` infers plain `string`. Static widgets for format strings degrade to `'text' | 'email' | …`, but the control kind is `input` either way, so `ControlAt` stays exact.

File it as a numbered issue with that sketch, and keep the README line pointing at it.

**[med] `oneOf()` type-checks: `oneOf.ts:20`, `oneOf.test.ts:34`**
`oneOf()` hovers as `Type<never, {}>` and throws at runtime. The test proves the type allows it. **Fix:**
```ts
export function oneOf<const T extends readonly [OneOfValue, ...OneOfValue[]]>(...values: T): Type<T[number]>
```
Now it reads `Expected at least 1 arguments, but got 0.`, and the test needs `// @ts-expect-error`. Inline literal inference is unchanged (`sig.ts` h1: `Type<"a" | "b", {}>`).

**[med] Spreading a non-`const` array silently widens `oneOf` to `Type<string>`: `oneOf.ts:20`**
`const opts = ['a','b']; oneOf(...opts)` gives `Type<string, {}>` with no complaint. The runtime still builds an ordered `'a' | 'b'` union, so the inferred type doesn't match what `oneOf` validates. The tuple constraint above fixes this for free: a spread `string[]` now errors (`A spread argument must either have a tuple type…`), and `as const` works. The message is generic, so add one JSDoc line: "spreading an array? add `as const`".

**[low] Unnecessary `as unknown as`: `oneOf.ts:29`**
`type.schema` returns `Type<unknown, $>`, so `as Type<T[number]>` compiles on its own (`cast.ts`). A single `as` keeps TS's comparability check. If ArkType ever changes what `type.schema` returns, the double cast would hide the break. The `arktypeToTree` double cast is justified by the phantom brand. This one isn't.

**[low] Mixed literal sets break when values come from FormData: `oneOf('a', 1)`**
The type promises `'a' | 1`. `readScalar` sets `primitive: 'string'` for a non-uniform set (`rt.ts` "mixed"), so `withNumberInputs` doesn't coerce it. The user picks "1", FormData sends `"1"`, and ArkType rejects it. Either document "one primitive per `oneOf`", or add a type guard (`[T[number]] extends [string | null] | [number | null] ? T : 'oneOf values must be all strings or all numbers'`). I'd document it, because a guard there makes the hover noisier.

**[nit] Name.** In a library that also compiles JSON Schema, `oneOf` already means "exactly one of these schemas", and input-jsonschema reads `oneOf` + `const` as titled options. ArkType users will reach for `type.enumerated` first. Something like `ordered(...)` or `choices(...)` says what it is for. Also, options can't carry labels today (`label: String(value)`). Settle the name and leave room for a labeled overload (`oneOf({ S: 'Small' })`?) before the package is published.

## What's elegant

- **`oneOf` returns a real ArkType `Type`, not a FormFrame wrapper.** Validation, `toJsonSchema()` and error messages all follow the written order. It nests in scopes as `'Size'` (probed), and `infer` stays exactly `'red' | 'green' | 'blue'` inside `type({...})` (the `expectTypeOf` test). The form-order concern lives inside the schema author's own vocabulary, with no side channel to drift from it.
- **Small public surface.** Two functions and one type. `OneOfValue` is named and exported, so a wrapper author doesn't need to re-derive it, and `oneOf(true)` fails with the readable `Argument of type 'true' is not assignable to parameter of type 'OneOfValue'`.
- **The internals boundary.** Only `arktypeInternals.ts` touches ArkType's node shapes, and there is one honest phantom cast at the public edge, the same pattern as `zodToTree`. When ArkType 3.x moves internals, there's one file to fix.
- **The README states the typing gap up front.** It doesn't oversell the types. It needs the issue link, not a rewrite.

---

## Reviewer 3: "Tanner Linsley" (library author)

**Verdict: SHIP-WITH-GUARDRAILS.** The core bet is right, and I checked it: `type({ zeta, alpha, mid }).toJsonSchema()` sorts `properties` alphabetically (alpha, mid, zeta), and it throws on `Date` unless you configure a fallback. Field order is the first thing a form must get right, so the shortcut through JSON Schema doesn't work and direct introspection is worth building. The package is `private: true` and the gate is green (tsc exit 0, 65/65 tests, example app tsc exit 0). The problem is the edges. At scale, ArkType users' most common idioms (morphs, `.describe`, discriminated unions, `Date`) quietly turn into text inputs or produce wrong error text. Today the recipe tells people to avoid ArkType's own coercion idiom when it should support it. Fix the four items marked [high]/[med] below before this leaves draft.

## Guardrails / findings

**[high] ArkType's coercion idiom degrades, so the recipe works around it.** `compile.ts:67`, `arktypeInternals.ts:279-325`. Failure: `'string.numeric.parse'`, `'string.integer.parse'`, `'string.date.iso.parse'` and `type('string.trim').to('string >= 2')` all compile to a bare `input type=text` with no constraints. My probe showed `minLength: 2` lost behind `.trim`. Zod users get `z.coerce.number()` → `primitive: number`. ArkType users get `withNumberInputs`: 30 lines of path-walking in every app. Why it matters: in ArkType, morphs are how you write form coercion, and `string.trim` is a morph where Zod's `.trim()` is a check. Every team switching from Zod hits this on its first form. Fix: handle `kind === 'morph'` in `unwrap`/`readScalar`. Every morph node exposes `.in` and `.out` (probed). If `.in` is string-domain and `.out` is number, integer-divisor or `Date`, emit that primitive or format: that's parity with `z.coerce`. Otherwise read constraints off `.out` (a `.to(...)` pipe) or `.in`. Validation already runs the morph, so FormData strings pass, and `withNumberInputs` can drop out of the recipe.

**[med] The recipe's number coercion misses numeric multi-choice.** `Recipe_NativeForm_ArkType.tsx:95-123`. Failure: `picks: oneOf(1, 2, 3).array()` collapses to `checkboxes` with `facts.primitive: 'string'`. FormData sends `['1','2']` and ArkType rejects it with `picks[0] must be 1, 2 or 3` (probed). `withNumberInputs` filters on primitive and skips arrays, so a user who copies the recipe gets a form that can't be submitted. Fix: the morph fix above (`oneOf` can't hold morphs, so also coerce arrays whose `facts.choices` are all numbers). At minimum, put this case in the recipe's GOTCHA list.

**[med] The `description` collision is only documented in a recipe comment.** `README.md:44`, `SUPPORT_CATALOG.md:107`. Failure: the catalog tells users `.describe(…)` becomes help text. ArkType also uses `.describe(…)` as its error phrase, so `.describe('Must be 18 or older.')` produces `age must be Must be 18 or older.` (probed). Everyone who reads the README hits this. Fix: add a "Help text vs error text" section to README and the catalog: pair `description` with `expected`, show the example, and add a conformance-style test that pins the documented pattern.

**[med] Silent degrades are missing from the catalog.** `SUPPORT_CATALOG.md:72, 100`. Three cases:
- A nested discriminated union (`type({kind:"'a'",…}).or({kind:"'b'",…})`) becomes a single text input. An array of them gets `item: {valueShape:'scalar'}`.
- In a cyclic scope, `'parent?': 'user'` is an `alias` node and becomes a text input that submits a string where the validator expects an object. The catalog calls this "untested". It's tested now (by me), and it's wrong in a way you can't see.
- `'Date'` is listed as supported (`input type=date`), but FormData produces a string and `Date` rejects it.

Input-zod's catalog lists its equivalents. Fix: add catalog rows with evidence tests. For `alias`, consider throwing `arktypeToTree: recursive reference at parent (#89)` instead of rendering a field that can't be submitted.

**[med] Internals drift fails silently.** `arktypeInternals.ts:138-166`, `package.json:60` (`arktype: ^3`). Failure: a 3.x minor that renames `structure`/`keyOrder` or adds a node kind turns every nested field into `leaf` string inputs with no error. Your conformance oracle only runs against the lockfile version. Fix: a tripwire. An unknown `kind` (outside intersection/domain/proto/unit/union/morph/alias), or an object intersection with no `structure.keyOrder`, should throw `unsupported ArkType internals (tested 3.0.x)`. Add a CI job against `arktype@latest`.

**[low] A non-object root is only a runtime error.** `arktypeToTree.ts:22`. Typing the parameter as `Type<object>` rejects `arktypeToTree(type('string'))` at compile time and still accepts objects and `.narrow`ed objects. I checked this with `tsc` and `@ts-expect-error`. It costs nothing.

**[low] `oneOf` is a good escape hatch, but people will forget it, and it ties schemas to the form library.** `oneOf.ts:20`. What works: it's a real ArkType `Type`, so validation, `.infer`, error order and `toJsonSchema` all follow the written order. The trap: `.or('null')`, `type.enumerated` and plain unions reorder options without any signal. My probe confirmed `oneOf(...).or('null')` → a, b, c. At scale, half the selects will be alphabetical. Also, shared server/client schema modules now import a form library just to keep option order. Fixes:
1. Document the raw ArkType form (`type.schema({ branches, ordered: true })`) so domain code doesn't need the dependency.
2. Constrain `T` to all-string or all-number. `oneOf(1, '1', 2)` currently renders two radios labelled "1".
3. Optionally, ship a dev-only diagnostic resolver that flags a choice field whose `origin.schema` is an unordered string union.

**[nit] Integer exclusive bounds can be exact.** `arktypeInternals.ts:298-302`. `'number.integer < 10'` emits `maximum: 10`, so the browser allows 10 and ArkType rejects it. When `divisor === 1`, subtract or add 1 for `exclusive`. That would beat input-zod.

**[nit] Adoption cost of untyped paths.** Zod users moving over lose `layout` path autocompletion: `FormShape` gives `unknown` values, and the recipe casts `data as Data`. That's fine while the package is `private`. Keep it private until `infer.ts` lands. Don't publish half-typed.

## What I'd copy into my own lib

- **One cast boundary for a dependency's internals.** `asNode`/`asType` plus a typed `ArkNode` slice in one file (`arktypeInternals.ts:86-95`), so an upstream restructure touches only that file. Add the tripwire above and it's ready for production.
- **`origin.schema` is the author's real `Type` at every node.** Consumers can call `.allows()` or `.toJsonSchema()` per field without the library inventing anything. This is the right shape for any adapter.
- **When the type system has lost information, give users a typed helper that uses the dependency's own primitive.** `oneOf` uses ArkType's own `ordered: true` and patches nothing. Do this instead of guessing.
- **The support catalog as a contract** ("what it does today", with evidence per row), plus one conformance oracle shared across front-ends. That's how you keep three adapters honest. Once the missing rows above are added, it's the strongest doc in the package.

---

## Resolution (same day)

Fixed in #184:

- `T | undefined` (and `T | null | undefined`) compiles as `T` and is optional (`unwrap` peels `undefined`, `acceptsUndefined`).
- Morphs: compiled from the side a form collects (`formSide`). Parse morphs (string → number/integer/Date) read their output and become number/date inputs with `.to(…)` constraints. ArkType's ±MAX_SAFE_INTEGER range is skipped. String → string morphs read `.to(…)` lengths without the trim regex. Object, array and root pipes compile from their input.
- `arktypeToTree<S extends Type<object, any>>`: scoped types compile, and a non-object root is a type error.
- Internals guard: an unknown node kind or a missing `keyOrder` throws "tested with arktype 3.0.x". Peer and dev ranges are narrowed to `~3.0.6`.
- `oneOf`: a non-empty tuple constraint (rejects `oneOf()` and a widened spread), a single `as` cast, and JSDoc for set operations, one primitive per call, and `as const`.
- Exclusive integer bounds are exact. Regexes with `i`/`m`/`s` flags stay validation-only.
- Recipe: `withNumberInputs` converts numeric checkbox groups and skips fields whose schema accepts the string.
- README: choice-order caveats, the raw `type.schema({ ordered: true })` form, help text vs error text (`expected`), and coercion. The catalog has rows for all of the above, plus discriminated unions, recursive aliases, `Date`, and morph props under `.narrow()`.

Found while fixing: an object `.narrow()` over morph props makes the whole object a morph whose `.in` keeps only input types, so the per-prop morph is lost. Pinned by a test, documented, and filed in #191.

Filed as follow-ups:

- #187: typed paths via `inferIn`
- #188: `oneOf` name, labeled options, and a dev diagnostic
- #189: type the internals against `arktype/schema`, plus a CI job on `arktype@latest`
- #190: input-zod drops regex flags
- #191: discriminated unions, and morph props under `.narrow()` (recursive aliases stay on #89)
