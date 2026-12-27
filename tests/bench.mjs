import assert from 'node:assert/strict'
import { examples, zenith } from '../examples.mjs'
import { solve, bounds, field, velocity, OMEGA } from '../engine.mjs'
const seed = 57208
let state = seed
function random() {
  return ((state = Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
}
const cases = Array.from({ length: 1200 }, (_, i) => {
  const l = random() * 0.7,
    t = random() * 0.7
  const crop =
    i % 3 ? [l, t, l + 0.05 + (0.95 - l) * random(), t + 0.05 + (0.95 - t) * random()] : [0, 0, 1, 1]
  return {
    ...zenith,
    focal: 5 + 45 * random(),
    min: 5,
    max: 50,
    dec: 180 * random() - 90,
    angle: 360 * random() - 180,
    crop,
  }
})
cases.push(...examples)
const speeds = cases.map((m) => field(m).lower)
function grid(m, n) {
  const [l, t, r, bottom] = bounds(m)
  // Precompute the axis for every grid, as in the enclosure.
  const d = (m.dec * Math.PI) / 180,
    w = (m.angle * Math.PI) / 180
  const a = Math.cos(d) * Math.sin(w),
    b = -Math.cos(d) * Math.cos(w),
    c = Math.sin(d)
  const f = (m.focal * 1000) / m.pitch
  let peak = 0
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const x = l + ((r - l) * i) / n,
        y = t + ((bottom - t) * j) / n,
        u = (b * x - a * y) / f
      const s = OMEGA * Math.hypot(c * y - b * f - x * u, a * f - c * x - y * u)
      peak = Math.max(peak, s)
    }
  return peak
}
const methods = {
  // Center of the chosen rectangle, even if the optical axis is outside.
  center: (m) => {
    const [l, t, r, b] = bounds(m)
    return Math.hypot(...velocity(m, (l + r) / 2, (t + b) / 2))
  },
  corners: (m) => grid(m, 1),
  grid17: (m) => grid(m, 16),
  enclosure: (m) => field(m).upper,
}
const out = {
  seed,
  n: cases.length,
  platform: process.platform,
  arch: process.arch,
  node: process.version,
  methods: {},
}
for (const [key, method] of Object.entries(methods)) {
  const errors = cases.map((m, i) => Math.max(0, 1 - method(m) / speeds[i]))
  out.methods[key] = {
    misses: errors.filter((e) => e > 1e-8).length,
    worstFractionMissed: Math.max(...errors),
    ms: [],
  }
}
let sum = 0
for (let round = 0; round < 5; round++) {
  const order = Object.entries(methods)
  for (let i = 0; i < order.length; i++) {
    const [key, method] = order[(i + round) % order.length],
      start = performance.now()
    for (const m of cases) sum += method(m)
    out.methods[key].ms.push(performance.now() - start)
  }
}
assert(Number.isFinite(sum))
const start = performance.now()
const inverse = cases.slice(0, 500).map((m) => solve(m))
out.inverse = {
  cases: inverse.length,
  ms: performance.now() - start,
  passing: inverse.filter((s) => s.interval).length,
}
// Compare one-millimetre trials near the envelope minimum. The
// target is deliberately hard, not drawn from photographer usage.
let missed = 0,
  trials = 0
for (const m of cases.slice(0, 200)) {
  const blur = solve(m).best.upper * m.time * 1.00001
  if (blur < 0.01 || blur > 100) continue
  const fine = solve({ ...m, blur })
  assert(fine.interval)
  let hit = false
  for (let f = m.min; f <= m.max; f++) if (field(m, f).upper * m.time <= blur) hit = true
  if (!hit) missed++
  trials++
}
out.nearOptimum = { trials, integerGridMisses: missed }
out.peakKiB = process.resourceUsage().maxRSS
const wide = solve(zenith)
out.zenith = {
  centerSeconds: wide.centerLimit,
  limitSeconds: wide.limit,
  passing: wide.interval,
  optimalSeconds: zenith.blur / wide.best.upper,
}
out.pole = { min: field(examples[2], 11).upper, max: field(examples[2], 35).upper }
assert(out.methods.corners.misses > 0 && out.methods.enclosure.misses === 0)
assert(Math.max(...out.methods.enclosure.ms) < 2000 && out.peakKiB < 524288 && out.inverse.ms < 5000)
console.log(JSON.stringify(out, null, 2))
