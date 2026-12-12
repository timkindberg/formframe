import { describe, it, expect } from 'vitest'
import { scope, type } from 'arktype'
import { arktypeToTree } from './arktypeToTree'
import type { Type } from 'arktype'
import { oneOf } from './oneOf'
import { assertArrayNode, assertGroupNode } from './nodeTestUtils'
import { inputCtl, choicegroupCtl } from './controlTestUtils'

describe('arktypeToTree', () => {
  describe('root', () => {
    it('compiles an object type into a root group', () => {
      const form = arktypeToTree(type({ name: 'string', age: 'number' }))
      expect(form.nodeType).toBe('group')
      expect(form.path).toBe('')
      expect(form.getAllFields()).toHaveLength(2)
    })

    it('rejects a non-object root: a type error, and a throw for an array root', () => {
      // @ts-expect-error: the root must be an object type
      expect(() => arktypeToTree(type('string'))).toThrow(
        'arktypeToTree expects an ArkType object type at the root'
      )
      expect(() => arktypeToTree(type('string[]'))).toThrow(
        'arktypeToTree expects an ArkType object type at the root'
      )
    })

    it('accepts a described root object', () => {
      const form = arktypeToTree(type({ name: 'string' }).describe('A person'))
      expect(form.children).toHaveLength(1)
    })

    it('keeps declared key order (ArkType’s .json / .props views sort keys)', () => {
      const form = arktypeToTree(
        type({ zeta: 'string', 'alpha?': 'string', mid: 'number' })
      )
      expect(form.children.map((c) => c.path)).toEqual(['zeta', 'alpha', 'mid'])
    })

    it('accepts a type exported from a scope', () => {
      const $ = scope({
        Size: () => oneOf('S', 'M', 'L'),
        Shirt: { size: 'Size', 'note?': 'string' },
      }).export()
      const form = arktypeToTree($.Shirt)
      expect(form.getField('size')?.facts.choices?.map((c) => c.value)).toEqual(
        ['S', 'M', 'L']
      )
    })

    it('throws on an ArkType node kind it doesn’t know (internals drift)', () => {
      const drifted = { kind: 'mystery', expression: 'x', meta: {} }
      expect(() => arktypeToTree(drifted as unknown as Type<object>)).toThrow(
        'unrecognized ArkType node kind "mystery"'
      )
    })

    it('skips symbol keys', () => {
      const form = arktypeToTree(type({ [Symbol('s')]: 'string', a: 'string' }))
      expect(form.children.map((c) => c.path)).toEqual(['a'])
    })
  })

  describe('metadata', () => {
    it('reads the label from .configure({ title })', () => {
      const form = arktypeToTree(
        type({ name: type('string').configure({ title: 'Full Name' }) })
      )
      expect(form.getField('name')?.parts.label.text).toBe('Full Name')
    })

    it('reads the description from .describe()', () => {
      const form = arktypeToTree(
        type({ email: type('string.email').describe('Your email') })
      )
      expect(form.getField('email')?.parts.description?.text).toBe('Your email')
    })

    it('falls back to the path when no title is given', () => {
      const form = arktypeToTree(type({ name: 'string' }))
      expect(form.getField('name')?.facts.label).toBe('name')
    })

    it('does not surface a built-in keyword’s own description', () => {
      const form = arktypeToTree(type({ id: 'string.uuid' }))
      expect(form.getField('id')?.facts.description).toBeUndefined()
    })

    it('reads meta from a nullable union', () => {
      const form = arktypeToTree(
        type({ nick: type('string | null').describe('Optional nickname') })
      )
      expect(form.getField('nick')?.facts.description).toBe('Optional nickname')
    })
  })

  describe('requiredness', () => {
    it('a plain key is required; `key?` and a defaulted key are not', () => {
      const form = arktypeToTree(
        type({ a: 'string', 'b?': 'string', c: ['string', '=', 'x'] })
      )
      expect(form.getField('a')?.facts.constraints.required).toBe(true)
      expect(form.getField('b')?.facts.constraints.required).toBe(false)
      expect(form.getField('c')?.facts.constraints.required).toBe(false)
    })

    it('`T | null` keeps the key required and compiles as T', () => {
      const form = arktypeToTree(type({ a: '3 <= string <= 9 | null' }))
      const field = form.getField('a')
      expect(field?.facts.constraints.required).toBe(true)
      expect(field?.facts.primitive).toBe('string')
      expect(field?.facts.constraints.minLength).toBe(3)
    })

    it('`boolean | null` is still a boolean', () => {
      const form = arktypeToTree(type({ a: 'boolean | null' }))
      expect(form.getField('a')?.facts.primitive).toBe('boolean')
    })

    it('`T | undefined` compiles as T and is not required', () => {
      const form = arktypeToTree(
        type({
          n: 'number | undefined',
          c: "'x' | 'y' | undefined",
          b: 'boolean | undefined',
          both: 'number | null | undefined',
        })
      )
      expect(form.getField('n')?.facts.primitive).toBe('number')
      expect(form.getField('n')?.facts.constraints.required).toBe(false)
      expect(form.getField('c')?.facts.choices?.map((o) => o.value)).toEqual([
        'x',
        'y',
      ])
      expect(inputCtl(form.getField('b')).attrs.type).toBe('checkbox')
      expect(form.getField('both')?.facts.primitive).toBe('number')
      expect(form.getField('both')?.facts.constraints.required).toBe(false)
    })
  })

  describe('primitives, formats and constraints', () => {
    it('Date → date input', () => {
      const form = arktypeToTree(type({ when: 'Date' }))
      const field = form.getField('when')
      expect(field?.facts.format).toBe('date')
      expect(inputCtl(field).attrs.type).toBe('date')
    })

    it('string.url → url input', () => {
      const form = arktypeToTree(type({ site: 'string.url' }))
      expect(inputCtl(form.getField('site')).attrs.type).toBe('url')
    })

    it('string.date.iso → datetime-local input', () => {
      const form = arktypeToTree(type({ at: 'string.date.iso' }))
      expect(form.getField('at')?.facts.format).toBe('date-time')
      expect(inputCtl(form.getField('at')).attrs.type).toBe('datetime-local')
    })

    it('an unmapped format passes through on facts.format', () => {
      const form = arktypeToTree(type({ id: 'string.uuid' }))
      const field = form.getField('id')
      expect(field?.facts.format).toBe('uuid')
      expect(inputCtl(field).attrs.type).toBe('text')
    })

    it('a regex literal → pattern attr', () => {
      const form = arktypeToTree(type({ code: /^a+$/ }))
      expect(inputCtl(form.getField('code')).attrs.pattern).toBe('^a+$')
    })

    it('a keyword’s own regex is its format, not a pattern', () => {
      const form = arktypeToTree(type({ email: 'string.email' }))
      expect(form.getField('email')?.facts.constraints.pattern).toBeUndefined()
    })

    it('exact length → minLength = maxLength', () => {
      const form = arktypeToTree(type({ pin: 'string == 4' }))
      const ctl = inputCtl(form.getField('pin'))
      expect(ctl.attrs.minLength).toBe(4)
      expect(ctl.attrs.maxLength).toBe(4)
    })

    it('an exclusive bound maps to the inclusive HTML hint (as input-zod does)', () => {
      const form = arktypeToTree(type({ n: 'number > 0' }))
      expect(form.getField('n')?.facts.constraints.minimum).toBe(0)
    })

    it('an exclusive integer bound is exact', () => {
      const form = arktypeToTree(type({ n: '0 < number.integer < 10' }))
      const { minimum, maximum } = form.getField('n')!.facts.constraints
      expect([minimum, maximum]).toEqual([1, 9])
    })

    it('a regex with i/m/s flags stays validation-only (HTML pattern can’t carry flags)', () => {
      const form = arktypeToTree(type({ code: /^abc$/i }))
      expect(form.getField('code')?.facts.constraints.pattern).toBeUndefined()
    })

    it('a .narrow() predicate keeps the base facts', () => {
      const form = arktypeToTree(
        type({ s: type('string <= 5').narrow((s) => s.length > 0) })
      )
      expect(form.getField('s')?.facts.constraints.maxLength).toBe(5)
    })
  })

  describe('choices', () => {
    const values = (path: string, form: ReturnType<typeof arktypeToTree>) =>
      form.getField(path)?.facts.choices?.map((c) => c.value)

    it('oneOf(…) → radio group in the written order', () => {
      const form = arktypeToTree(
        type({ size: oneOf('Small', 'Medium', 'Large', 'X-Large') })
      )
      const field = form.getField('size')
      expect(field?.widget).toBe('radio')
      expect(choicegroupCtl(field).options.map((o) => o.attrs.value)).toEqual([
        'Small',
        'Medium',
        'Large',
        'X-Large',
      ])
    })

    it('oneOf keeps its order when optional, described, or nullable', () => {
      const form = arktypeToTree(
        type({
          'a?': oneOf('c', 'b', 'a'),
          b: oneOf('c', 'b', 'a').describe('Pick one'),
          c: oneOf('c', 'b', 'a', null),
        })
      )
      expect(values('a', form)).toEqual(['c', 'b', 'a'])
      expect(values('b', form)).toEqual(['c', 'b', 'a'])
      expect(form.getField('b')?.facts.description).toBe('Pick one')
      expect(values('c', form)).toEqual(['c', 'b', 'a'])
      expect(form.getField('c')?.facts.constraints.required).toBe(true)
    })

    it('oneOf(…).array() collapses to checkboxes in the written order', () => {
      const form = arktypeToTree(
        type({ days: oneOf('Mon', 'Tue', 'Wed').array() })
      )
      const field = form.getField('days')
      expect(field?.widget).toBe('checkboxes')
      expect(values('days', form)).toEqual(['Mon', 'Tue', 'Wed'])
    })

    it('oneOf numbers keep the written order (no numeric sort)', () => {
      const form = arktypeToTree(type({ n: oneOf(3, 1, 2) }))
      expect(values('n', form)).toEqual([3, 1, 2])
      expect(form.getField('n')?.facts.primitive).toBe('number')
    })

    it('a plain numeric union is sorted numerically (ArkType’s order is 100, 10, 1, 9)', () => {
      const form = arktypeToTree(type({ n: '10 | 9 | 100 | 1' }))
      expect(values('n', form)).toEqual([1, 9, 10, 100])
    })

    it('a plain string union → radio group, in ArkType’s normalized order', () => {
      const form = arktypeToTree(type({ color: "'red' | 'green' | 'blue'" }))
      const field = form.getField('color')
      expect(field?.widget).toBe('radio')
      // ArkType unions are unordered and normalize their branches.
      expect(choicegroupCtl(field).options.map((o) => o.attrs.value)).toEqual([
        'blue',
        'green',
        'red',
      ])
    })

    it('type.enumerated(…) → choices', () => {
      const form = arktypeToTree(type({ s: type.enumerated('s', 'm', 'l') }))
      expect(form.getField('s')?.facts.choices).toHaveLength(3)
    })

    it('a nullable literal union keeps its choices', () => {
      const form = arktypeToTree(type({ s: "'a' | 'b' | null" }))
      expect(form.getField('s')?.facts.choices?.map((c) => c.value)).toEqual([
        'a',
        'b',
      ])
    })

    it('a lone literal is a plain input, not a choice set', () => {
      const form = arktypeToTree(type({ a: "'x'", b: '42' }))
      expect(form.getField('a')?.facts.choices).toBeUndefined()
      expect(form.getField('b')?.facts.primitive).toBe('number')
    })
  })

  describe('arrays', () => {
    it('array of objects → item descriptor with declared keys', () => {
      const form = arktypeToTree(
        type({ contacts: type({ name: 'string', email: 'string' }).array() })
      )
      const contacts = form.children.find((c) => c.path === 'contacts')
      assertArrayNode(contacts)
      expect(contacts.facts.item).toEqual({
        valueShape: 'object',
        keys: ['name', 'email'],
      })
    })

    it('nested arrays → array item descriptor', () => {
      const form = arktypeToTree(type({ grid: 'string[][]' }))
      const grid = form.children.find((c) => c.path === 'grid')
      assertArrayNode(grid)
      expect(grid.facts.item).toEqual({ valueShape: 'array' })
    })

    it('a minimum length seeds that many items', () => {
      const form = arktypeToTree(type({ tags: '2 <= string[] <= 4' }))
      const tags = form.children.find((c) => c.path === 'tags')
      assertArrayNode(tags)
      expect(tags.children).toHaveLength(2)
      expect(tags.facts.constraints.maxItems).toBe(4)
    })
  })

  describe('nested objects', () => {
    it('compiles nested groups with dotted paths', () => {
      const form = arktypeToTree(type({ user: { address: { zip: 'string' } } }))
      const user = form.children[0]
      assertGroupNode(user)
      expect(form.getField('user.address.zip')?.path).toBe('user.address.zip')
    })

    it('an empty object is a group with no children', () => {
      const form = arktypeToTree(type({ meta: {} }))
      const meta = form.children[0]
      assertGroupNode(meta)
      expect(meta.children).toHaveLength(0)
    })
  })

  describe('morphs compile to what the form collects', () => {
    it('a parse morph reads its output: string.numeric.parse → number input', () => {
      const form = arktypeToTree(type({ n: 'string.numeric.parse' }))
      const field = form.getField('n')
      expect(field?.facts.primitive).toBe('number')
      expect(inputCtl(field).attrs.type).toBe('number')
      // the browser submits a string, which the morph itself parses
      expect(field?.facts.origin.schema.allows('42')).toBe(true)
    })

    it('.to(…) constraints reach the input, without ArkType’s safe-integer range', () => {
      const form = arktypeToTree(
        type({ age: type('string.integer.parse').to('number >= 18') })
      )
      const { constraints } = form.getField('age')!.facts
      expect(constraints.minimum).toBe(18)
      expect(constraints.maximum).toBeUndefined()
    })

    it('string.integer.parse → integer with no bounds', () => {
      const form = arktypeToTree(type({ n: 'string.integer.parse' }))
      const field = form.getField('n')!
      expect(field.facts.primitive).toBe('integer')
      expect(field.facts.constraints.minimum).toBeUndefined()
    })

    it('string.date.parse → date input', () => {
      const form = arktypeToTree(type({ d: 'string.date.parse' }))
      expect(inputCtl(form.getField('d')).attrs.type).toBe('date')
    })

    it('a string → string morph keeps .to(…) lengths and drops the trim regex', () => {
      const form = arktypeToTree(
        type({ a: type('string.trim').to('string >= 2'), b: 'string.trim' })
      )
      expect(form.getField('a')?.facts.constraints.minLength).toBe(2)
      expect(form.getField('b')?.facts.constraints.pattern).toBeUndefined()
    })

    it('an object or array pipe compiles from its input', () => {
      const form = arktypeToTree(
        type({
          addr: type({ street: 'string', zip: 'string' }).pipe((a) => a),
          tags: type('string[]').pipe((t) => t),
        })
      )
      expect(form.getField('addr.zip')?.path).toBe('addr.zip')
      assertArrayNode(form.children.find((c) => c.path === 'tags'))
    })

    it('a morph prop under an object .narrow() is read from its input side (ArkType keeps no per-prop morph)', () => {
      const form = arktypeToTree(
        type({ n: 'string.integer.parse', b: 'string' }).narrow(() => true)
      )
      // .narrow on an object with a morph prop makes the whole object a morph;
      // its `in` holds each prop's input type only, so `n` is a string.
      expect(form.getField('n')?.facts.primitive).toBe('string')
      expect(form.children.map((c) => c.path)).toEqual(['n', 'b'])
    })

    it('a root pipe compiles from its input', () => {
      const form = arktypeToTree(type({ a: 'string' }).pipe((o) => o))
      expect(form.getField('a')?.facts.primitive).toBe('string')
    })
  })

  describe('degraded shapes compile to a plain string input', () => {
    it.each([
      ['a non-literal union', type('string | number')],
      ['a record', type('Record<string, string>')],
      ['unknown', type('unknown')],
      ['bigint', type('bigint')],
      ['a morph with an opaque output', type('string').pipe((s) => s.length)],
      [
        'a discriminated union of objects',
        type({ kind: "'a'", x: 'string' }).or({ kind: "'b'", y: 'number' }),
      ],
    ])('%s', (_label, x) => {
      const form = arktypeToTree(type({ x }))
      const field = form.getField('x')
      expect(field?.facts.primitive).toBe('string')
      expect(field?.facts.choices).toBeUndefined()
      expect(inputCtl(field).attrs.type).toBe('text')
    })

    it('a recursive scope reference', () => {
      const $ = scope({ User: { name: 'string', 'parent?': 'User' } }).export()
      const form = arktypeToTree($.User)
      expect(form.getField('parent')?.facts.primitive).toBe('string')
      expect(form.getField('name')?.facts.primitive).toBe('string')
    })

    it('a tuple', () => {
      const form = arktypeToTree(type({ pair: ['string', 'number'] }))
      expect(form.getField('pair')?.facts.primitive).toBe('string')
    })
  })

  describe('origin', () => {
    it('origin.schema is the declared ArkType type, not JSON Schema', () => {
      const form = arktypeToTree(type({ age: 'number.integer | null' }))
      const { origin } = form.getField('age')!.facts
      expect(origin.source).toBe('arktype')
      expect(origin.schema.allows(null)).toBe(true)
      expect(origin.schema.allows(1.5)).toBe(false)
    })
  })
})
