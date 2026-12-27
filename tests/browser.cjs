const assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path')
const { chromium } = require('playwright')
const files = [
  'examples.mjs',
  'plots.mjs',
  'app.mjs',
  'engine.mjs',
  'report.mjs',
  'site.css',
  'index.html',
  'LICENSE',
]
const root = process.env.STATIC_ROOT || path.resolve(__dirname, '..')
const server = require('node:http').createServer((req, res) => {
  const name = req.url.slice('/sidereal-zoom/'.length) || 'index.html'
  if (!req.url.startsWith('/sidereal-zoom/') || !files.includes(name)) return res.writeHead(404).end()
  res.setHeader(
    'Content-Type',
    { mjs: 'text/javascript', html: 'text/html', css: 'text/css', json: 'application/json' }[
      name.split('.').at(-1)
    ] || 'text/plain',
  )
  res.end(fs.readFileSync(path.join(root, name)))
})
async function run(browser, url, width) {
  const mobile = width < 500
  const p = await browser.newPage({
    viewport: { width, height: mobile ? 844 : 940 },
    isMobile: mobile,
    hasTouch: mobile,
  })
  p.setDefaultTimeout(24000)
  const errors = [],
    issues = [],
    requests = []
  p.on('pageerror', (e) => {
    console.error(e.message)
    errors.push(e.message)
  })
  p.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  p.on('requestfailed', (r) => errors.push(r.url()))
  p.on('request', (r) => requests.push(r.url()))
  p.on('response', (r) => {
    if (!r.ok() && r.status() !== 304) errors.push(r.url())
  })
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await p.screenshot({
        path: path.join(process.env.CAPTURE, width + '-' + name + '.png'),
        fullPage: true,
      })
  }
  const scan = async () => {
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    issues.push(
      ...(await p.evaluate(async () =>
        (
          await window.axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
          })
        ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      )),
    )
  }
  const get = (id) => p.textContent('#' + id)
  const file = (obj) =>
    p.setInputFiles('#file', {
      name: 'data.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(obj)),
    })
  const click = (id) => (mobile ? p.tap('#' + id) : p.click('#' + id))
  const preset = (id) => p.selectOption('#scene', String(id))
  const ready = () =>
    p.waitForFunction(() => document.querySelector('#trail').textContent.includes('2.0859'))
  const { verify } = await import('../report.mjs')
  async function download(name) {
    const event = p.waitForEvent('download')
    await click('save')
    const data = fs.readFileSync(await (await event).path(), 'utf8')
    assert(data.length < 65536)
    const result = JSON.parse(data)
    verify(result)
    if (process.env.CAPTURE)
      fs.writeFileSync(path.join(process.env.CAPTURE, width + name + '.json'), data)
    return result
  }
  await p.goto(url)
  await ready()
  await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
  await scan()
  await shot('demo')
  assert.match(await get('range'), /13.99.*22.69/)
  assert.match(await get('verdict'), /Exceeds/)
  const first = await download('proof')
  async function raw(id) {
    const event = p.waitForEvent('download')
    await click(id)
    return fs.readFileSync(await (await event).path())
  }
  const csv = (await raw('csv')).toString().trim().split('\n')
  assert.equal(csv.length, 66)
  assert.deepEqual(csv[1].split(',').slice(1).map(Number), first.result.witness.start)
  assert.equal((await raw('png')).toString('ascii', 1, 4), 'PNG')
  await click('map')
  assert.match(await get('readout'), /Probe/)
  const readout = await get('readout')
  await p.press('#map', 'ArrowDown')
  assert.notEqual(await get('readout'), readout)
  await click('peak')
  assert.match(await get('readout'), /Peak/)
  await click('shorter')
  assert.equal(await p.inputValue('#time'), '3.2')
  await click('reset')
  await click('best')
  assert.match(await get('verdict'), /Within/)
  await click('curve')
  assert(Math.abs(Number(await p.inputValue('#focal')) - 23) < 0.15)
  await click('reset')
  await p.press('#focalSlide', 'ArrowRight')
  assert.equal(await p.inputValue('#focal'), '12.1')
  await preset(2)
  assert.match(await get('center'), /stationary/)
  await preset(3)
  await click('lang')
  await scan()
  await shot('edge')
  assert.match(await get('verdict'), /超标/)
  await click('restrict')
  await click('reset')
  await p.click('#crop summary')
  await click('half')
  await p.click('#lens summary')
  await p.fill('#left', '90')
  await click('apply')
  assert.match(await get('feedback'), /百分比/)
  assert((await p.isDisabled('#save')) && (await p.isDisabled('#csv')) && (await p.isDisabled('#png')))
  await click('lang')
  assert.equal(await p.inputValue('#left'), '90')
  await click('lang')
  await p.fill('#left', '25')
  await p.fill('#pitch', '0')
  await click('apply')
  assert.match(await get('feedback'), /微米/)
  await p.fill('#pitch', '4.8')
  await click('apply')
  await scan()
  await shot('settings')
  const edited = await download('custom')
  assert.equal(edited.model.pitch, 4.8)
  assert.deepEqual(edited.model.crop, [0.25, 0.25, 0.75, 0.75])
  await file(first)
  await ready()
  assert.deepEqual(await download('back'), first)
  first.result.trail = 0
  await file(first)
  await p.waitForSelector('#error')
  assert((await download('after')).result.trail > 2)
  await click('lang')
  await preset(1)
  await click('full')
  await p.fill('#time', '15')
  await p.press('#time', 'Tab')
  assert.match(await get('range'), /No guaranteed range/)
  await p.reload()
  await ready()
  assert(requests.every((u) => u.startsWith(url)))
  console.log(JSON.stringify({ width, requests: requests.length, errors, issues }))
  assert.deepEqual(errors, [])
  assert.deepEqual(issues, [])
  await p.close()
}
async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  try {
    if (!process.argv[2]) await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
    const url = process.argv[2] || 'http://127.0.0.1:' + server.address().port + '/sidereal-zoom/'
    for (const width of [1280, 390]) await run(browser, url, width)
  } finally {
    await browser.close()
    server.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
