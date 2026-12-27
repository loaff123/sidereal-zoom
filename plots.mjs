import { bounds, velocity, field, project, down } from './engine.mjs'

function setup(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    dpr = Math.min(devicePixelRatio || 1, 2)
  canvas.width = w * dpr
  canvas.height = h * dpr
  const g = canvas.getContext('2d')
  g.scale(dpr, dpr)
  g.fillStyle = '#0a1221'
  g.fillRect(0, 0, w, h)
  g.font = '12px system-ui'
  g.textBaseline = 'middle'
  return { g, w, h }
}
function line(g, x, y, u, v, color, width = 1) {
  g.strokeStyle = color
  g.lineWidth = width
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(u, v)
  g.stroke()
}
function dot(g, x, y, r, color) {
  g.beginPath()
  g.arc(x, y, r, 0, 2 * Math.PI)
  g.fillStyle = color
  g.fill()
}
const stops = [
  [28, 40, 84],
  [33, 78, 133],
  [39, 126, 149],
  [89, 185, 172],
  [237, 197, 106],
  [237, 114, 83],
]
const palette = Array.from({ length: 256 }, (_, i) => {
  const t = (i / 255) * 5,
    j = Math.min(4, Math.floor(t))
  return stops[j].map((v, k) => v + (stops[j + 1][k] - v) * (t - j))
})
export function mapPlot(canvas, m, result, fit, probe) {
  const { g, w, h } = setup(canvas)
  const [l, t, r, b] = bounds(m)
  const [x0, y0, x1, y1] = fit ? [l, t, r, b] : [-m.width / 2, -m.height / 2, m.width / 2, m.height / 2]
  const scale = Math.min((w - 26) / (x1 - x0), (h - 26) / (y1 - y0))
  const W = (x1 - x0) * scale,
    H = (y1 - y0) * scale,
    L = (w - W) / 2,
    T = (h - H) / 2
  const X = (x) => L + (x - x0) * scale,
    Y = (y) => T + (y - y0) * scale
  const value = (x, y) => Math.hypot(...velocity(m, x, y)) * m.time
  const high = (fit ? result.field : field({ ...m, crop: [0, 0, 1, 1] })).upper * m.time
  // Only the coloured backdrop is sampled. All numeric limits come from the solver.
  const layer = document.createElement('canvas')
  layer.width = Math.max(2, Math.ceil(W * 0.75))
  layer.height = Math.max(2, Math.ceil(H * 0.75))
  const ctx = layer.getContext('2d'),
    image = ctx.createImageData(layer.width, layer.height)
  for (let j = 0, k = 0; j < layer.height; j++)
    for (let i = 0; i < layer.width; i++) {
      const amount = value(
        x0 + ((i + 0.5) * (x1 - x0)) / layer.width,
        y0 + ((j + 0.5) * (y1 - y0)) / layer.height,
      )
      const z = amount / high
      const col = palette[Math.min(255, Math.floor(255 * z))]
      const ring = Math.abs(z * 10 - Math.round(z * 10)) < 0.025 ? 1.18 : 1
      const factor = amount > m.blur ? 1 : 0.78
      for (const c of col) image.data[k++] = c * ring * factor
      image.data[k++] = 255
    }
  ctx.putImageData(image, 0, 0)
  g.drawImage(layer, L, T, W, H)
  g.save()
  g.beginPath()
  g.rect(L, T, W, H)
  g.clip()
  for (let i = 1; i < 4; i++) {
    line(g, L + (i * W) / 4, T, L + (i * W) / 4, T + H, '#f1fcff32')
    line(g, L, T + (i * H) / 4, L + W, T + (i * H) / 4, '#f1fcff32')
  }
  let seed = 17401
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const gap = Math.max(22, Math.min(41, W / 15))
  for (let j = gap / 2; j < H; j += gap)
    for (let i = gap / 2; i < W; i += gap) {
      const u = i + (rand() - 0.5) * gap * 0.6,
        v = j + (rand() - 0.5) * gap * 0.6
      const [dx, dy] = velocity(m, x0 + u / scale, y0 + v / scale)
      const len = (gap * 0.8 * m.time) / high
      const x = L + u,
        y = T + v,
        tx = x + dx * len,
        ty = y + dy * len
      const gradient = g.createLinearGradient(x, y, tx, ty)
      gradient.addColorStop(0, '#ffffff0a')
      gradient.addColorStop(1, '#ffffffee')
      line(g, x, y, tx, ty, gradient, 1.6)
      dot(g, tx, ty, 1.3, '#fff')
    }
  g.beginPath()
  g.rect(L, T, W, H)
  g.rect(X(l), Y(t), (r - l) * scale, (b - t) * scale)
  g.fillStyle = '#060a16aa'
  g.fill('evenodd')
  g.restore()
  g.strokeStyle = '#c1d8ec'
  g.lineWidth = 1
  g.strokeRect(X(l), Y(t), (r - l) * scale, (b - t) * scale)
  const u = X(result.field.x),
    v = Y(result.field.y)
  for (const [color, size] of [
    ['#090e1b', 5],
    ['#fff1c2', 2],
  ]) {
    g.strokeStyle = color
    g.lineWidth = size
    g.beginPath()
    g.moveTo(u, v - 7)
    g.lineTo(u + 7, v)
    g.lineTo(u, v + 7)
    g.lineTo(u - 7, v)
    g.closePath()
    g.stroke()
  }
  if (probe) {
    const px = X(probe[0]),
      py = Y(probe[1])
    dot(g, px, py, 8, '#0c1228')
    dot(g, px, py, 6, '#fff')
    dot(g, px, py, 4, '#131c30')
  }
  return { high, point: (x, y) => [x0 + (x - L) / scale, y0 + (y - T) / scale] }
}

function text(g, txt, x, y, align = 'left', color = '#bfcde0') {
  g.textAlign = align
  g.fillStyle = color
  g.fillText(txt, x, y)
}
export function curvePlot(canvas, m, r, label) {
  const { g, w, h } = setup(canvas),
    L = 12,
    R = w - 12,
    B = h - 33,
    T = 23
  const X = (f) => (m.min === m.max ? w / 2 : L + ((R - L) * (f - m.min)) / (m.max - m.min))
  const peak = m.blur / r.best.upper
  const low = Math.min(m.blur / field(m, m.min).upper, m.blur / field(m, m.max).upper)
  const extent = Math.max(peak - low, 0.08 * peak)
  const max = peak + 0.1 * extent,
    min = Math.max(0, low - 0.08 * extent)
  const Y = (t) => T + ((B - T) * (max - t)) / (max - min)
  if (r.interval) {
    g.fillStyle = '#15443f'
    g.fillRect(X(r.interval[0]), T, Math.max(1, X(r.interval[1]) - X(r.interval[0])), B - T)
  }
  for (let i = 0; i <= 4; i++) line(g, L, T + ((B - T) * i) / 4, R, T + ((B - T) * i) / 4, '#32435e')
  const samples = Array.from({ length: 161 }, (_, i) => m.min + (m.max - m.min) * (i / 160))
  samples.push(r.best.focal, m.focal)
  g.strokeStyle = '#96eece'
  g.lineWidth = 2.5
  g.beginPath()
  for (const f of samples.sort((a, b) => a - b)) {
    const time = m.blur / field(m, Math.min(m.max, f)).upper
    g.lineTo(X(f), Y(time))
  }
  g.stroke()
  const target = Math.min(B, Math.max(T, Y(m.time)))
  g.setLineDash([4, 4])
  line(g, L, target, R, target, '#ffbe83', 1.5)
  g.setLineDash([])
  text(
    g,
    (m.time > max ? '↑ ' : m.time < min ? '↓ ' : '') + label + ' ' + m.time + ' s',
    R,
    11,
    'right',
    '#ffbe83',
  )
  line(g, X(m.focal), T, X(m.focal), B, '#f3f4ff95')
  dot(g, X(m.focal), Y(r.limit), 6, '#101832')
  dot(g, X(m.focal), Y(r.limit), 4, 'white')
  text(g, down(peak) + ' s', L, 11)
  text(g, m.min + ' mm', L, h - 15)
  if (m.max > m.min && w > 235)
    text(g, Number(((m.min + m.max) / 2).toPrecision(5)) + ' mm', w / 2, h - 15, 'center', '#fff')
  if (m.max > m.min) text(g, m.max + ' mm', R, h - 15, 'right')
  return (x) => m.min + Math.max(0, Math.min(1, (x - L) / (R - L))) * (m.max - m.min)
}

export function trajectory(m, v) {
  if (!v.witness) return []
  const { x, y } = v.witness
  return Array.from({ length: 65 }, (_, i) => {
    const t = ((i - 32) * m.time) / 64
    return [t, ...project(m, x, y, t)]
  })
}
export function tracePlot(canvas, path, from, to) {
  const { g, w, h } = setup(canvas)
  if (!path.length) return
  const [, x, y] = path[32]
  const length = Math.hypot(path.at(-1)[1] - path[0][1], path.at(-1)[2] - path[0][2])
  const scale = Math.min(
    ...path.map(([, u, v]) =>
      Math.min((w / 2 - 43) / (Math.abs(u - x) + 1e-12), (h / 2 - 20) / (Math.abs(v - y) + 1e-12)),
    ),
  )
  const step = Math.pow(10, Math.floor(Math.log10(Math.max(1e-12, length) / 2))) * scale
  if (step >= 4)
    for (let i = -Math.ceil(w / (2 * step)); i <= Math.ceil(w / (2 * step)); i++) {
      line(g, w / 2 + i * step, 0, w / 2 + i * step, h, '#1b2a40')
      line(g, 0, h / 2 + i * step, w, h / 2 + i * step, '#1b2a40')
    }
  let prev
  for (const [i, [, u, v]] of path.entries()) {
    const p = w / 2 + (u - x) * scale,
      q = h / 2 + (v - y) * scale
    if (prev) line(g, ...prev, p, q, '#91ead5', 2)
    if (i % 8 === 0) dot(g, p, q, 2.5, '#dbfff7')
    if (!i || i === 64) {
      dot(g, p, q, 4, i ? '#ffc293' : '#91ead5')
      text(g, i ? to : from, p, q + (q < h / 2 ? -12 : 12), 'center')
    }
    prev = [p, q]
  }
}
