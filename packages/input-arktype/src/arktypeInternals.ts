// ArkType 3 introspection (the ArkType sister of input-zod's zodInternals.ts).
//
// An ArkType `Type` IS the root of a node tree (`type(...).internal === type(...)`),
// and every nested node is itself a `Type`. Each node has a `kind`:
//
// - `intersection`: a `basis` (a `domain` or `proto` node) plus `refinements`
//   (`minLength`, `max`, `divisor`, `pattern`, `predicate`, … and a `structure`
//   for objects and arrays)
// - `domain`: a bare `string` / `number` / `object` / `bigint` / …
// - `proto`: a bare class instance (`Date`, `Array`)
// - `unit`: one literal value
// - `union`: `branches`; ArkType models `boolean` as the union `false | true`, and
//   it NORMALIZES branch order (unions are unordered), so `'red' | 'green' | 'blue'`
//   reads back as blue, green, red. A union built with `inner.ordered: true` (what
//   `oneOf` makes) keeps its branches as written.
// - `morph`: a pipe/transform
//
// An object's `structure` keeps the declared key order in `keyOrder` and its props
// in `byKey` (each `required` or `optional`, the latter maybe carrying a `default`).
//
// This module is the ONE place that reads those internals. It models only the
// slices the form cares about and casts at a single boundary (`asNode`/`asType`),
// so the compiler works against typed helpers. If ArkType restructures its nodes,
// this is the only file to touch.

import type { Type } from 'arktype'
import type { SelectOption } from '@formframe/core'

interface ArkMeta {
  title?: string
  description?: string
  format?: string
  keyword?: string
  jsonSchema?: unknown
}

/** One refinement of an intersection (`minLength`, `max`, `pattern`, …). */
interface ArkRefinement {
  kind: string
  rule?: unknown
  exclusive?: boolean
  meta: ArkMeta
}

interface ArkProp {
  kind: 'required' | 'optional'
  key: string | symbol
  value: ArkNode
}

interface ArkSequence {
  prefix?: readonly ArkNode[]
  optionals?: readonly ArkNode[]
  defaultables?: readonly unknown[]
  variadic?: ArkNode
  postfix?: readonly ArkNode[]
}

interface ArkStructure {
  keyOrder: ReadonlyArray<string | symbol>
  byKey: Record<string | symbol, ArkProp>
  index?: readonly unknown[]
  sequence?: ArkSequence
}

/** The slices of an ArkType node this front-end reads. */
export interface ArkNode {
  kind: string
  expression: string
  meta: ArkMeta
  // union
  branches?: readonly ArkNode[]
  inner?: { ordered?: boolean }
  // unit
  unit?: unknown
  // domain (also the basis of an intersection)
  domain?: string
  // proto (also the basis of an intersection)
  proto?: unknown
  // intersection
  basis?: ArkNode | null
  refinements?: readonly ArkRefinement[]
  structure?: ArkStructure
}

/** The single cast into the node view of a `Type`. */
export function asNode(schema: Type): ArkNode {
  return schema as unknown as ArkNode
}

/** The single cast back: every node is itself a `Type`, so a nested prop value can
 * be handed to a consumer as the author's real ArkType schema (`origin.schema`). */
export function asType(node: ArkNode): Type {
  return node as unknown as Type
}

function isNullUnit(node: ArkNode): boolean {
  return node.kind === 'unit' && node.unit === null
}

/**
 * The branches a value can take, with `null` peeled off: the ArkType analogue of
 * Zod's wrapper chain. `string | null` → `[string]`; `boolean` → `[false, true]`;
 * a non-union → `[node]`. `null` never makes a key optional: like Zod's
 * `.nullable()`, the key stays required and only its value may be null.
 */
export function unwrap(node: ArkNode): readonly ArkNode[] {
  if (node.kind !== 'union' || !node.branches) return [node]
  const branches = node.branches.filter((b) => !isNullUnit(b))
  return branches.length ? branches : node.branches
}

/** The single node a branch list reduces to, if it is exactly one. */
export function single(branches: readonly ArkNode[]): ArkNode | undefined {
  return branches.length === 1 ? branches[0] : undefined
}

function refinementsOf(node: ArkNode): readonly ArkRefinement[] {
  return node.kind === 'intersection' ? (node.refinements ?? []) : []
}

function basisOf(node: ArkNode): ArkNode | undefined {
  if (node.kind === 'intersection') return node.basis ?? undefined
  if (node.kind === 'domain' || node.kind === 'proto') return node
  return undefined
}

function isDomain(node: ArkNode, domain: string): boolean {
  const basis = basisOf(node)
  return basis?.kind === 'domain' && basis.domain === domain
}

function isProto(node: ArkNode, proto: unknown): boolean {
  const basis = basisOf(node)
  return basis?.kind === 'proto' && basis.proto === proto
}

/** How the compiler should treat a (null-peeled) branch list. */
export type ShapeKind = 'object' | 'array' | 'leaf'

/**
 * `object` for a declared-keys object (`{ … }`, including the empty `{}`); `array`
 * for a homogeneous `T[]`; `leaf` for everything else. A record (index signature
 * only) and a tuple (a `prefix` sequence) are leaves: their structure is not
 * decomposed, mirroring Zod's `z.record` / `z.tuple`.
 */
export function shapeOf(branches: readonly ArkNode[]): ShapeKind {
  const node = single(branches)
  if (!node || node.kind !== 'intersection' || !node.structure) return 'leaf'
  const { structure } = node
  if (isProto(node, Array)) {
    const seq = structure.sequence
    const homogeneous =
      seq?.variadic !== undefined &&
      !seq.prefix?.length &&
      !seq.optionals?.length &&
      !seq.postfix?.length
    return homogeneous ? 'array' : 'leaf'
  }
  if (isDomain(node, 'object')) {
    const recordOnly =
      (structure.index?.length ?? 0) > 0 && structure.keyOrder.length === 0
    return recordOnly ? 'leaf' : 'object'
  }
  return 'leaf'
}

export interface ArkProperty {
  key: string
  value: ArkNode
  /** False for an optional key (`'key?'`, or a key with a default). */
  required: boolean
}

/** An object's string-keyed props in DECLARED order (`structure.keyOrder`; the
 * `.json` and `.props` views sort keys alphabetically). Symbol keys are skipped:
 * they can't be form field names. */
export function readProps(node: ArkNode): ArkProperty[] {
  const structure = node.structure
  if (!structure) return []
  const props: ArkProperty[] = []
  for (const key of structure.keyOrder) {
    if (typeof key !== 'string') continue
    const prop = structure.byKey[key]
    if (!prop) continue
    props.push({ key, value: prop.value, required: prop.kind === 'required' })
  }
  return props
}

interface LengthBounds {
  min?: number
  max?: number
}

/** `minLength` / `maxLength` / `exactLength` refinements, for strings and arrays. */
function readLength(node: ArkNode): LengthBounds {
  const out: LengthBounds = {}
  for (const r of refinementsOf(node)) {
    if (typeof r.rule !== 'number') continue
    if (r.kind === 'minLength') out.min = r.rule
    else if (r.kind === 'maxLength') out.max = r.rule
    else if (r.kind === 'exactLength') {
      out.min = r.rule
      out.max = r.rule
    }
  }
  return out
}

/** A homogeneous array's element and its length bounds (`shapeOf` === 'array'). */
export function readArray(node: ArkNode): {
  element: ArkNode | undefined
  minItems?: number
  maxItems?: number
} {
  const { min, max } = readLength(node)
  return {
    element: node.structure?.sequence?.variadic,
    ...(min !== undefined && { minItems: min }),
    ...(max !== undefined && { maxItems: max }),
  }
}

/** Neutral scalar facts read off a (null-peeled) leaf. */
export interface ScalarInfo {
  primitive: 'string' | 'number' | 'integer' | 'boolean'
  format?: string
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
  pattern?: string
}

function isUnitBranches(branches: readonly ArkNode[]): boolean {
  return branches.every((b) => b.kind === 'unit')
}

function primitiveOfValue(value: unknown): ScalarInfo['primitive'] {
  if (typeof value === 'number') return 'number'
  if (typeof value === 'boolean') return 'boolean'
  return 'string'
}

function formatOfJsonSchema(jsonSchema: unknown): string | undefined {
  if (typeof jsonSchema !== 'object' || jsonSchema === null) return undefined
  const format = (jsonSchema as { format?: unknown }).format
  return typeof format === 'string' ? format : undefined
}

/**
 * The format a built-in string keyword declares, read generically off node or
 * refinement meta: `string.email` and `string.date.iso` carry `meta.format`;
 * `string.url` carries `meta.jsonSchema.format` (`uri`). Unknown formats pass
 * through: present() keeps them a text input, readable on `facts.format`.
 */
function readFormat(node: ArkNode): string | undefined {
  if (node.meta.format) return node.meta.format
  for (const r of refinementsOf(node)) {
    const format = r.meta.format ?? formatOfJsonSchema(r.meta.jsonSchema)
    if (format) return format
  }
  return undefined
}

/** True for a refinement contributed by a built-in keyword (`string.email`'s
 * regex) rather than written by the author: it is the format, not a pattern. */
function isKeywordRefinement(r: ArkRefinement): boolean {
  return r.meta.keyword !== undefined || r.meta.format !== undefined
}

/**
 * Read the neutral scalar facts of a (null-peeled) leaf. Unit branches settle the
 * primitive from their values (`false | true` is the boolean). Anything this MVP
 * doesn't model (a morph, a non-unit union, `unknown`, `bigint`, a record, a
 * tuple) degrades to a plain string, as in input-zod.
 */
export function readScalar(branches: readonly ArkNode[]): ScalarInfo {
  if (isUnitBranches(branches)) {
    const values = branches.map((b) => b.unit)
    const primitive = primitiveOfValue(values[0])
    const uniform = values.every((v) => primitiveOfValue(v) === primitive)
    return { primitive: uniform ? primitive : 'string' }
  }

  const node = single(branches)
  if (!node) return { primitive: 'string' }

  if (isProto(node, Date)) return { primitive: 'string', format: 'date' }

  if (isDomain(node, 'number')) {
    const info: ScalarInfo = { primitive: 'number' }
    for (const r of refinementsOf(node)) {
      if (r.kind === 'divisor' && r.rule === 1) info.primitive = 'integer'
      // An exclusive bound (`number > 0`) still maps to the inclusive HTML hint,
      // the same approximation input-zod makes for `.positive()`.
      else if (r.kind === 'min' && typeof r.rule === 'number') {
        info.minimum = r.rule
      } else if (r.kind === 'max' && typeof r.rule === 'number') {
        info.maximum = r.rule
      }
    }
    return info
  }

  if (isDomain(node, 'string')) {
    const info: ScalarInfo = { primitive: 'string' }
    const { min, max } = readLength(node)
    if (min !== undefined) info.minLength = min
    if (max !== undefined) info.maxLength = max
    const format = readFormat(node)
    if (format) info.format = format
    // HTML takes one pattern: the first author-written one wins.
    const pattern = refinementsOf(node).find(
      (r) =>
        r.kind === 'pattern' &&
        typeof r.rule === 'string' &&
        !isKeywordRefinement(r)
    )
    if (pattern) info.pattern = pattern.rule as string
    return info
  }

  return { primitive: 'string' }
}

function toOption(value: string | number): SelectOption {
  return { value, label: String(value) }
}

/** True for a union built with ArkType's `ordered: true` (what `oneOf` makes):
 * its branches are in the order the author wrote them. */
function isOrdered(node: ArkNode): boolean {
  return node.kind === 'union' && node.inner?.ordered === true
}

/**
 * The finite option set of a declared node that is a union of string/number
 * literals (`oneOf(…)`, `"'a' | 'b'"`, `type.enumerated(…)`, `'1 | 2 | 3'`), with
 * `null` peeled. A lone literal is not a choice set (as in input-zod), nor is
 * `false | true` (the boolean), nor any union with a non-literal branch.
 *
 * Option order: an ordered union (`oneOf`) keeps the written order. A plain union
 * has lost it (ArkType normalizes unions), so all-numeric options are sorted
 * numerically (ArkType's own order reads 100, 10, 1, 9) and strings keep
 * ArkType's order: no string sort is right for every scale.
 */
export function readChoices(node: ArkNode): SelectOption[] | undefined {
  const branches = unwrap(node)
  if (branches.length < 2 || !isUnitBranches(branches)) return undefined
  const values: Array<string | number> = []
  for (const b of branches) {
    if (typeof b.unit !== 'string' && typeof b.unit !== 'number') {
      return undefined
    }
    values.push(b.unit)
  }
  if (!isOrdered(node) && values.every((v) => typeof v === 'number')) {
    ;(values as number[]).sort((a, b) => a - b)
  }
  return values.map(toOption)
}

/** Author-written meta only. A bare built-in keyword node (`string.uuid`) carries
 * ArkType's own `description` ("a UUID") tagged with `keyword`; once the author
 * calls `.describe(…)` / `.configure(…)` the `keyword` tag is gone. */
function authoredMeta(node: ArkNode | undefined): ArkMeta {
  if (!node || node.meta.keyword !== undefined) return {}
  return node.meta
}

/** `title` / `description` from `.configure({ … })` / `.describe(…)`, checked on
 * the declared node first (where a `string | null` keeps its meta), then on the
 * null-peeled inner node. */
export function readMeta(
  outer: ArkNode,
  branches: readonly ArkNode[]
): { title?: string; description?: string } {
  const o = authoredMeta(outer)
  const n = authoredMeta(single(branches))
  return {
    title: o.title ?? n.title,
    description: o.description ?? n.description,
  }
}
