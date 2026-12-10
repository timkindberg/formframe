import { describe, it, expect } from 'vitest'
import { type } from 'arktype'
import { arktypeToTree } from './arktypeToTree'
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

    it('throws for a non-object root', () => {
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

  describe('degraded shapes compile to a plain string input', () => {
    it.each([
      ['a non-literal union', type('string | number')],
      ['a record', type('Record<string, string>')],
      ['unknown', type('unknown')],
      ['bigint', type('bigint')],
      ['a morph', type('string.numeric.parse')],
    ])('%s', (_label, x) => {
      const form = arktypeToTree(type({ x }))
      const field = form.getField('x')
      expect(field?.facts.primitive).toBe('string')
      expect(field?.facts.choices).toBeUndefined()
      expect(inputCtl(field).attrs.type).toBe('text')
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
