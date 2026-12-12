// The ArkType front-end (ADR 033/034 pattern, issue #183). Like input-zod, it is a
// pure STRUCTURAL transcriber: it introspects an ArkType node tree (via
// ./arktypeInternals), produces neutral facts / parts / children, and calls Core's
// neutral builders. It NEVER decides a widget or collapses a subtree — all
// lowering lives in present() (ADR 030 §3). Core imports nothing from here.

import {
  createFieldNode,
  createGroupNode,
  createArrayNode,
  createArrayItemNode,
} from '@formframe/core'
import type {
  AnyNode,
  ArrayItemNode,
  ArrayNode,
  ArrayParts,
  ContainerFacts,
  FieldNode,
  GroupNode,
  GroupParts,
  ItemDescriptor,
  LeafFacts,
  SelectOption,
  ValidationRules,
} from '@formframe/core'
import type { Type } from 'arktype'
import {
  acceptsUndefined,
  asNode,
  asType,
  readArray,
  readChoices,
  readMeta,
  readProps,
  readScalar,
  shapeOf,
  single,
  unwrap,
  type ArkNode,
} from './arktypeInternals'

// The ArkType front-end pins the generic `origin` type (ADR 033 §4) to `Type`:
// every nested node is itself a `Type`, so `facts.origin.schema` is the author's
// declared (still-nullable) property type, not a synthesized JSON Schema.

function origin(node: ArkNode): { source: string; schema: Type } {
  return { source: 'arktype', schema: asType(node) }
}

/** Compile one declared node into the neutral node its structure calls for — the
 * same dispatch a group applies to each property and an array to its element.
 * `required` comes from the caller (the owning prop's kind) and is dropped when
 * the value itself admits `undefined` (`T | undefined`). */
function compileNode(
  path: string,
  outer: ArkNode,
  keyRequired: boolean
): AnyNode<Type> {
  const required = keyRequired && !acceptsUndefined(outer)
  const branches = unwrap(outer)
  const shape = shapeOf(branches)
  const inner = single(branches)
  if (shape === 'array' && inner) {
    return compileArray(path, outer, inner, required)
  }
  if (shape === 'object' && inner) {
    return compileGroup(path, outer, inner, required)
  }
  return compileField(path, outer, branches, required)
}

function compileField(
  path: string,
  outer: ArkNode,
  branches: readonly ArkNode[],
  required: boolean
): FieldNode<Type> {
  const scalar = readScalar(branches)
  const meta = readMeta(outer, branches)
  const choices = readChoices(outer)

  const constraints: ValidationRules = { required }
  if (scalar.minLength !== undefined) constraints.minLength = scalar.minLength
  if (scalar.maxLength !== undefined) constraints.maxLength = scalar.maxLength
  if (scalar.pattern !== undefined) constraints.pattern = scalar.pattern
  if (scalar.minimum !== undefined) constraints.minimum = scalar.minimum
  if (scalar.maximum !== undefined) constraints.maximum = scalar.maximum

  const facts: LeafFacts<Type> = {
    path,
    label: meta.title || path || 'root',
    required,
    primitive: scalar.primitive,
    valueShape: 'scalar',
    constraints,
    attrs: { id: path, name: path },
    origin: origin(outer),
  }
  if (meta.description) facts.description = meta.description
  if (scalar.format) facts.format = scalar.format
  if (choices) facts.choices = choices
  return createFieldNode({ facts })
}

function compileGroup(
  path: string,
  outer: ArkNode,
  inner: ArkNode,
  required: boolean
): GroupNode<Type> {
  const children: AnyNode<Type>[] = []
  for (const prop of readProps(inner)) {
    const childPath = path ? `${path}.${prop.key}` : prop.key
    children.push(compileNode(childPath, prop.value, prop.required))
  }

  const meta = readMeta(outer, [inner])
  const parts: GroupParts = {
    container: { key: path },
    ...(meta.title && { label: { text: meta.title } }),
    ...(meta.description && { description: { text: meta.description } }),
  }

  // An object subtree submits an object value; no `choices`/`item`, so the default
  // rule never collapses it — a resolver may (ADR 030 §2/§5).
  const facts: ContainerFacts<Type> = {
    path,
    label: meta.title || path || 'root',
    required,
    valueShape: 'object',
    constraints: { required },
    attrs: { id: path, name: path },
    origin: origin(outer),
  }
  if (meta.description) facts.description = meta.description

  return createGroupNode({ facts, children, parts })
}

function buildItemDescriptor(element: ArkNode): ItemDescriptor {
  const branches = unwrap(element)
  const shape = shapeOf(branches)
  const inner = single(branches)
  if (shape === 'object' && inner) {
    return {
      valueShape: 'object',
      keys: readProps(inner).map((p) => p.key),
    }
  }
  if (shape === 'array') return { valueShape: 'array' }
  return { valueShape: 'scalar' }
}

function compileArray(
  path: string,
  outer: ArkNode,
  inner: ArkNode,
  required: boolean
): ArrayNode<Type> {
  const { element, minItems, maxItems } = readArray(inner)
  if (!element) {
    throw new Error(`ArkType array at ${path} has no element type`)
  }

  // The front-end's item compiler: builds one raw (un-presented) item on demand.
  // Core wraps it in present() for getItem and folds the whole tree once for the
  // seed items, so nested scalar-choice arrays collapse consistently (ADR 030 §3).
  const itemFactory = (index: number): ArrayItemNode<Type> =>
    createArrayItemNode({
      child: compileNode(`${path}.${index}`, element, required),
    })

  const seedCount = minItems ?? 0
  const seed: ArrayItemNode<Type>[] = []
  for (let i = 0; i < seedCount; i++) seed.push(itemFactory(i))

  const meta = readMeta(outer, [inner])
  const parts: ArrayParts = {
    container: { key: path },
    itemsContainer: { key: `${path}-items` },
    addButton: {
      attrs: { type: 'button' },
      label: meta.title ? `Add ${meta.title}` : 'Add Item',
    },
    ...(meta.title && { label: { text: meta.title } }),
    ...(meta.description && { description: { text: meta.description } }),
  }

  const constraints: ValidationRules = { required }
  if (minItems !== undefined) constraints.minItems = minItems
  if (maxItems !== undefined) constraints.maxItems = maxItems

  // A finite scalar-choice element set self-identifies as `choices` (present()
  // collapses it to one multiselect/checkboxes); an open-ended element source
  // carries an `item` descriptor and stays add/remove. Choices XOR item (ADR 030 §3).
  const choices: SelectOption[] | undefined = readChoices(element)
  const facts: ContainerFacts<Type> = {
    path,
    label: meta.title || path || 'root',
    required,
    valueShape: 'array',
    constraints,
    attrs: { id: path, name: path },
    origin: origin(outer),
    ...(choices ? { choices } : { item: buildItemDescriptor(element) }),
  }
  if (meta.description) facts.description = meta.description

  return createArrayNode({ facts, parts, seed, itemFactory })
}

/** Compile a root ArkType object type into the neutral tree (a GroupNode). `S` is
 * pinned to `Type` — the ArkType front-end's origin type. */
export function compileRoot(schema: Type): GroupNode<Type> {
  const outer = asNode(schema)
  const branches = unwrap(outer)
  const inner = single(branches)
  if (shapeOf(branches) !== 'object' || !inner) {
    throw new Error(
      `arktypeToTree expects an ArkType object type at the root, got "${outer.expression}"`
    )
  }
  return compileGroup('', outer, inner, false)
}
