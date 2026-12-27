import { down, view, shutter } from './engine.mjs'
import fs from 'node:fs'
import { examples } from './examples.mjs'
import { report, verify, decode, importModel } from './report.mjs'
function read(file) {
  const s = fs.statSync(file)
  if (!s.isFile() || s.size > 65536) throw Error('size')
  return new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(file))
}
try {
  const args = process.argv.slice(2)
  const [action, path] = args
  let out
  if (!args.length) {
    const { model: m, result: r } = report(examples[0])
    console.log('Melbourne zenith | ideal rectilinear projection')
    console.log(m.focal + ' mm at ' + m.time + ' s | motion cap ' + m.blur + ' px')
    console.log('Whole frame limit ' + down(r.limit) + ' s | centre alone ' + down(r.centerLimit) + ' s')
    console.log(
      'In-frame chord ' + r.witness.chord.toFixed(4) + ' px | upper bound ' + r.trail.toFixed(4) + ' px',
    )
    console.log(
      'Best zoom ' +
        r.best.focal.toFixed(3) +
        ' mm | passing interval (approx) ' +
        r.interval.map((x) => x.toFixed(4)).join(' to ') +
        ' mm',
    )
    console.log(
      'Try ' +
        shutter(r.limit) +
        ' s at ' +
        m.focal +
        ' mm | horizontal span ' +
        view(m)[0].toFixed(1) +
        ' deg',
    )
  } else if (args.length === 1 && action === '--json') out = report(examples[0])
  else if (args.length === 2 && action === '--input') out = report(importModel(read(path)))
  else if (args.length === 2 && action === '--check') out = verify(decode(read(path)))
  else throw Error('usage')
  if (out) console.log(JSON.stringify(out, null, 2))
} catch (e) {
  console.error('Cannot complete:', e instanceof SyntaxError ? 'json' : e.code || e.message)
  process.exitCode = 1
}
