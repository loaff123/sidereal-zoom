# Sidereal Zoom

[Open the exposure planner · 在线体验](https://loaff123.github.io/sidereal-zoom/)

At 12 mm and four seconds, a simulated star near the corner travels over two pixels. Zoom to 18 mm on the same tripod and the **whole frame** stays below two pixels. Field of view changes too, from about 113° to 90° horizontally.

Sidereal Zoom helps night photographers decide between shortening an exposure, changing framing and cropping the result. Give it a zoom range, camera geometry, sky direction and a motion target. It finds a conservative shutter limit across a continuous rectangle and inverts that calculation to find a usable focal interval. A centre-only calculation misses the stretching of a wide rectilinear projection. Even four corners can miss a peak on an offset crop.

This is a geometric model. The example uses the published pixel dimensions and approximate pitch of an EOS 5D Mark IV, an assumed Melbourne zenith and an idealised zoom. No field exposure was measured.

## Run offline

From the source directory, with Node 22.12+ and no packages, run `node cli.mjs`.

```text
Melbourne zenith | ideal rectilinear projection
12 mm at 4 s | motion cap 2 px
Whole frame limit 3.8351 s | centre alone 15.504 s
In-frame chord 2.0850 px | upper bound 2.0859 px
Best zoom 17.770 mm | passing interval (approx) 13.9879 to 22.6955 mm
Try 3.2 s at 12 mm | horizontal span 112.6 deg
```

For the browser, run `python3 -m http.server 8080 --bind 127.0.0.1` here and visit [the local app](http://127.0.0.1:8080/). No build step or external assets are needed. Use a recent browser with JavaScript modules.

1. Try the shorter nominal shutter to keep the composition. Reset and use the suggested focal length to keep the exposure. Compare the angles between opposite edge midpoints.
2. Switch to **Edge case** and inspect the peak on the lower edge. The diamond marks the limiting location. Tap the map or focus it and use arrow keys to probe the crop. Colours show local instantaneous speed times exposure, rescaled per view. Enlarged streaks illustrate direction. The sampled picture never determines feasibility.
3. Set the actual focal length and sensor dimensions. Set both zoom ends to the same value for a prime. Enter optical-axis declination and the angle to celestial north, clockwise from the image top. For a zenith shot use latitude for declination. Specify crop edges as percentages from the top left. Apply your changes.
4. Save the numerical report, map PNG or a CSV of a separate near-peak ray. The CSV has 65 samples from shutter opening to closing. Its origin is the sensor centre, x right and y down, with time zero at mid-exposure. Moving the probe does not change this ray.

The single-ray endpoint distance gives a lower bound on worst motion. The speed envelope times exposure gives an upper bound. If they straddle the target, the answer is **inconclusive**. An empty focal interval only rules out a guarantee from this bound. The interface rounds interval endpoints inward to hundredths of a millimetre and shutter limits down. Actual lens markings and shutter times have tolerances. Leave a margin.

## Recalculate and check

```sh
node cli.mjs --input zenith.json > plan.json
node cli.mjs --check plan.json
node cli.mjs --json > default.json
```

Edit [zenith.json](zenith.json) or import the same model in the app. All calculations are local. Exports include the full settings. A refresh clears any edits. Files are UTF-8 JSON up to 64 KiB with exactly the documented fields.

| Field | Meaning and allowed input |
| --- | --- |
| width, height | Integer native pixel dimensions, 100–30,000 each |
| pitch | Square pixel pitch 1–20 µm, sensor diagonal ≤100 mm |
| min, focal, max | Actual focal lengths in nondecreasing order, 5–1,200 mm |
| dec, angle | Declination from −90° to 90°, north angle from −180° to 180° |
| time, blur | Exposure 0.001–300 s and target 0.01–100 native pixels |
| crop | [left, top, right, bottom] in **fractions** of the sensor, at least 0.01 per span |

The CLI replay check recalculates the supplied model. Its strict comparison includes numerical witnesses. Different JS engines can choose different tied points. If needed, inspect and rerun the model alone. The check cannot authenticate the input.

## Reproduce the tests

```sh
python3 -m venv .venv
PYTHON=.venv/bin/python sh tests/run.sh
# Optional Chromium checks at the project subpath
npm ci --ignore-scripts --no-audit --no-fund
CHROMIUM=/usr/bin/chromium node tests/browser.cjs
# Static distribution in a new directory
sh tests/static.sh preview
```

Use Python 3.10+ with its standard library. The intentionally inverted crop must print `Cannot complete: crop`. See [methods and measurements](REPORT.md), [release criteria](ACCEPTANCE.md), [timings](results.json) and [independent reference results](reference.json).

The model assumes a stationary tripod, constant Earth rotation, an ideal rectilinear lens and a centred principal point. Atmospheric refraction, distortion, tracking, vibration, diffraction, focus and seeing are outside it. Optical appearance also depends on sampling and display size. Test your actual equipment. Original code and illustrations use the [MIT licence](LICENSE).

## 简体中文

在默认的墨尔本天顶模拟中，12 mm、4 秒会让角落附近的一条星轨超过 2 个原生像素。改为 18 mm，整个画面都能达标，但水平视角会从约 113° 缩至 90°。若要保留 12 mm 构图，可以先试 3.2 秒。

Sidereal Zoom 用于固定三脚架星空摄影。它计算整个矩形选区的保守曝光时限，并反推满足拖影要求的焦距区间。只看中心会忽略广角投影带来的边缘拉伸，偏心裁切时甚至只看四角也可能漏判。默认案例参考 EOS 5D Mark IV 公布的分辨率和像素间距，其余为理想化设置，未进行实拍验证。

- 用 Node 22.12 或更新版本运行 `node cli.mjs`。按英文部分的命令启动本地网页，点击“简中”。在“反例”中查看下边缘的峰值。点击分布图或使用方向键取样。颜色表示局部瞬时速度乘曝光时间，每幅图独立缩放。
- 使用实际焦距，定焦镜头将最短与最长焦距设为同一值。朝天顶时用纬度作为光轴赤纬。天北方向角从画面正上方顺时针量到北天极方向。界面用百分比表示裁切边界，JSON 使用 0 到 1 的比例。输入格式见上表与 [zenith.json](zenith.json)。
- 可保存报告、运动图和一条峰值附近模拟轨迹的 CSV。轨迹从曝光开始到结束共 65 个点，以传感器中心为原点，向右、向下为正，时间零点为曝光中点。探针读数独立于导出的轨迹。
- 轨迹两端的直线距离给出下界，速度包络乘曝光时间给出上界。目标落在两者之间时无法确定。没有可保证焦距时，也可能存在实际拍摄可接受的设置。网页将焦距区间向内取整，曝光时限向下取值。
- 按上方命令运行独立参考算法、压力测试和浏览器检查。报告复算只验证内部一致性。模型假设理想直线投影、地球匀速自转和光心居中。镜头畸变、衍射、视宁度、折射、对焦和振动均未计入。请预留余量并试拍。原创代码和图示采用 MIT 许可。
