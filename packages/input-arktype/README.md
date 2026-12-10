# @formframe/input-arktype

ArkType 3 **front-end** for `@formframe/core` (#183). Compiles an ArkType type into the neutral form-tree IR by direct introspection of its node tree, with no ArkType → JSON Schema round-trip (the ADR 034 rule), then runs the shipped default presentation.

**Status: MVP, not published.** Runtime compile is covered by the shared input-conformance oracle. Type-level path/value narrowing (input-zod's `infer.ts`) is not built yet: the tree carries the neutral `FormShape` brand, so paths are plain strings and values are `unknown`.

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

ArkType unions are unordered: `"'S' | 'M' | 'L'"` is normalized to L, M, S before FormFrame ever sees it, and the written order can't be recovered. `oneOf('S', 'M', 'L')` builds ArkType's own ordered union instead. It's a normal `Type` (validates, infers `'S' | 'M' | 'L'`, nests and `.array()`s), and the radios or select follow the order you wrote. Put `null` inside it (`oneOf('S', 'M', null)`) rather than calling `.or('null')`, which re-normalizes. Plain numeric unions are sorted numerically.

## Exports

- `arktypeToTree(type)` → `TypedTree<FormShape, Type>`
- `oneOf(...values)` → `Type<values[number]>`, an ordered literal union

Internal modules (`compile.ts`, `arktypeInternals.ts`) are not public API.
