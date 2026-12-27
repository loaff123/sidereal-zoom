"""Independent optical checks. Run with python3 -B tests/oracle.py from src."""

from collections import Counter
from copy import deepcopy
import json
from math import atan2, cos, hypot, isclose, radians, sin, sqrt
from pathlib import Path
from random import Random
from subprocess import run

ROOT = Path(__file__).resolve().parents[1]
OMEGA = 7.292115e-5
SEED = 547019
TRIALS = 320
GRID = 256
BRIDGE = """
import fs from 'node:fs'
import {solve,velocity,project} from './engine.mjs'
for (const [m,samples] of JSON.parse(fs.readFileSync(0,'utf8'))) {
  const {field,best,interval,limit,witness}=solve(m)
  const paths=samples.map(([x,y])=>[velocity(m,x,y),project(m,x,y,m.time)])
  console.log(JSON.stringify({field,best,interval,limit,witness,paths}))
}
"""


def require(ok, what):
    if not ok:
        raise AssertionError(what)


def dot(u, v):
    return u[0]*v[0]+u[1]*v[1]


class Reference:
    """Work in a sky-aligned image basis (east, projected north)."""

    def __init__(self, m):
        self.pitch = m["pitch"]/1000
        self.c = sin(radians(m["dec"]))
        self.h = cos(radians(m["dec"])) if abs(m["dec"]) != 90 else 0.
        a = radians(m["angle"])
        self.ca, self.sa = cos(a), sin(a)
        l, t, r, b = m["crop"]
        self.left, self.right = [m["width"]*(u-.5) for u in [l, r]]
        self.top, self.bottom = [m["height"]*(v-.5) for v in [t, b]]
        self.points = [(self.left, self.top), (self.right, self.top),
                       (self.right, self.bottom), (self.left, self.bottom)]
        self.vertices = [self.sky(*p) for p in self.points]

    def sky(self, x, y):
        # This orthogonal reflection is its own inverse.
        return self.ca*x+self.sa*y, self.sa*x-self.ca*y

    def ray(self, f, x, y, seconds):
        # Resolve a ray into axial height and polar coordinates around
        # the spin axis. Increment the polar angle, then project again.
        z = f/self.pitch
        u, v = self.sky(x, y)
        q, height = self.c*v-self.h*z, self.h*v+self.c*z
        radius, phase = hypot(u, q), atan2(q, u)+OMEGA*seconds
        a, b = radius*cos(phase), radius*sin(phase)
        scale = z/(self.c*height-self.h*b)
        return self.sky(scale*a, scale*(self.c*b+self.h*height))

    def rates(self, z, u, v):
        return self.h*(z+u*u/z)-self.c*v, self.c*u+self.h*u*v/z

    def velocity(self, f, x, y):
        u, v = self.rates(f/self.pitch, *self.sky(x, y))
        return self.sky(OMEGA*u, OMEGA*v)

    def peak(self, f):
        """Compute the maximum speed and flag strict interior edge peaks."""
        z = f/self.pitch
        best = max((hypot(*self.rates(z, u, v)), u, v) for u, v in self.vertices)
        interior = False
        # Holding u fixed makes both speed components affine in v, so
        # some maximizer is on an edge. Along the edge each component
        # is quadratic A*t^2+B*t+C. A local peak requires a descending
        # zero of the derivative of squared speed (a cubic).
        for i, (u, v) in enumerate(self.vertices):
            du, dv = self.vertices[i-1][0]-u, self.vertices[i-1][1]-v
            a = self.h*du*du/z, self.h*du*dv/z
            b = 2*self.h*du*u/z-self.c*dv, self.c*du+self.h*(u*dv+v*du)/z
            c = self.rates(z, u, v)
            p = 2*dot(a, a)
            q = 3*dot(a, b)
            r = dot(b, b)+2*dot(a, c)
            s = dot(b, c)
            disc = q*q-3*p*r
            if p == 0 or disc <= 0:
                continue
            # Restrict to the descending part between turning points.
            lo = max(0., (-q-sqrt(disc))/(3*p))
            hi = min(1., (-q+sqrt(disc))/(3*p))

            def deriv(t):
                return ((p*t+q)*t+r)*t+s

            if lo >= hi or deriv(lo) <= 0 or deriv(hi) >= 0:
                continue
            for _ in range(48):
                mid = (lo+hi)*.5
                if deriv(mid) > 0:
                    lo = mid
                else:
                    hi = mid
            x, y = u+du*lo, v+dv*lo
            candidate = hypot(*self.rates(z, x, y))
            if candidate > best[0]:
                best = candidate, x, y
                interior = True
        return best[0]*OMEGA, interior

    def optimum(self, low, high):
        # Golden-section search compares only function values. A nearly
        # flat objective may have many numerically equivalent minimizers.
        phi = (sqrt(5)-1)/2
        a, b = high-phi*(high-low), low+phi*(high-low)
        x, y = self.peak(a)[0], self.peak(b)[0]
        for _ in range(68):
            if x < y:
                high, b, y = b, a, x
                a = high-phi*(high-low)
                x = self.peak(a)[0]
            else:
                low, a, x = a, b, y
                b = low+phi*(high-low)
                y = self.peak(b)[0]
        return min(x, y, self.peak(low)[0], self.peak(high)[0])


def models():
    base = dict(width=6720, height=4480, pitch=5.36, focal=16, min=12, max=35,
                dec=-37.8, angle=0, time=3, blur=2, crop=[0, 0, 1, 1])
    yield base
    yield dict(base, dec=90)
    yield dict(base, dec=-90, time=300)
    yield dict(base, min=16, max=16)
    yield dict(base, min=16, max=16, blur=.01)
    yield dict(base, dec=0, angle=90, min=5, max=1200, focal=1200, time=.001)
    eq = dict(base, dec=0, time=1)
    ref = Reference(eq)
    f = ref.pitch*sqrt(ref.right*hypot(ref.right, ref.top))
    # Two near-tangencies bracketing the exact equatorial minimum.
    for delta in [-1e-6, 1e-6]:
        yield dict(eq, blur=ref.peak(f)[0]*(1+delta))
    # Synthetic extreme: checking four corners alone accepts a failing crop.
    yield dict(width=7500, height=5000, pitch=10, focal=5, min=5, max=200,
               dec=8, angle=98, time=1, blur=.1, crop=[.55, .59, 1, .635])
    rng = Random(SEED)
    rand = rng.uniform
    for i in range(TRIALS):
        width, height = rng.randint(1200, 8500), rng.randint(1100, 7300)
        left, top = rand(0, .83), rand(0, .83)
        crop = [left, top, rand(left+.02, 1), rand(top+.02, 1)]
        if i % 5 == 0:
            crop = [0, 0, 1, 1]
        lo, hi = rand(5, 14), rand(22, 150)
        m = dict(width=width, height=height, pitch=rand(1.8, 8.4), min=lo, max=hi,
                 focal=rand(lo, hi) if i % 2 else lo, crop=crop, dec=rand(-90, 90),
                 angle=rand(-180, 180), time=rand(.1, 30), blur=1.)
        ref = Reference(m)
        requested = ref.peak(rand(lo, hi))[0]*m["time"]*rand(.45, 1.45)
        m["blur"] = min(100., max(.01, requested))
        yield m


def samples(m):
    ref = Reference(m)
    return ref.points+[((ref.left+ref.right)/2, (ref.top+ref.bottom)/2)]


def check(m, answer, counts, errors):
    ref, f = Reference(m), m["focal"]
    field, best = answer["field"], answer["best"]
    low, high = m["min"], m["max"]
    x, y = field["x"], field["y"]
    lower, upper = field["lower"], field["upper"]
    require(ref.left-1e-8 <= x <= ref.right+1e-8 and
            ref.top-1e-8 <= y <= ref.bottom+1e-8, "witness location")
    speed, edge = ref.peak(f)
    tol = 1e-10+1e-8*speed
    require(0 <= upper-lower <= tol, "enclosure width")
    require(lower-1e-11 <= speed <= upper+1e-11, "enclosure misses peak")
    require(abs(hypot(*ref.velocity(f, x, y))-lower) <= tol, "witness value")
    require(isclose(answer["limit"], m["blur"]/upper, rel_tol=1e-8), "limit")
    counts["edge_interior"] += edge
    errors["peak_abs_px_per_s"] = max(errors["peak_abs_px_per_s"], abs(speed-upper))
    points = samples(m)
    require(len(answer["paths"]) == len(points), "missing rays")
    for (x, y), (rate, end) in zip(points, answer["paths"]):
        require(len(rate) == len(end) == 2, "ray dimensions")
        velocity_error = hypot(*(a-b for a, b in zip(rate, ref.velocity(f, x, y))))
        end_error = hypot(*(a-b for a, b in zip(end, ref.ray(f, x, y, m["time"]))))
        require(velocity_error < 1e-9, "velocity")
        require(end_error < 1e-7, "rotation")
        errors["rotation_abs_px"] = max(errors["rotation_abs_px"], end_error)
        errors["velocity_abs_px_per_s"] = max(errors["velocity_abs_px_per_s"], velocity_error)
        counts["rays"] += 1

    w = answer["witness"]
    if w is not None:
        start, finish = [ref.ray(f, w["x"], w["y"], dt*m["time"]) for dt in [-.5, .5]]
        for truth, actual in [(start, w["start"]), (finish, w["end"])]:
            require(hypot(*(a-b for a, b in zip(truth, actual))) < 1e-7, "witness ray")
            require(ref.left <= truth[0] <= ref.right and ref.top <= truth[1] <= ref.bottom,
                    "witness outside crop")
        chord = hypot(start[0]-finish[0], start[1]-finish[1])
        require(abs(w["chord"]-chord) < 1e-7 and chord <= m["time"]*upper+1e-7, "chord")
        counts["finite_witnesses"] += 1
    opt = ref.optimum(low, high)
    require(low-1e-9 <= best["focal"] <= high+1e-9, "zoom bounds")
    require(abs(best["upper"]-ref.peak(best["focal"])[0]) <= tol, "best value")
    gap = abs(best["upper"]-opt)
    require(gap < 1e-8*opt+1e-10, "optimum")
    errors["optimum_abs_px_per_s"] = max(errors["optimum_abs_px_per_s"], gap)
    threshold = m["blur"]/m["time"]
    interval = answer["interval"]
    if interval is None:
        require(opt >= threshold-tol, "missing interval")
        counts["empty"] += 1
    else:
        a, b = interval
        require(low-1e-9 <= a <= b <= high+1e-9, "interval order")
        require(opt <= threshold+tol, "false positive")
        for u, end in [(a, low), (b, high)]:
            margin = threshold-ref.peak(u)[0]
            require(margin >= -tol, "unsafe endpoint")
            require(abs(end-u) < 1e-7 or margin <= tol, "nonmaximal interval")
        counts["passing"] += 1
        counts["bounded_both_sides"] += a > low and b < high
    for i in range(GRID+1):
        u = low+(high-low)*i/GRID
        v = ref.peak(u)[0]
        inside = interval is not None and interval[0]-1e-10 <= u <= interval[1]+1e-10
        require(abs(v-threshold) <= tol or inside == (v < threshold), "grid membership")
        counts["focal_samples"] += 1
    counts["models"] += 1


def main():
    cases = list(models())
    payload = [[m, samples(m)] for m in cases]
    output = run(["node", "--input-type=module", "-e", BRIDGE], cwd=ROOT,
                 input=json.dumps(payload), text=True, capture_output=True)
    if output.returncode:
        raise RuntimeError(output.stderr)
    answers = [json.loads(line) for line in output.stdout.splitlines()]
    require(len(answers) == len(cases), "incomplete results")
    counts, errors = Counter(), Counter()
    for i, (m, answer) in enumerate(zip(cases, answers)):
        try:
            check(m, answer, counts, errors)
        except AssertionError as error:
            raise AssertionError(f"case {i}, seed {SEED}, {m}, {answer}") from error
    require(counts["edge_interior"] > 0 and counts["bounded_both_sides"] > 0,
            "missing adversarial cases")
    require(counts["finite_witnesses"] >= TRIALS//2, "too few ray checks")
    # Corrupt a physical rotation, a global bound and a passing interval.
    for failure in ["rotation", "enclosure misses peak", "missing interval"]:
        bad = deepcopy(answers[1])
        if failure == "rotation":
            bad["paths"][0][1][0] += .1
        elif failure == "enclosure misses peak":
            for k in ("lower", "upper"):
                bad["field"][k] *= .8
        else:
            bad["interval"] = None
        try:
            check(cases[1], bad, Counter(), Counter())
        except AssertionError as error:
            require(str(error) == failure, "wrong negative control")
            counts["mutants_rejected"] += 1
        else:
            raise AssertionError("undetected mutation")
    print(json.dumps(dict(seed=SEED, random=TRIALS, counts=counts, worst=errors)))


if __name__ == "__main__":
    main()
