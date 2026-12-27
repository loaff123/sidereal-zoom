import { examples } from './examples.mjs'
import { bounds, velocity, solve, down, inward, view, shutter } from './engine.mjs'
import { report, importModel } from './report.mjs'
import { mapPlot, curvePlot, trajectory, tracePlot } from './plots.mjs'

const $ = (id) => document.getElementById(id)
const t = (en, cn) => (zh ? cn : en)
const create = (type, t = '') => {
  const n = document.createElement(type)
  n.textContent = t
  return n
}
const fmt = (n) => Number(n.toPrecision(5)).toString()
const clamp = (x, l, h) => Math.min(h, Math.max(l, x))
let zh = false,
  scene = 0,
  fit = false,
  m,
  r,
  probe = null,
  map,
  curve,
  path,
  custom = false
const names = [
  ['Melbourne · Zenith', '墨尔本 · 天顶'],
  ['Equator · Tilted frame', '天赤道 · 倾斜构图'],
  ['North celestial pole', '北天极'],
  ['Edge case · Offset crop', '反例 · 偏心裁切'],
]
const stories = [
  [
    'At the zenith in Melbourne, compare 12 mm and 18 mm at four seconds. A wider lens can stretch motion near the corners.',
    '模拟墨尔本天顶，试试 4 秒曝光下的 12 mm 和 18 mm。更广的视角可能拉长角落星轨。',
  ],
  [
    'A rotated camera facing the celestial equator. Compare the central crop with the full sensor.',
    '模拟倾斜相机对准天赤道。对比中央裁切与完整画面。',
  ],
  [
    'At the pole, the centre stays still. Field rotation sets a limit that zoom cannot change.',
    '对准天极时画面中心静止。视场旋转造成的拖影无法通过变焦消除。',
  ],
  [
    'Synthetic stress case. Checking four corners gives 1.981 px. An interior point on the lower edge breaks the 2 px target.',
    '合成压力案例。仅检查四角得到 1.981 像素，下边缘中间的一点却超过了 2 像素。',
  ],
]
const controls = [
  ['focal', 'Focal length', '实际焦距', 'mm', 5, 1200, 0.1],
  ['time', 'Shutter time', '曝光时间', 's', 0.001, 300, 0.01],
  ['blur', 'Motion target', '运动上限', 'px', 0.01, 100, 0.01],
  ['dec', 'Centre declination', '中心赤纬', '°', -90, 90, 0.1],
  ['angle', 'North from top ↻', '天北方向角 ↻', '°', -180, 180, 0.1],
]
const specs = [
  ['width', 'Width · px', '宽度 · px'],
  ['height', 'Height · px', '高度 · px'],
  ['pitch', 'Pixel pitch · µm', '像素间距 · µm'],
  ['min', 'Shortest · mm', '最短焦距 · mm'],
  ['max', 'Longest · mm', '最长焦距 · mm'],
]
const edges = [
  ['left', 'Left · %', '左边 · %'],
  ['top', 'Top · %', '上边 · %'],
  ['right', 'Right · %', '右边 · %'],
  ['bottom', 'Bottom · %', '下边 · %'],
]
let dirty = false
function pending(value) {
  dirty = value
  for (const id of ['save', 'png', 'csv']) $(id).disabled = value
}
function number(id) {
  const n = create('input')
  n.type = 'number'
  n.id = id
  n.step = 'any'
  n.oninput = () => {
    pending(true)
    $('feedback').textContent = t(
      'Apply to recalculate. The plots still show the previous settings.',
      '应用后重新计算，图表仍显示上一次结果。',
    )
  }
  n.onkeydown = (e) => {
    if (e.key === 'Enter') apply()
  }
  return n
}
function build() {
  document.documentElement.lang = t('en', 'zh-CN')
  for (const n of document.querySelectorAll('[data-t]')) n.textContent = t(...n.dataset.t.split('|'))
  for (const n of document.querySelectorAll('[data-a]'))
    n.setAttribute('aria-label', t(...n.dataset.a.split('|')))
  $('lang').textContent = t('简中', 'English')
  $('scene').replaceChildren(...names.map((n, i) => new Option(t(...n), i)))
  for (const [id, list] of [
    ['specs', specs],
    ['edges', edges],
  ]) {
    $(id).replaceChildren(
      ...list.map(([key, en, cn]) => {
        const l = create('label', t(en, cn))
        l.append(number(key))
        return l
      }),
    )
  }
  $('sliders').replaceChildren(
    ...controls.map(([key, en, cn, unit, lo, hi, step]) => {
      const div = create('div'),
        lab = create('label', t(en, cn)),
        box = create('div'),
        n = number(key),
        slider = create('input')
      div.className = 'control'
      box.className = 'field'
      box.append(n, create('span', unit))
      lab.append(box)
      n.onchange = () => apply()
      n.min = lo
      n.max = hi
      Object.assign(slider, { type: 'range', min: lo, max: hi, step, id: key + 'Slide' })
      slider.setAttribute('aria-label', t(en, cn) + ' · ' + unit)
      slider.oninput = () => {
        n.value = slider.value
        apply()
      }
      div.append(lab, slider)
      return div
    }),
  )
}
function message(key) {
  return (
    {
      size: t('Use whole pixel dimensions from 100 to 30,000.', '像素宽高应为 100 到 30000 的整数。'),
      pitch: t(
        'Pitch must be 1–20 µm. Sensor diagonal must be at most 100 mm.',
        '像素间距为 1 到 20 微米，传感器对角线不得超过 100 毫米。',
      ),
      pointing: t(
        'Declination must be ±90° or less. North angle must be within ±180°.',
        '赤纬须在 ±90° 之间，天北方向角须在 ±180° 之间。',
      ),
      focal: t(
        'Use 5–1200 mm and keep the focal length within the selected zoom range.',
        '请输入 5 至 1200 毫米的焦距，当前焦距应在变焦范围内。',
      ),
      target: t(
        'Use 0.001–300 seconds and 0.01–100 pixels.',
        '曝光时间范围为 0.001 至 300 秒，运动上限为 0.01 至 100 像素。',
      ),
      crop: t(
        'Use 0–100% with at least 1% width and height.',
        '请输入 0 至 100 的百分比，选区宽高至少 1%。',
      ),
      precision: t(
        'Unable to resolve this field within the numerical limit.',
        '计算资源不足以确定此视场的极值。',
      ),
    }[key] ||
    t(
      'Invalid file or mismatched result. Check your model or report.',
      '文件无效或结论不符。请检查模型或报告。',
    )
  )
}
function fill() {
  for (const [k] of [...specs, ...controls]) $(k).value = m[k]
  edges.forEach(([k], i) => ($(k).value = +(100 * m.crop[i]).toPrecision(15)))
  for (const [key, , , , lo, hi, step] of controls) {
    const s = $(key + 'Slide')
    s.min = key === 'focal' ? m.min : lo
    s.max =
      key === 'focal'
        ? m.max
        : key === 'time'
          ? Math.max(15, m.time)
          : key === 'blur'
            ? Math.max(5, m.blur)
            : hi
    s.step = key === 'time' ? 0.001 : step
    s.value = m[key]
    s.disabled = s.min === s.max
  }
}
function apply(crop) {
  pending(true)
  const n = {}
  for (const [key] of [...specs, ...controls]) n[key] = $(key).valueAsNumber
  n.crop = crop ?? edges.map(([k]) => $(k).valueAsNumber / 100)
  try {
    accept(n, true)
  } catch (e) {
    $('feedback').textContent = message(e.message)
    return false
  }
  return true
}
function accept(n, edited) {
  const solution = solve(n)
  m = n
  r = solution
  custom = edited
  probe = null
  pending(false)
  $('error').hidden = true
  $('feedback').textContent = ''
  fill()
  render()
}
function preset(i) {
  scene = i
  fit = i === 3
  accept(structuredClone(examples[i]), false)
}
function paint() {
  map = mapPlot($('map'), m, r, fit, probe)
  const [x, y] = probe || [r.field.x, r.field.y]
  $('scale').textContent = fmt(map.high) + ' px'
  const [dx, dy] = velocity(m, x, y)
  $('readout').textContent =
    (probe ? t('Probe', '探针') : t('Peak', '峰值')) +
    '  (' +
    x.toFixed(1) +
    ', ' +
    y.toFixed(1) +
    ') px   ·   ' +
    fmt(Math.hypot(dx, dy)) +
    ' px/s'
}
function plots() {
  paint()
  curve = curvePlot($('curve'), m, r, t('Target', '目标'))
  path = trajectory(m, r)
  $('trace').hidden = $('csv').hidden = !path.length
  if (path.length) tracePlot($('trace'), path, t('Start', '起点'), t('End', '终点'))
}
function render() {
  $('scene').value = scene
  $('story').textContent = custom
    ? t(
        'Custom setup. Click the map to inspect a ray or the curve to change focal length.',
        '自定义设置。点击分布图查看光线，或点击曲线更改焦距。',
      )
    : t(...stories[scene])
  $('edited').textContent = custom ? t('Custom', '自定义') : ''
  const ok = r.trail <= m.blur,
    excess = r.witness?.chord > m.blur
  $('span').textContent =
    t('Crop angle ', '选区视角 ') +
    view(m)
      .map((x) => fmt(x) + '°')
      .join(' × ')
  const pick = shutter(r.limit)
  $('shorter').hidden = !pick || ok
  if (pick)
    $('shorter').textContent =
      t('Try ', '试用 ') +
      (pick >= 0.25 ? pick : '1/' + Math.round(1 / pick)) +
      t(' s at ', ' 秒 · ') +
      fmt(m.focal) +
      ' mm'
  $('trail').textContent = fmt(r.trail) + ' px'
  $('trail').className = ok ? 'ok' : excess ? 'warn' : ''
  $('verdict').textContent =
    (ok
      ? t('Within target', '达标')
      : excess
        ? t('Exceeds target', '超标')
        : t('Inconclusive', '未能判定')) +
    ' · ' +
    fmt(m.blur) +
    ' px'
  $('limit').textContent = down(r.limit) + ' s'
  $('center').textContent = r.centerLimit
    ? t('Optical centre alone ', '仅看光轴中心 ') + down(r.centerLimit) + ' s'
    : t('Optical centre stationary', '光轴中心静止')
  $('range').className = r.interval ? '' : 'no'
  if (r.interval) {
    const [lo, hi] = inward(r.interval) ?? [1, 0]
    $('range').textContent =
      lo <= hi ? (lo === hi ? lo : lo + ' – ' + hi) + ' mm' : t('Narrow interval', '极窄区间')
    $('window').textContent =
      lo <= hi
        ? t('Rounded inward · ', '向内取整 · ') + fmt(m.time) + ' s'
        : t('Try the optimum below', '请试用下方最优焦距')
  } else {
    $('range').textContent =
      r.status === 'empty' ? t('No guaranteed range', '无可保证焦距') : t('Unresolved', '边界不确定')
    $('window').textContent = t('Try a shorter exposure', '请尝试更短曝光')
  }
  $('restrict').setAttribute('aria-pressed', fit)
  $('restrict').textContent = fit ? t('Show sensor', '整个传感器') : t('Fit crop', '放大选区')
  const flat = Math.abs(m.dec) === 90 || m.min === m.max
  $('best').textContent = flat
    ? t('Fixed limit', '时限固定')
    : t('Use ', '使用 ') + fmt(r.best.focal) + ' mm'
  $('best').disabled = flat
  $('zoomHint').textContent =
    t('White dot · ', '白点 · ') +
    fmt(m.focal) +
    ' mm' +
    t('   /   Shaded band meets the target', '   /   阴影区达标')
  $('zoomInfo').textContent =
    t('Longest limit ', '最长时限 ') +
    down(m.blur / r.best.upper) +
    ' s' +
    (flat
      ? t(' throughout this range.', '，整个区间相同。')
      : t(' at ', '，对应 ') +
        fmt(r.best.focal) +
        ' mm · ' +
        view(m, r.best.focal)
          .map((x) => fmt(x) + '°')
          .join(' × ') +
        '.') +
    t(' Click the curve or adjust the focal slider.', ' 点击曲线或移动焦距滑杆。')
  $('check').textContent = r.witness
    ? t('Endpoint distance ', '两端直线距离 ') +
      fmt(r.witness.chord) +
      t(' px over ', ' 像素，历时 ') +
      fmt(m.time) +
      t(
        ' s. An inset ray near the peak, sampled at 65 times.',
        ' 秒。在峰值附近向内选取光线，采样 65 个时刻。',
      )
    : t(
        'No inset track fits the conservative margin. Reduce exposure or enlarge the crop.',
        '按保守余量无法容纳一条完整轨迹。请缩短曝光或扩大选区。',
      )
  plots()
}
function sample(x, y) {
  const [l, t, r, b] = bounds(m)
  probe = [clamp(x, l, r), clamp(y, t, b)]
  paint()
}
$('map').onclick = (e) => sample(...map.point(e.offsetX, e.offsetY))
$('map').onkeydown = (e) => {
  const i = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].indexOf(e.key)
  if (i < 0) return
  e.preventDefault()
  const [x, y] = probe || [r.field.x, r.field.y]
  const [l, t, u, b] = bounds(m)
  sample(x + ((u - l) * [1, 0, -1, 0][i]) / 40, y + ((b - t) * [0, 1, 0, -1][i]) / 40)
}
$('curve').onclick = (e) => {
  $('focal').value = clamp(+curve(e.offsetX).toFixed(3), m.min, m.max)
  apply()
}
$('shorter').onclick = () => {
  $('time').value = shutter(r.limit)
  apply()
}
$('best').onclick = () => {
  $('focal').value = r.best.focal
  apply()
}
$('restrict').onclick = () => {
  fit = !fit
  render()
}
$('peak').onclick = () => {
  probe = null
  paint()
}
$('apply').onclick = () => apply()
$('half').onclick = () => apply([0.25, 0.25, 0.75, 0.75])
$('full').onclick = () => apply([0, 0, 1, 1])
$('reset').onclick = () => preset(scene)
$('scene').onchange = (e) => preset(+e.target.value)
$('lang').onclick = () => {
  const draft = dirty ? [...controls, ...specs, ...edges].map(([key]) => [key, $(key).value]) : []
  zh = !zh
  build()
  fill()
  for (const [key, v] of draft) $(key).value = v
  $('feedback').textContent = dirty
    ? t('Check your edits and apply to recalculate.', '请检查更改，再应用设置。')
    : ''
  render()
}
$('load').onclick = () => $('file').click()
$('file').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  try {
    if (file.size > 65536) throw Error('file')
    accept(importModel(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())), true)
  } catch (e) {
    $('error').textContent = message(e.message)
    $('error').hidden = false
  }
}
function save(blob, name) {
  const link = create('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'sidereal-' + name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}
$('save').onclick = () =>
  save(new Blob([JSON.stringify(report(m), null, 2)], { type: 'application/json' }), 'zoom.json')
$('png').onclick = () => $('map').toBlob((blob) => save(blob, 'motion.png'))
$('csv').onclick = () =>
  save(
    new Blob(
      [
        'seconds_from_midpoint,x_px_right_of_center,y_px_down_from_center\n' +
          path.map((p) => p.join(',')).join('\n') +
          '\n',
      ],
      { type: 'text/csv' },
    ),
    'track.csv',
  )
build()
preset(0)
new ResizeObserver(() => plots()).observe($('map'))
