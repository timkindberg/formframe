import { describe, it, expect, expectTypeOf } from 'vitest'
import { type, type Type } from 'arktype'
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

  it('spreading a widened array is a type error (add as const)', () => {
    const widened: string[] = ['a', 'b']
    const sizes = ['S', 'M'] as const
    // @ts-expect-error: a spread needs a tuple type
    oneOf(...widened)
    expectTypeOf(oneOf(...sizes)).toEqualTypeOf<Type<'S' | 'M'>>()
  })

  it('needs at least one value: a type error, and a throw for untyped callers', () => {
    // @ts-expect-error: the value list is a non-empty tuple
    expect(() => oneOf()).toThrow('oneOf needs at least one value')
  })
})
