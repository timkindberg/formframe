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
 * `.or('null')`: `.or` builds a new, normalized union and drops the order.
 */
export function oneOf<const T extends readonly OneOfValue[]>(
  ...values: T
): Type<T[number]> {
  if (values.length === 0) {
    throw new Error('oneOf needs at least one value')
  }
  return type.schema({
    branches: values.map((unit) => ({ unit })),
    ordered: true,
  }) as unknown as Type<T[number]>
}
