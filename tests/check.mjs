import assert from 'node:assert/strict'
import { examples, zenith as m } from '../examples.mjs'
import { field, solve, project, velocity, OMEGA, bounds } from '../engine.mjs'
import { report, verify, importModel, decode } from '../report.mjs'

const v = solve(m),
  [a, b] = v.interval
assert(Math.abs(v.limit - 3.83518742) < 1e-7 && v.witness.chord > 2.08 && v.trail < 2.09)
assert(a > 13.98 && a < 14 && b > 22.69 && b < 22.7)
for (const f of [a, b, (a + b) / 2, v.best.focal]) assert(field(m, f).upper * m.time <= m.blur)
for (const f of [a - 0.000001, b + 0.000001]) assert(field(m, f).lower * m.time > m.blur)
assert(solve({ ...m, time: 4.2 }).status === 'empty')
assert(solve({ ...m, time: 0.01 }).interval.join() === '11,35')
assert.deepEqual(solve({ ...m, min: 16, max: 16, focal: 16 }).interval, [16, 16])
const pole = { ...examples[2], focal: 22 }
assert.equal(solve(pole).centerLimit, null)
assert.deepEqual(solve({ ...pole, blur: field(pole).upper * pole.time }).interval, [11, 35])
assert(Math.abs(field(pole).lower - OMEGA * Math.hypot(3360, 2240)) < 1e-11)
const tangent = { ...m, blur: v.best.lower * m.time }
assert.equal(solve(tangent).status, 'unresolved')
const narrow = solve({ ...m, blur: v.best.upper * m.time + 1e-10 })
assert(narrow.interval && narrow.interval[1] - narrow.interval[0] < 0.001)
for (const ex of examples) {
  const s = solve(ex),
    scaled = solve({ ...ex, width: 2 * ex.width, height: 2 * ex.height, pitch: ex.pitch / 2 })
  assert(Math.abs(s.trail * 2 - scaled.trail) < 1e-9)
  const reflected = solve({
    ...ex,
    angle: -ex.angle,
    crop: [1 - ex.crop[2], ex.crop[1], 1 - ex.crop[0], ex.crop[3]],
  })
  assert(Math.abs(reflected.trail - s.trail) < 1e-10)
  const w = s.witness
  assert(w.chord <= s.trail)
  const [x, y] = project(ex, ...w.start, ex.time)
  assert(Math.hypot(x - w.end[0], y - w.end[1]) < 1e-8)
  assert.deepEqual(importModel(JSON.stringify(report(ex))), ex)
}
// Synthetic counterexamples to corner-only tests.
const extreme = {
  ...m,
  width: 7500,
  height: 5000,
  pitch: 10,
  focal: 5,
  min: 5,
  max: 200,
  dec: 8,
  angle: 98,
  time: 1,
  blur: 0.1,
  crop: [0.55, 0.59, 1, 0.635],
}
for (const model of [examples[3], extreme]) {
  const [l, t, r, d] = bounds(model)
  const corner = Math.max(
    ...[
      [l, t],
      [l, d],
      [r, t],
      [r, d],
    ].map((p) => Math.hypot(...velocity(model, ...p))),
  )
  const result = solve(model)
  assert(corner * model.time < model.blur && result.witness.chord > model.blur)
  console.log({ cornerPx: corner * model.time, chordPx: result.witness.chord, upperPx: result.trail })
}
for (const change of [
  { min: 13 },
  { pitch: null },
  { crop: [0, 1, 1, 1] },
  { dec: 91 },
  { angle: NaN },
  { width: 10.2 },
  { width: 30000, pitch: 20 },
  { time: 0 },
  { blur: -1 },
  { foo: 1 },
])
  assert.throws(() => solve({ ...m, ...change }))
for (const edit of [
  (p) => p.model.time++,
  (p) => (p.result.trail = 0),
  (p) => p.result.witness.start.reverse(),
  (p) => (p.result.interval[0] = 11),
  (p) => delete p.format,
  (p) => (p.result.best.focal = 99),
]) {
  const p = report(m)
  edit(p)
  assert.throws(() => verify(p))
}
for (const s of ['{"x":1,"\\u0078":1}', '"open', '['.repeat(5000), ' '.repeat(65537)])
  assert.throws(() => decode(s))
assert.equal(solve({ ...m, time: 300, dec: 0, focal: 1200, max: 1200 }).witness, null)
console.log(
  'Scale, reflection, rotation, pole, prime, tangent, narrow interval, edge misses and six broken reports checked',
)
const { down, inward } = await import('../engine.mjs')
for (let i = 500; i <= 120000; i++) {
  const f = i / 100
  assert.deepEqual(inward([f, f]), [f, f])
  assert(down(f) <= f)
}
for (const m of examples) {
  const v = solve(m)
  assert(down(v.limit) * v.field.upper <= m.blur)
  for (const f of inward(v.interval) ?? []) assert(field(m, f).upper * m.time <= m.blur)
}
const { view, shutter } = await import('../engine.mjs')
const angle = view(m)
assert(
  Math.abs(angle[0] - (360 / Math.PI) * Math.atan((m.width * 0.5 * m.pitch) / (1000 * m.focal))) < 1e-12,
)
assert(view({ ...m, crop: [0.2, 0.4, 0.8, 0.9] })[0] < angle[0])
assert.equal(shutter(0.00099), null)
assert.equal(shutter(3.8351874), 3.2)
assert.equal(shutter(30.1), 30)
const { suggestedSeconds } = report(m)
assert(solve({ ...m, time: suggestedSeconds }).trail < m.blur)
assert(solve({ ...m, focal: 18 }).trail < 2)
assert.equal(
  JSON.stringify(m),
  JSON.stringify(JSON.parse((await import('node:fs')).readFileSync('zenith.json', 'utf8'))),
)
