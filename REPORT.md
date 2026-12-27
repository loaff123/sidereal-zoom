# A shutter limit for a rectangular image

## Decision and scope

A fixed tripod records the apparent rotation of the sky. The [PhotoPills guidance](https://www.photopills.com/calculators/spotstars) describes the limitations of a focal-length rule and the richer NPF approach to apparent sharpness. Here the question is narrower. If the user sets a limit on geometric motion in native pixels, where can the image violate it, and which zoom settings keep the entire selected rectangle within that limit? No field study of demand for this inverse calculation was conducted. An NPF time uses different assumptions about acceptable blur and aperture, so timing and error comparisons below use the same motion criterion for all methods.

The example combines the 6,720 × 4,480 [recording dimensions](https://www.usa.canon.com/support/p/eos-5d-mark-iv?subtab=downloads-software) and approximate [5.36 µm pitch](https://www.usa.canon.com/shop/p/eos-5d-mark-iv) of a Canon EOS 5D Mark IV with an ideal lens. Latitude is set to −37.8° for a Melbourne zenith example with projected north at the top. The 11–35 mm search range is hypothetical. The [IERS numerical standards](https://www.iers.org/SharedDocs/Publikationen/EN/IERS/Publications/tn/TechnNote13/tn13.pdf?__blob=publicationFile&v=1) give the adopted mean Earth rotation rate of 0.00007292115 rad/s. The [pinhole projection](https://docs.opencv.org/3.4.20/d9/d0c/group__calib3d.html) assumes a centred principal point and square pixels. These are simulated rays. No sky survey, image, detector measurement or star catalogue is included.

## Geometry

Write a projected point as p = (x, y), measured in pixels to the right and down from the frame centre. The camera z axis points into the scene. Let f be focal length in pixels, d the centre declination and A the clockwise angle from up to projected north. The pole vector is

    (a,b,c) = (cos d sin A, −cos d cos A, sin d).

Take h = (b, −a) and Rp = (−y, x). Differentiate the perspective projection of (x, y, f) rotating with angular velocity −ω(a,b,c). The image velocity is

    v(p,f) = −ω [ f h + c Rp + (h·p) p/f ].

The first term grows with focal length, the last can grow at short focal lengths. At either celestial pole h vanishes and the velocity reduces to a rotation in the image plane. A stationary central ray is then a particularly poor proxy for a whole-frame limit. The user-facing colour map samples speed times exposure for orientation. The solver never reads map pixels.

### Continuous crop

On lines of constant h·p, v is affine in p. The norm of an affine function is convex, so the maximum on each line segment lies at an endpoint. When h vanishes every line works. Thus a boundary maximum exists for every rectangle. On an edge v is a quadratic vector polynomial. Evaluate endpoints P and S and midpoint M. Its quadratic Bézier controls are P, 2M − (P+S)/2, S. Nonnegative interpolation weights sum to one, so the largest control norm bounds the entire segment. The largest sampled norm supplies a witness. Recursively bisect only segments that might beat it.

The stopping rule compares the central control norm to the current peak times (1 + 2×10⁻¹³) plus 10⁻¹⁴ px/s. The solver pads the result for floating-point error using the uncombined term scales and rejects a gap greater than 10⁻⁸ times the peak plus 10⁻¹⁰ px/s. The node limit is 16,384 per field evaluation and depth cannot exceed 48. The geometric argument holds in real arithmetic. The padding is a numerical safeguard without formal directed rounding. See the independent tests below.

### Zoom inversion

For a fixed point the squared speed divided by ω² is

    |h|² f² + 2 c f h·Rp + c² |p|² + 2(h·p)² + (h·p)² |p|² / f².

This is convex in positive f. The maximum of those functions is convex too. Its sublevel set is an interval, possibly empty or a singleton. This requires fixed orientation and a fixed crop in sensor coordinates. The same celestial objects need not remain in frame.

At a trial focal length, take the near-maximal witness. If the derivative of its squared speed is positive, that point cannot slow down anywhere to the right. Its current lower speed bound therefore bounds the envelope from below over the discarded right half. The negative case works to the left. Keep the smallest such bound across discarded halves and compare it with the best evaluated upper bound. A prime lens and the flat polar case use one evaluation. Search is capped at 64 iterations per bisection or stops at adjacent machine numbers. On either side of a passing setting bisect towards the endpoint, retaining the passing side. Convexity justifies the interior between passing endpoints. The result is a numerical inner interval. Very close to tangency the program may report unresolved or a narrower interval. It does not promise a uniquely identifiable focal length on nearly flat curves.

### Finite exposure

A speed bound U implies path length at most U times exposure T during in-crop motion. To check how conservative it is, place a ray at mid-exposure near the peak, at least UT/2 + 0.000001 px from each edge. Reaching any edge before either end would require exceeding U. Rotate that ray by the axis-angle formula in both directions and reproject. Endpoint separation is at most path length, so a separation over target demonstrates a failing possible ray. If the crop cannot hold the inset rectangle, this lower-bound check is unavailable. No actual star need be present at the witness location. The reported zoom range solves the upper-bound problem. Some settings outside it may still produce acceptable exposures.

## Results and counterexamples

The default limit at 12 mm is 3.8351874 s. At 4 s the witness moves 2.0850084 px between endpoints and the motion bound is 2.0859476 px. A central-ray test alone allows 15.504 s. The passing zoom interval is approximately 13.98792–22.69550 mm, with a longest limit of 4.10060 s near 17.77 mm. Horizontal coverage falls from 112.65° at 12 mm to 90.03° at 18 mm. At the north pole, both 11 and 35 mm give the same peak speed of 0.29447146 px/s.

The synthetic offset case in [examples.mjs](examples.mjs) has an intentionally extreme 5.3 mm rectilinear projection. Corners give 1.9812 px, yet a trajectory near the lower edge spans 2.0142 px. A second adverse case in [the tests](tests/check.mjs) has 0.09853 px at corners against a 0.12670 px witness chord. These demonstrate a failure mode without claiming it is common.

### Measurement protocol

Linux x64, Node 24.22.3, Python 3.12.14, one computation thread, no GPU required. Run `sh tests/run.sh` to repeat. Numbers vary with host load and JIT compilation.

- [Independent solver](tests/oracle.py) uses an image basis aligned with the pole, a cubic derivative per edge, golden-section minimisation and polar-angle ray rotation. [Recorded run](reference.json), seed 547019, covers 320 random and nine fixed cases, 84,553 focal probes, 1,645 rays and 329 in-crop witnesses. There were 268 passing cases and 61 empty ones. Maximum absolute differences were 1.68×10⁻¹² px/s or less for the peak, 4.14×10⁻¹³ px/s for the best speed and 2.19×10⁻¹¹ px for projection. Three deliberately damaged reference comparisons and six changed JSON reports were rejected. The independent solver shares the idealised projection assumptions.
- [Timed benchmark](tests/bench.mjs), seed 57208, uses the same 1,200 generated setups and four examples for each method. Axis constants are computed once per grid. Five passes rotate method order after warm-up. A miss means underestimating the solver's sampled witness by a fraction greater than 10⁻⁸. This is a comparison to a known attainable speed. Independent validation is a separate test. [Raw measurements](results.json) include all repetitions.

| Method | Median ms for 1,204 cases | Misses | Worst shortfall |
| --- | ---: | ---: | ---: |
| Crop centre | 0.56 | 1,204 | 100% |
| Corners | 0.39 | 1 | 1.779% |
| 17 × 17 grid | 11.28 | 1 | 0.00628% |
| Edge enclosure | 5.01 | 0 | 0% by construction |

The corners were much faster and missed only the constructed example. Increasing the grid density reduced the error but still left a miss. Five hundred full inverse solves took 112.4 ms. The benchmark process peaked at 45,260 KiB RSS. In a separate adversarial test the target was set just 0.001% above the optimum for each of 200 cases. Integer-millimetre trials found no passing setting for 167 of them. This stress test deliberately selects narrow margins. A lens with only discrete settings might have no usable stop there.

## Delivery and limits

The browser and CLI share the solver. JSON replay checks consistency under the same algorithm with tolerance 10⁻¹⁰ × (1 + absolute reference value). The Python reference tests the mathematics separately. The app has no runtime dependencies, analytics or external assets. Original code and generated diagrams are MIT licensed. Playwright and its core (Apache-2.0), axe-core (MPL-2.0) and optional fsevents (MIT) are test dependencies excluded from the site.

Chromium 156 tests cover a 1280×940 desktop and emulated 390×844 touch viewport, keyboard probe and focal slider, language switching, edits and invalid data, JSON round trips, CSV endpoints, PNG download, reload, requests, console and selected axe WCAG 2.0 A/AA and 2.1 AA checks. Physical phones, other browsers, assistive technology usability and real sky images remain untested. The model omits distortion, rolling shutters, refraction, optical blur, tracking and pointing error. It is most useful for comparing idealised settings before taking test exposures.
