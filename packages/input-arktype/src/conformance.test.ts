// input-arktype's half of the shared input-conformance oracle (ADR 039).
//
// The oracle (@formframe/input-conformance) defines schema-language-NEUTRAL
// expected trees; here we express each scenario in ArkType and assert
// arktypeToTree produces the oracle's tree. The exhaustive `Record<ScenarioId,
// Type<object>>` makes TypeScript fail the build if a scenario is left uncovered.
//
// Requiredness is where the idioms differ: an ArkType key is required unless
// spelled `'key?'`, so scenarios the oracle marks `required: false` use `?` keys —
// the equivalent MEANING, not the equivalent syntax.
//
// Choice order is the other: ArkType unions are unordered ("'red' | 'green' | 'blue'"
// normalizes to blue, green, red), so a choice set whose order matters is written
// with `oneOf`, ArkType's ordered union. Every oracle choice set is ordered.

import { type, type Type } from 'arktype'
import {
  runInputConformance,
  type ScenarioId,
} from '@formframe/input-conformance'
import { arktypeToTree } from './arktypeToTree'
import { oneOf } from './oneOf'

const schemas: Record<ScenarioId, Type<object>> = {
  'scalar-string': type({ 'name?': 'string' }),
  'string-constraints': type({ 'handle?': '3 <= string <= 20' }),
  'email-format': type({ 'email?': 'string.email' }),
  'number-bounds': type({ 'age?': '0 <= number <= 120' }),
  integer: type({ 'count?': 'number.integer' }),
  boolean: type({ 'agree?': 'boolean' }),
  'required-vs-optional': type({ first: 'string', 'middle?': 'string' }),
  'small-enum-radio': type({ 'color?': oneOf('red', 'green', 'blue') }),
  'small-numeric-choice-radio': type({ 'rating?': oneOf(1, 2, 3, 4, 5) }),
  'large-enum-select': type({
    'size?': oneOf('a', 'b', 'c', 'd', 'e', 'f'),
  }),
  'array-of-scalars': type({ 'tags?': 'string[]' }),
  'array-length-bounds': type({ 'tags?': '2 <= string[] <= 4' }),
  'small-enum-array-checkboxes': type({
    'roles?': oneOf('admin', 'user').array(),
  }),
  'large-enum-array-multiselect': type({
    'picks?': oneOf('a', 'b', 'c', 'd', 'e', 'f').array(),
  }),
  'array-of-objects': type({
    'contacts?': type({ name: 'string', email: 'string' }).array(),
  }),
  'nested-object': type({
    'user?': { 'age?': 'number', 'address?': { 'zip?': 'string' } },
  }),
}

runInputConformance('input-arktype', (id) => arktypeToTree(schemas[id]))
