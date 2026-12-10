# FormFrame

Automatic forms from schemas without losing control.

FormFrame compiles the schema that already describes your data into a common
form tree, then renders sensible default fields from that tree. Keep the
generated form where it works; replace a node, layout, or field part where your
product needs something specific.

Zod and JSON Schema input packages ship today. Other schema languages and
application-specific models can target the same public tree without requiring a
different renderer.

## Quick start

In an existing React and TypeScript app:

```bash
npm install @formframe/core @formframe/input-zod \
  @formframe/renderer-react zod
```

```tsx
import { z } from 'zod'
import { zodToTree } from '@formframe/input-zod'
import { useFormTree } from '@formframe/renderer-react'

const profileSchema = z.object({
  name: z.string().min(1).meta({ title: 'Name' }),
  email: z.string().email().meta({ title: 'Email' }),
  role: z
    .enum(['Developer', 'Designer', 'Product manager'])
    .meta({ title: 'Role' }),
  updates: z.boolean().optional().meta({ title: 'Send me product updates' }),
})

const profileTree = zodToTree(profileSchema)

export function ProfileForm() {
  const { SchemaFields, submit } = useFormTree(profileTree)

  return (
    <form onSubmit={submit((data) => console.log(data))}>
      <SchemaFields />
      <button type="submit">Save profile</button>
    </form>
  )
}
```

`SchemaFields` renders the form content. You keep ownership of the `<form>`,
buttons, loading state, navigation, and success flow. The default path uses
native uncontrolled controls and assembles nested submission data from
`FormData`.

## Add schema validation

Validation production is a non-goal ([ADR 050](./architecture_records/050_validation_is_a_non_goal.md)).
The library **renders** errors via `<Default of={field} errors={…} />`; a
form-framework recipe **produces** them. There is no `useFormTree({ validator })`,
no `createZodValidator`, and no `validation-*` package.

**Pick a recipe. Copy it. Don't invent a store.**

1. **Render** — inject the field's current errors (directly, or from a custom
   control). The field gets `aria-invalid` / `aria-describedby` and an error
   list:

   ```tsx
   import { Default, type ControlProps } from '@formframe/renderer-react'
   import type { ValidationError } from '@formframe/core'

   function InputControl({ node, path }: ControlProps<'input'>) {
     const errors: ValidationError[] = useMyValidationErrors(path)
     return <Default of={node} errors={errors} />
   }
   ```

2. **Produce** — copy a stack from [`examples/basic-react`](./examples/basic-react):
   - Native `<form>` + FormData (`Recipe_NativeForm_*`) — no form-state library
   - React Hook Form (`Recipe_ReactHookForm_*`) — existing RHF / resolver interop
   - TanStack Form (`Recipe_TanStackForm_*`) — existing TanStack / Standard Schema

3. **Validator source** — independently of the stack:
   - **Zod / ArkType / Valibot:** `fromStandardSchema`, or the form library's
     Standard Schema resolver.
   - **JSON Schema:** copy `ajvValidator.recipe.ts`.

`ValidationError`, `groupErrorsByPath`, `Validator`, `ValidationResult`, and
the Standard Schema helpers (`fromStandardSchema` / `toStandardSchema`) stay
in `@formframe/core` as shared display/interop vocabulary — not a library
validation runtime.

## Customize generated fields

**Defaults** are the kind-wide table of templates + parts
(`useFormTree(tree, { defaults })`). **Intercept** is this node
(`<SchemaFields intercept={…} />`). Kind-wide look and form-lib wiring live
on defaults, not on a winning intercept.

Org → team → feature composition is userland. Close over team defaults with a
wrapper hook — there is no library context:

```tsx
import {
  useFormTree,
  mergeDefaults,
  nativeDefaults,
  type UseFormTreeOptions,
} from '@formframe/renderer-react'
import type { GroupNode } from '@formframe/core'

const teamDefaults = mergeDefaults(nativeDefaults, {
  field: { label: TeamLabel },
})

function useTeamFormTree<S>(tree: GroupNode<S>, options?: UseFormTreeOptions<S>) {
  return useFormTree(tree, {
    ...options,
    defaults: mergeDefaults(teamDefaults, options?.defaults ?? {}),
  })
}
```

Path intercepts are the exception layer — pass them to `SchemaFields`:

```tsx
import { z } from 'zod'
import { zodToTree } from '@formframe/input-zod'
import { type InterceptMap } from '@formframe/renderer-react'

const schema = z.object({
  email: z.string().email().meta({ title: 'Email' }),
  address: z
    .object({
      street: z.string().meta({ title: 'Street' }),
      city: z.string().meta({ title: 'City' }),
    })
    .meta({ title: 'Address' }),
})

const tree = zodToTree(schema)

// Hoist handlers that call hooks. String keys + annotated handler props are fine
// until a FormShape-typed map lands (#87).
const customizeIntercept = {
  email: ({ parts }) => (
    <>
      <span>
        <parts.Label />
        <small> Account notifications only.</small>
      </span>
      <parts.Control />
      <parts.Errors />
    </>
  ),
  address: ({ parts, children }) => (
    <section className="address-grid">
      <parts.Label />
      {children}
    </section>
  ),
} satisfies InterceptMap

export function ProfileForm() {
  const { SchemaFields, submit } = useTeamFormTree(tree)

  return (
    <form onSubmit={submit((data) => console.log(data))}>
      <SchemaFields intercept={customizeIntercept} />
      <button type="submit">Save profile</button>
    </form>
  )
}
```

Use a **path map** (`{ email: Handler, 'address.street': { control: X } }`) or a
**bag** (`{ paths: { … }, where: [[pred, Handler], …] }`) for path-specific
customization. A hand-written **function**
`(node, { Default, Children }) => …` is the floor — the map and bag lower to
it. One winning handler per node; **specificity replaces order**: exact path,
then `where`, then defaults. Unmatched nodes keep the team defaults.

Handlers place parts (`<parts.Label />`, `<parts.Control />`, `{children}` for
a group's descendants) or re-enter the whole node with `<Default />`. If the
exception is one part, a parts object is the same move as
`<Default parts>` — `{ 'address.street': { control: StreetControl } }` — not a
handler that re-places Label/Errors. Hoist handlers that call hooks. Recipes
pass **defaults** (error inject, form-lib wiring) through
`useFormTree({ defaults })` — not a winning intercept.

The numbered gallery in [`examples/basic-react`](./examples/basic-react) walks
up to the function floor on purpose ([App_08](./examples/basic-react/src/App_08_React+Overrides.tsx)
is the hand-written intercept). Copy a recipe, or
[App_16](./examples/basic-react/src/App_16_React+Customize.tsx) /
[App_17](./examples/basic-react/src/App_17_React+CustomizeZod.tsx), for the
path-map / bag path.

`Default` and `Children` are also exported from
`@formframe/renderer-react` for authored layouts outside an intercept handler.

## Choose a schema input

Input compilers are peers: each translates one source into the same FormFrame
tree. A source's ability to validate through Standard Schema does not make it a
structural form input.

| Source | Form generation | Validation |
|---|---|---|
| Zod v4 | `zodToTree` from the maintained `@formframe/input-zod` package | `fromStandardSchema` (Core), or the form library's Standard Schema resolver |
| JSON Schema draft-07 | `jsonSchemaToTree` from the maintained `@formframe/input-jsonschema` package | Copy `ajvValidator.recipe.ts` from the examples |
| ArkType 3 | `arktypeToTree` from `@formframe/input-arktype` (MVP, unpublished; runtime-tree typing only) | `fromStandardSchema` (Core) |
| Valibot | No maintained input package yet; a compiler can target Core's public tree builders | `fromStandardSchema` |
| Your own source | Write a small compiler against Core's public builders | Supply any FormFrame `Validator`, produced by a recipe you own |

Switching the quick start to JSON Schema changes the compiler, not the React
binding:

```tsx
import { jsonSchemaToTree } from '@formframe/input-jsonschema'

const profileTree = jsonSchemaToTree({
  type: 'object',
  properties: {
    name: { type: 'string', title: 'Name' },
    email: { type: 'string', format: 'email', title: 'Email' },
  },
  required: ['name', 'email'],
})
```

See the evidence-backed support catalogs for exact current behavior:

- [Zod support](./packages/input-zod/SUPPORT_CATALOG.md)
- [JSON Schema support](./packages/input-jsonschema/SUPPORT_CATALOG.md)

## How it composes

![FormFrame composition reels with Zod, Standard Schema, default presentation, native FormData, and React selected among interchangeable capability options](./assets/how-it-composes.svg)

The highlighted row is the stack used by the complete React example, not the
only supported composition. Asterisks mark planned or bring-your-own examples,
not maintained packages available today.

Core is the neutral boundary: it imports no schema language, framework,
validator, form-state library, or DOM API. Compilation, validation,
presentation, rendering, and form state remain independently composable. Most
React users can stay on the `zodToTree` or `jsonSchemaToTree` plus `useFormTree`
path and only use the lower interfaces when they need a new adapter.

## Clear ownership boundaries

FormFrame owns the reusable form mechanics:

- a schema-neutral tree that input packages compile into;
- sensible default controls and semantic field structure;
- nested objects, repeatable arrays, choices, and `FormData` assembly;
- recursive node, subtree, and part customization;
- presentation, renderer, and validator contracts that applications can
  replace independently.

Your application keeps the product decisions:

- the `<form>` element, buttons, and submit lifecycle;
- loading, saving, cancellation, success, and navigation;
- layout, copy, styling, and design-system components;
- when validation runs and when errors become visible;
- whether a form needs reactive state at all.

There is deliberately no library-owned page shell or kitchen-sink form
component. Generated fields remain content inside ordinary application code.

## Native by default, reactive when needed

The reference path uses native uncontrolled controls and `FormData`: no
form-state dependency, no value-driven React rerender on every keystroke, and
enough behavior for static and submit-time forms.

Reach for a reactive form-state adapter when a form needs live dependencies,
controlled values, dirty-state orchestration, or interop with an existing form
platform. React Hook Form and similar integrations are reference recipes to
copy and adapt, not a growing matrix of maintained wrapper packages. Validation
production follows the same rule ([ADR 050](./architecture_records/050_validation_is_a_non_goal.md)):
it is BYO via the form framework your recipe wires up, not a library-owned
runtime.

The same rule applies to customization data. React makes code-first exceptions
easy through JSX. When the customization itself must be stored in a database,
put that serializable policy in a source-specific or application adapter rather
than expanding Core into another UI schema. **Serialize when you must; code when
you can.**

## When FormFrame fits

FormFrame is a good fit when schemas are real application data:

- forms come from APIs, databases, configuration, or shared domain models;
- most fields should be generated, while a few need product-specific UX;
- several forms should share one presentation and validation approach;
- layout belongs in application code rather than a second schema.

If every field is static and hand-designed, or the primary need is a
controlled-value state manager, a regular form library will usually be simpler.

## Main packages

| Package | Purpose |
|---|---|
| `@formframe/core` | Schema-neutral form tree, presentation, submission, validation vocabulary (`ValidationError`, `Validator`, `ValidationResult`, `groupErrorsByPath`), and Standard Schema interop |
| `@formframe/input-zod` | Zod v4 input compiler |
| `@formframe/input-jsonschema` | JSON Schema draft-07 input compiler |
| `@formframe/renderer-react` | React hook, default renderer, continuation customization, and error display |
| `@formframe/renderer-vanilla` | DOM and string renderer |

Validation production lives in recipes ([ADR 050](./architecture_records/050_validation_is_a_non_goal.md)):
copy the example stacks under `examples/basic-react` (including
`ajvValidator.recipe.ts` for JSON Schema + AJV). The library does not ship a
validation runtime package.

FormFrame is under active pre-v1 development; public APIs may still change.

## Design principles

- A schema generates the ordinary form; code handles the exceptions.
- No schema language, renderer, validator, or form-state library is privileged
  by Core.
- Every default provides a way back into the engine.
- Capabilities are injected explicitly; FormFrame does not guess behavior from
  a node's origin.
- Core stays stateless and stubborn. User-written adapters extend it rather than
  forking it.
- New seams are earned by real implementations, not designed speculatively.

## Learn more

- [Example app](./examples/basic-react)
- [Architecture](./ARCHITECTURE.md)
- [Project glossary](./CONTEXT.md)
- [Architecture decisions](./architecture_records)
- [Contributor and agent workflow](./AGENTS.md)

## License

MIT
