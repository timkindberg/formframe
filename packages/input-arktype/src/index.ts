/**
 * @formframe/input-arktype
 *
 * The ArkType front-end (#183): compiles an ArkType type into the neutral
 * @formframe/core form tree by direct introspection of ArkType's node tree
 * (no ArkType → JSON Schema conversion, the ADR 034 rule). Core imports nothing
 * from here — the dependency points one way (front-end → Core).
 */

export const VERSION = '0.0.0'

export { arktypeToTree } from './arktypeToTree'
export { oneOf } from './oneOf'
export type { OneOfValue } from './oneOf'
