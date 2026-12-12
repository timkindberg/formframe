import { type, type Type } from 'arktype'

/** A value `oneOf` accepts: what a form option can carry, plus `null`. */
export type OneOfValue = string | number | null

/**
 * A literal choice set that keeps the order you write it in.
 *
 * ArkType unions are unordered: `"'red' | 'green' | 'blue'"` is normalized to
 * blue, green, red, and the written order is gone once the type is built, so a
 * radio group or select compiled from it can't follow it. `oneOf` builds the
 * same union through ArkType's own `ordered: true` union schema instead. It is a
 * plain ArkType `Type`: it validates, infers `'red' | 'green' | 'blue'`, and nests
 * in objects, `.array()` and `.describe()` with its order intact. ArkType's error
 * messages and `toJsonSchema()` `enum` follow the written order too.
 *
 * Put `null` in the list (`oneOf('a', 'b', null)`) rather than calling
 * `.or('null')`. Any set operation builds a new, normalized union and drops the
 * order: `.or`, `.exclude`, `.extract`.
 *
 * Use one primitive per call: all strings or all numbers (plus `null`). A form
 * submits strings, so a mixed set like `oneOf('a', 1)` can't be coerced back.
 * Spreading an array needs `as const` (`oneOf(...sizes)` with
 * `const sizes = ['S', 'M'] as const`).
 */
export function oneOf<const T extends readonly [OneOfValue, ...OneOfValue[]]>(
  ...values: T
): Type<T[number]> {
  if (values.length === 0) {
    throw new Error('oneOf needs at least one value')
  }
  return type.schema({
    branches: values.map((unit) => ({ unit })),
    ordered: true,
  }) as Type<T[number]>
}
