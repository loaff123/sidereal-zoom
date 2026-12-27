// Sensor coordinates are native pixels about the optical centre.
// X right, Y down, Z forward. Angles in the input are degrees.
export const OMEGA = 7.292115e-5
const DEG = Math.PI / 180
const fields = [
  'width',
  'height',
  'pitch',
  'focal',
  'min',
  'max',
  'dec',
  'angle',
  'time',
  'blur',
  'crop',
]
function require(ok, why) {
  if (!ok) throw Error(why)
}
function within(v, a, b) {
  return Number.isFinite(v) && v >= a && v <= b
}
export function validate(m) {
  require(m &&
    typeof m === 'object' &&
    !Array.isArray(m) &&
    Object.keys(m).length === fields.length &&
    fields.every((k) => Object.hasOwn(m, k)), 'model')
  for (const v of [m.width, m.height]) require(Number.isInteger(v) && within(v, 100, 30000), 'size')
  require(within(m.pitch, 1, 20) && Math.hypot(m.width, m.height) * m.pitch <= 100000, 'pitch')
  require(within(m.min, 5, 1200) && within(m.max, m.min, 1200) && within(m.focal, m.min, m.max), 'focal')
  require(within(m.dec, -90, 90) && within(m.angle, -180, 180), 'pointing')
  require(within(m.time, 0.001, 300) && within(m.blur, 0.01, 100), 'target')
  const c = m.crop
  require(Array.isArray(c) &&
    c.length === 4 &&
    Array.from(c).every((x) => within(x, 0, 1)) &&
    c[2] - c[0] >= 0.01 - 1e-15 &&
    c[3] - c[1] >= 0.01 - 1e-15, 'crop')
  return m
}
export function bounds(m) {
  const [l, t, r, b] = m.crop
  return [(l - 0.5) * m.width, (t - 0.5) * m.height, (r - 0.5) * m.width, (b - 0.5) * m.height]
}
function axis(m) {
  const d = m.dec * DEG,
    p = m.angle * DEG,
    r = Math.abs(m.dec) === 90 ? 0 : Math.cos(d)
  return [r * Math.sin(p), -r * Math.cos(p), Math.sin(d)]
}
// The apparent rotation is about the negative of the north pole.
// Flow is -OMEGA * (f*h + c*R(p) + (h.p)*p/f).
function flow(a, b, c, f, x, y) {
  const t = (b * x - a * y) / f
  return [OMEGA * (c * y - b * f - x * t), OMEGA * (a * f - c * x - y * t)]
}
export function velocity(m, x, y, f = m.focal) {
  return flow(...axis(m), (f * 1000) / m.pitch, x, y)
}
export function project(m, x, y, seconds, f = m.focal) {
  const [a, b, c] = axis(m),
    z = (f * 1000) / m.pitch,
    t = -seconds * OMEGA
  const s = Math.sin(t),
    q = Math.cos(t),
    k = 2 * Math.sin(t / 2) ** 2 * (a * x + b * y + c * z)
  const depth = z * q + (a * y - b * x) * s + c * k
  require(depth > 0, 'projection')
  return [
    ((x * q + (b * z - c * y) * s + a * k) * z) / depth,
    ((y * q + (c * x - a * z) * s + b * k) * z) / depth,
  ]
}
// Along any line perpendicular to h=(b,-a), h.p is constant and
// the velocity is affine. Its norm on that chord peaks at an end.
// On each edge flow is a quadratic Bezier vector. Its three control
// vectors bound the norm by convexity. Subdivide only unresolved arcs.
function maximum(ctx, mm) {
  const { a, b, c, scale, rect } = ctx
  const f = mm * scale,
    [l, t, r, d] = rect
  let peak = -1,
    x = 0,
    y = 0,
    ceiling = 0,
    nodes = 0
  const at = (u, v) => {
    const vec = flow(a, b, c, f, u, v)
    const value = Math.hypot(...vec)
    if (value > peak) {
      peak = value
      x = u
      y = v
    }
    return vec
  }
  const avg = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
  function visit(x0, y0, x1, y1, p, q, s, depth) {
    require(++nodes <= 16384 && depth <= 48, 'precision')
    // Endpoints are already accounted for in peak.
    const cap = Math.hypot(...q)
    if (cap <= peak * (1 + 2e-13) + 1e-14) {
      ceiling = Math.max(ceiling, cap)
      return
    }
    const u = (x0 + x1) / 2,
      v = (y0 + y1) / 2
    const mid = at(u, v)
    visit(x0, y0, u, v, p, avg(p, q), mid, depth + 1)
    visit(u, v, x1, y1, mid, avg(q, s), s, depth + 1)
  }
  const corners = [
    [l, t],
    [r, t],
    [r, d],
    [l, d],
  ]
  const vectors = corners.map((p) => at(...p))
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4,
      [x0, y0] = corners[i],
      [x1, y1] = corners[j]
    const p = vectors[i],
      s = vectors[j],
      mid = at((x0 + x1) / 2, (y0 + y1) / 2)
    const control = mid.map((v, k) => 2 * v - (p[k] + s[k]) / 2)
    visit(x0, y0, x1, y1, p, control, s, 0)
  }
  // Floating-point cushion scaled to the uncombined vector terms.
  // This is a numerical enclosure, not directed-rounding arithmetic.
  const size = Math.hypot(Math.max(-l, r), Math.max(-t, d))
  const pad = 1e-13 * OMEGA * (a === 0 && b === 0 ? size : f + size + (size * size) / f) + 1e-14
  require(Math.max(0, ceiling - peak) + 2 * pad <= 1e-8 * peak + 1e-10, 'precision')
  return { lower: Math.max(0, peak - pad), upper: Math.max(peak, ceiling) + pad, x, y, nodes }
}
function context(m) {
  validate(m)
  const [a, b, c] = axis(m)
  return { a, b, c, rect: bounds(m), scale: 1000 / m.pitch }
}
export function field(m, f = m.focal) {
  require(within(f, 5, 1200), 'focal')
  return maximum(context(m), f)
}
// At fixed p the squared speed (apart from omega^2) is
// |h|² f² + 2 c f h.Rp + c²|p|² + 2(h.p)² + (h.p)²|p|² / f².
// The active witness therefore supplies a supporting line for the
// envelope. A positive derivative gives a lower bound to the right.
function optimum(ctx, left, right, current) {
  const { a, b, c, scale } = ctx
  let best,
    lower = Infinity
  function sample(focal) {
    const v = maximum(ctx, focal)
    if (!best || v.upper < best.upper) best = { focal, ...v }
    return v
  }
  const first = sample(left)
  if (left === right || a * a + b * b === 0) return { ...best, floor: first.lower }
  sample(current)
  sample(right)
  for (let i = 0; i < 64; i++) {
    const mm = (left + right) / 2
    if (mm === left || mm === right) break
    const v = sample(mm),
      f = mm * scale,
      { x, y } = v
    const slope =
      (a * a + b * b) * f - c * (b * y + a * x) - ((b * x - a * y) ** 2 * (x * x + y * y)) / (f * f * f)
    lower = Math.min(lower, v.lower)
    if (slope > 0) right = mm
    else left = mm
  }
  lower = Math.min(lower, sample(left).lower, sample(right).lower, best.lower)
  require(best.upper - lower < 1e-8 * best.upper + 1e-10, 'precision')
  return { ...best, floor: lower }
}
function witness(m, v) {
  const margin = (v.upper * m.time) / 2 + 1e-6
  const [l, t, r, b] = bounds(m)
  if (2 * margin > Math.min(r - l, b - t)) return null
  // No first exit before half the exposure in either direction:
  // reaching any edge would require travelling more than speed*time.
  const x = Math.min(r - margin, Math.max(l + margin, v.x))
  const y = Math.min(b - margin, Math.max(t + margin, v.y))
  const p = project(m, x, y, -m.time / 2),
    q = project(m, x, y, m.time / 2)
  return { x, y, start: p, end: q, chord: Math.hypot(p[0] - q[0], p[1] - q[1]) }
}
export function solve(m) {
  const ctx = context(m),
    v = maximum(ctx, m.focal)
  const best = optimum(ctx, m.min, m.max, m.focal)
  const pass = (f) => maximum(ctx, f).upper * m.time <= m.blur
  function boundary(end) {
    if (pass(end)) return end
    let good = best.focal,
      bad = end
    for (let i = 0; i < 64; i++) {
      const mid = (good + bad) / 2
      if (mid === good || mid === bad) break
      if (pass(mid)) good = mid
      else bad = mid
    }
    return good
  }
  const interval = best.upper * m.time <= m.blur ? [boundary(m.min), boundary(m.max)] : null
  if (interval && v.upper * m.time <= m.blur) {
    interval[0] = Math.min(interval[0], m.focal)
    interval[1] = Math.max(interval[1], m.focal)
  }
  const center = Math.hypot(...velocity(m, 0, 0))
  return {
    field: v,
    limit: m.blur / v.upper,
    trail: v.upper * m.time,
    centerLimit: center ? m.blur / center : null,
    best,
    interval,
    status: interval ? 'range' : best.floor * m.time > m.blur ? 'empty' : 'unresolved',
    witness: witness(m, v),
  }
}

// Round a usable shutter time down, including values very near a
// displayed decimal. Check after conversion back to binary64.
export function down(n) {
  if (n === 0) return 0
  const step = 10 ** (Math.floor(Math.log10(n)) - 4)
  let k = Math.round(n / step)
  const value = () => Number((k * step).toPrecision(5))
  if (value() > n) k--
  return value()
}
export function inward(interval) {
  if (!interval) return null
  const [a, b] = interval
  let l = Math.round(a * 100),
    r = Math.round(b * 100)
  if (l / 100 < a) l++
  if (r / 100 > b) r--
  return l > r ? null : [l / 100, r / 100]
}

// Angle between the rays through opposite edge midpoints. For an
// offset crop each pair lies in a different plane through the pupil.
export function view(m, mm = m.focal) {
  const [l, t, r, b] = bounds(m),
    f = (mm * 1000) / m.pitch
  const span = (a, b, y) => {
    const z = Math.hypot(f, y)
    return (Math.atan2(b, z) - Math.atan2(a, z)) / DEG
  }
  return [span(l, r, (t + b) / 2), span(t, b, (l + r) / 2)]
}

// Nominal durations only. These are examples, not measured camera times.
export function shutter(limit) {
  const values = [
    0.001,
    1 / 800,
    1 / 640,
    1 / 500,
    1 / 400,
    1 / 320,
    1 / 250,
    1 / 200,
    1 / 160,
    1 / 125,
    1 / 100,
    1 / 80,
    1 / 60,
    1 / 50,
    1 / 40,
    1 / 30,
    1 / 25,
    1 / 20,
    1 / 15,
    1 / 13,
    1 / 10,
    1 / 8,
    1 / 6,
    1 / 5,
    0.25,
    0.3,
    0.4,
    0.5,
    0.6,
    0.8,
    1,
    1.3,
    1.6,
    2,
    2.5,
    3.2,
    4,
    5,
    6,
    8,
    10,
    13,
    15,
    20,
    25,
    30,
  ]
  return values.findLast((v) => v <= limit) ?? null
}
