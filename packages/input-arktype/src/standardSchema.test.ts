// Real-library proof for the validation half (ADR 026/050). Core's
// standardSchema.test.ts only uses hand-written `~standard` stubs; this runs an
// actual ArkType type through `fromStandardSchema` so "ArkType plugs in natively"
// is a tested claim, not a doc comment.

import { describe, it, expect } from 'vitest'
import { type } from 'arktype'
import { fromStandardSchema, groupErrorsByPath } from '@formframe/core'

const Person = type({
  name: 'string >= 1',
  'age?': 'number.integer >= 0',
  address: { zip: '/^\\d{5}$/' },
})

describe('ArkType through fromStandardSchema', () => {
  const validate = fromStandardSchema(Person)

  it('valid data passes', () => {
    const result = validate({ name: 'Ada', age: 36, address: { zip: '12345' } })
    expect(result.valid).toBe(true)
  })

  it('reports errors at dotted paths the form tree uses', () => {
    const result = validate({ name: '', age: 1.5, address: { zip: 'abc' } })
    expect(result.valid).toBe(false)
    const byPath = groupErrorsByPath(result.errors)
    expect([...byPath.keys()].sort()).toEqual(['address.zip', 'age', 'name'])
  })
})
