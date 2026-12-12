# @formframe/input-arktype

ArkType 3 **front-end** for `@formframe/core` (#183). Compiles an ArkType type into the neutral form-tree IR by direct introspection of its node tree, with no ArkType → JSON Schema round-trip (the ADR 034 rule), then runs the shipped default presentation.

**Status: MVP, not published.** Runtime compile is covered by the shared input-conformance oracle. Type-level path/value narrowing (input-zod's `infer.ts`) is not built yet (#187): the tree carries the neutral `FormShape` brand, so paths are plain strings and values are `unknown`.

## Usage

```typescript
import { type } from 'arktype'
import { arktypeToTree, oneOf } from '@formframe/input-arktype'
import { fromStandardSchema } from '@formframe/core'

const Person = type({
  name: type('string >= 1').configure({ title: 'Name' }),
  'email?': 'string.email',
  size: oneOf('S', 'M', 'L', 'XL'), // options render in this order
})

const tree = arktypeToTree(Person)
const validate = fromStandardSchema(Person) // ArkType implements Standard Schema
```

Pair with `@formframe/renderer-react`'s `useFormTree(tree)` for rendering and submission (ADR 035).

## Support catalog

**[SUPPORT_CATALOG.md](./SUPPORT_CATALOG.md)**: what `arktypeToTree` does today with each ArkType shape (supported, qualified, degraded, ignored, rejected).

## Pipeline

1. `compileRoot`: structural transcription via `arktypeInternals.ts` → `compile.ts`
2. `present(defaultPresentation)`: default widgets (`@formframe/core`)

## Choice order: use `oneOf`

ArkType unions are unordered: `"'S' | 'M' | 'L'"` is normalized to L, M, S before FormFrame ever sees it, and the written order can't be recovered. `oneOf('S', 'M', 'L')` builds ArkType's own ordered union instead. It's a normal `Type` (validates, infers `'S' | 'M' | 'L'`, nests and `.array()`s), and the radios or select follow the order you wrote. Plain numeric unions are sorted numerically.

- Put `null` inside it (`oneOf('S', 'M', null)`). Any set operation (`.or`, `.exclude`, `.extract`) builds a new, normalized union and drops the order.
- Use one primitive per call: all strings or all numbers. A form submits strings, so `oneOf('a', 1)` can't be told apart from `oneOf('a', '1')` on the way back.
- Spreading an array needs `as const`: `oneOf(...sizes)` with `const sizes = ['S', 'M'] as const`.
- Schema modules that shouldn't import a form library can build the same thing with ArkType alone: `type.schema({ branches: [{ unit: 'S' }, { unit: 'M' }], ordered: true })` (untyped; `oneOf` adds the inference).

## Help text vs error text

FormFrame shows `description` as a field's help text. ArkType also uses `description` as the "must be …" phrase in its own error messages, so `.describe('Must be 18 or older.')` produces the error "age must be Must be 18 or older." Set `expected` next to it to give errors their own phrase:

```typescript
type('number.integer >= 18').configure({
  description: 'Must be 18 or older.', // help text
  expected: 'a whole number, 18 or more', // "age must be a whole number, 18 or more"
})
```

## Coercion: parse morphs

A form submits strings. ArkType's parse morphs are its `z.coerce`, and they compile to the control for what they parse to: `'string.numeric.parse'` and `type('string.integer.parse').to('number >= 18')` become number inputs (with `min` from `.to(…)`), `'string.date.parse'` a date input. The browser submits a string and the morph parses it, so no extra glue is needed.

One limit: a `.narrow()` on an object that has morph props turns the whole object into a morph, and ArkType keeps only each prop's input type. Those props then compile as plain strings. Put cross-field rules on a morph-free object, or convert number fields before validating (see the native ArkType recipe in `examples/basic-react`).

## Exports

- `arktypeToTree(type)` → `TypedTree<FormShape, Type>`
- `oneOf(...values)` → `Type<values[number]>`, an ordered literal union

Internal modules (`compile.ts`, `arktypeInternals.ts`) are not public API.
