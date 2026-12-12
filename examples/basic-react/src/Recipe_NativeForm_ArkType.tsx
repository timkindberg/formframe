// RECIPE: native `<form>` + FormData as the form-state layer, over ArkType —
// the twin of Recipe_NativeForm_Zod with the front-end swapped.
//
// FOUR files to copy, THREE of them shared verbatim with the other halves:
//
//   fieldPresentation.recipe.tsx     shared blank/match helpers + ValidationSummary
//   nativeValidation.recipe.tsx      stores + NativeValidationProvider + hook
//   nativeFieldControls.recipe.tsx   defaults bindings (`nativeFieldDefaults`)
//   this file                        the ArkType half
//
// Compared to the Zod version:
//
//   • CHOICE ORDER — ArkType unions are unordered: `'S' | 'M' | 'L'` comes
//     back as L, M, S. Write choice sets with `oneOf('S', 'M', 'L')` (from
//     `@formframe/input-arktype`) to keep the order you wrote. The color field
//     below is a plain union on purpose, so you can see the difference.
//   • NO `.refine` path: a cross-field rule is `.narrow((d, ctx) =>
//     ctx.reject({ path: [...] }))`. Like Zod's refine, it only runs once the
//     base object passes.
//   • COERCION — FormData values are strings. ArkType's parse morphs are its
//     `z.coerce` (`'string.integer.parse'` compiles to a number input and
//     parses the string itself), but this schema can't use them: a `.narrow` on
//     an object with morph props turns the whole object into a morph, and
//     FormFrame then only sees each prop's input side. So the numbers here are
//     plain, and `withNumberInputs` below converts them (checkbox groups
//     included) before ArkType sees the data. It skips any field whose schema
//     already accepts the string, so a parse morph elsewhere still works.
//   • GOTCHA — ArkType's `description` is also the "must be …" phrase in
//     its error messages, and FormFrame shows it as help text. Help text like
//     `'Must be 18 or older.'` turns into "age must be Must be 18 or older."
//     Set `expected` alongside it to keep the error phrase separate.
import { useState } from 'react'
import { type } from 'arktype'
import { fromStandardSchema, type Validator } from '@formframe/core'
import { arktypeToTree, oneOf } from '@formframe/input-arktype'
import { useFormTree } from '@formframe/renderer-react'
import {
  ValidationSummary,
  withMissingGroups,
} from './fieldPresentation.recipe'
import {
  NativeValidationProvider,
  useNativeValidator,
} from './nativeValidation.recipe'
import { nativeFieldDefaults } from './nativeFieldControls.recipe'

const schema = type({
  firstName: type('string >= 2').configure({
    title: 'First name',
    description: 'At least 2 characters.',
    expected: 'at least 2 characters',
  }),
  email: type('string.email').configure({ title: 'Email' }),
  'age?': type('number.integer >= 18').configure({
    title: 'Age',
    description: 'Must be 18 or older.',
    expected: 'a whole number, 18 or more',
  }),
  size: oneOf('XS', 'S', 'M', 'L', 'XL').configure({ title: 'T-shirt size' }),
  color: type("'red' | 'green' | 'blue'").configure({
    title: 'Favorite color',
  }),
  plan: oneOf(
    'free',
    'starter',
    'pro',
    'team',
    'business',
    'enterprise'
  ).configure({ title: 'Plan' }),
  rating: oneOf(1, 2, 3, 4, 5).configure({ title: 'Rate your last event' }),
  'sessions?': oneOf(1, 2, 3)
    .array()
    .configure({ title: 'Workshop sessions you’ll join' }),
  days: oneOf('Mon', 'Tue', 'Wed', 'Thu', 'Fri')
    .array()
    .atLeastLength(1)
    .configure({ title: 'Days you can attend' }),
  'newsletter?': type('boolean').configure({ title: 'Send me the newsletter' }),
  password: type('string >= 8').configure({ title: 'Password' }),
  confirmPassword: type('string').configure({ title: 'Confirm password' }),
  address: type({
    street: type('string >= 1').configure({ title: 'Street' }),
    'city?': type('string').configure({ title: 'City' }),
  }).configure({ title: 'Address' }),
}).narrow((d, ctx) =>
  d.password === d.confirmPassword
    ? true
    : ctx.reject({
        message: 'Passwords must match.',
        path: ['confirmPassword'],
      })
)

type Data = typeof schema.infer

const tree = arktypeToTree(schema)

function toNumber(value: unknown): unknown {
  if (typeof value !== 'string' || value.trim() === '') return value
  const n = Number(value)
  return Number.isNaN(n) ? value : n
}

/** FormData only carries strings, so convert every numeric field the tree knows
 * about (number/integer inputs, and radio or checkbox groups whose options are
 * numbers) before ArkType sees the data. A field whose schema already accepts the
 * string, like a `string.integer.parse` morph, is left for ArkType to parse.
 * Top-level and nested object fields; array items are left alone. */
function withNumberInputs<T>(validator: Validator<T>): Validator<T> {
  const numericFields = tree
    .getAllFields()
    .filter(
      ({ facts }) =>
        facts.primitive === 'number' ||
        facts.primitive === 'integer' ||
        (facts.choices?.length &&
          facts.choices.every((c) => typeof c.value === 'number'))
    )

  return (data) => {
    const copy = structuredClone(data) as Record<string, unknown>
    for (const field of numericFields) {
      const keys = field.path.split('.')
      let parent: Record<string, unknown> | undefined = copy
      for (const key of keys.slice(0, -1)) {
        const next: unknown = parent?.[key]
        parent =
          next && typeof next === 'object'
            ? (next as Record<string, unknown>)
            : undefined
      }
      const last = keys[keys.length - 1]
      const raw = parent?.[last]
      if (!parent || raw === undefined) continue
      const converted = Array.isArray(raw) ? raw.map(toNumber) : toNumber(raw)
      if (!field.facts.origin.schema.allows(raw)) parent[last] = converted
    }
    return validator(copy as T)
  }
}

// Same nested-empty glue as the other twins (see withMissingGroups).
const validator = withMissingGroups(
  withNumberInputs(fromStandardSchema(schema)),
  ['address']
)

export default function App() {
  const { form, SchemaFields } = useFormTree(tree, {
    defaults: nativeFieldDefaults,
  })
  const { validation, submit, revalidate } = useNativeValidator(form, validator)
  const [submitted, setSubmitted] = useState<Data | null>(null)

  return (
    <div>
      <h1>Native form over ArkType (recipe)</h1>
      <p>
        <code>arktypeToTree(schema)</code> compiles the form by reading
        ArkType&apos;s own node tree; <code>fromStandardSchema(schema)</code>{' '}
        validates with the same type. Compare <strong>T-shirt size</strong>{' '}
        (written with <code>oneOf</code>, order kept) to{' '}
        <strong>Favorite color</strong> (written{' '}
        <code>{"'red' | 'green' | 'blue'"}</code>, a plain union, which ArkType
        sorts). Plan has six options, so it renders as a select.
      </p>

      <form
        noValidate
        onSubmit={submit((data) => setSubmitted(data as Data))}
        onInput={revalidate}
      >
        <ValidationSummary
          errors={validation.submitted ? validation.errors : []}
          form={form}
        />
        <NativeValidationProvider {...validation}>
          <SchemaFields />
        </NativeValidationProvider>
        <button type="submit" style={{ marginTop: 12 }}>
          Submit
        </button>
      </form>

      {submitted && (
        <>
          <p style={{ color: 'green' }}>Submitted valid data:</p>
          <pre>{JSON.stringify(submitted, null, 2)}</pre>
        </>
      )}
    </div>
  )
}

// ─── MAINTAINER NOTES (not part of the recipe) ───────────────────────────────
// • Third front-end twin of Recipe_NativeForm_JSONSchema (#183).
// • withNumberInputs lives here, not in a shared recipe file, until a second
//   front-end without built-in coercion needs it.
// ──────────────────────────────────────────────────────────────────────────────
