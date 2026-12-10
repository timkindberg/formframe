import { describe, it, expect, expectTypeOf } from 'vitest'
import { type } from 'arktype'
import { oneOf } from './oneOf'

describe('oneOf', () => {
  const Color = oneOf('red', 'green', 'blue')

  it('validates like the equivalent literal union', () => {
    expect(Color.allows('green')).toBe(true)
    expect(Color.allows('pink')).toBe(false)
    expect(Color.allows(null)).toBe(false)
    expect(oneOf('a', null).allows(null)).toBe(true)
  })

  it('infers the literal union', () => {
    expectTypeOf(Color.infer).toEqualTypeOf<'red' | 'green' | 'blue'>()
    const Person = type({ color: Color, 'n?': oneOf(1, 2, null) })
    expectTypeOf(Person.infer).toEqualTypeOf<{
      color: 'red' | 'green' | 'blue'
      n?: 1 | 2 | null
    }>()
  })

  it('ArkType’s own error message and JSON Schema follow the written order', () => {
    const Person = type({ color: Color })
    expect(Person({ color: 'pink' }).toString()).toBe(
      'color must be "red", "green" or "blue"'
    )
    expect(Person.toJsonSchema()).toMatchObject({
      properties: { color: { enum: ['red', 'green', 'blue'] } },
    })
  })

  it('throws with no values', () => {
    expect(() => oneOf()).toThrow('oneOf needs at least one value')
  })
})
