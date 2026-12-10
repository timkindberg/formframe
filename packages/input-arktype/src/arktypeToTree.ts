import type { FormShape, TypedTree } from '@formframe/core'
import { present, defaultPresentation } from '@formframe/core'
import type { Type } from 'arktype'
import { compileRoot } from './compile'

/**
 * Compile an ArkType object type into the neutral @formframe/core tree (#183).
 *
 * The ArkType front-end transcribes the type's node tree into the neutral tree by
 * DIRECT introspection (no ArkType → JSON Schema round-trip, the ADR 034 rule) —
 * it calls Core's neutral builders (ADR 033 §3) — then the shipped default
 * presentation runs over it: scalar-choice array containers collapse into one
 * multiselect/checkboxes leaf (ADR 030 §3) and every leaf gets its widget/parts.
 * All *lowering* lives in present(), never the front-end.
 *
 * The tree carries the neutral base {@link FormShape} brand (the ADR 049 runtime
 * door): it works with `useFormTree`, but paths are plain strings and values are
 * `unknown`. Path/value narrowing off the ArkType type (input-zod's `infer.ts`
 * counterpart) is a follow-up. The brand is a compile-time phantom (ADR 048 §3),
 * so the runtime value is an ordinary tree and the cast is honest.
 */
export function arktypeToTree(schema: Type): TypedTree<FormShape, Type> {
  return present<Type>(
    compileRoot(schema),
    defaultPresentation
  ) as unknown as TypedTree<FormShape, Type>
}
