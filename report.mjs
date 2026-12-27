import { validate, solve, field, view, shutter } from './engine.mjs'

// A replay check uses the same solver and a relative numeric tolerance.
// It is deliberately strict about reported coordinates and work counts.
export function report(model) {
  const result = solve(model)
  return {
    format: 'sidereal-zoom/1',
    model: structuredClone(model),
    result,
    viewDegrees: view(model),
    suggestedSeconds: shutter(result.limit),
  }
}
const assert = (ok) => {
  if (!ok) throw Error('report')
}
function compare(a, b) {
  if (typeof a === 'number') {
    assert(typeof b === 'number' && Number.isFinite(b) && Math.abs(a - b) <= 1e-10 * (1 + Math.abs(a)))
  } else if (!a || typeof a !== 'object') assert(a === b)
  else {
    assert(
      b &&
        typeof b === 'object' &&
        Array.isArray(a) === Array.isArray(b) &&
        Object.keys(a).length === Object.keys(b).length,
    )
    for (const k of Object.keys(a)) {
      assert(Object.hasOwn(b, k))
      compare(a[k], b[k])
    }
  }
}
export function verify(data) {
  assert(data?.format === 'sidereal-zoom/1')
  compare(report(validate(data.model)), data)
  const { interval } = data.result
  if (interval)
    for (const end of interval)
      assert(field(data.model, end).upper * data.model.time <= data.model.blur + 1e-10)
  return { verified: true }
}
// Strict file shape and duplicate-key checks before accepting JSON.
export function decode(text) {
  if (typeof text !== 'string' || text.length > 65536) throw Error('size')
  const stack = []
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') {
      const start = i
      while (++i < text.length && text[i] !== '"') if (text[i] === '\\') i++
      if (i >= text.length) throw Error('json')
      let j = i + 1
      while (/\s/.test(text[j])) j++
      if (text[j] === ':') {
        const key = JSON.parse(text.slice(start, i + 1)),
          set = stack.at(-1)
        if (!set || set.has(key)) throw Error('json')
        set.add(key)
      }
    } else if (text[i] === '{' || text[i] === '[') {
      if (stack.length > 8) throw Error('json')
      stack.push(text[i] === '{' ? new Set() : null)
    } else if (text[i] === '}' || text[i] === ']') stack.pop()
  }
  return JSON.parse(text)
}
export function importModel(text) {
  const data = decode(text)
  if (data && Object.hasOwn(data, 'format')) {
    verify(data)
    return data.model
  }
  return validate(data)
}
