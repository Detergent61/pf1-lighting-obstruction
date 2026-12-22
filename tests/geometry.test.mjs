import test from "node:test";
import assert from "node:assert/strict";
import ClipperLib from "clipper-lib";
import { boundsOf, contains, pathOf, rayBlocked, reachPolygon, regionLimit } from "../scripts/geometry.mjs";
import { ignoredCategories, normalize, defaultPreset } from "../scripts/config.mjs";

const rectangle = (x, y, w, h, overrides = {}) => {
  const points = [x, y, x + w, y, x + w, y + h, x, y + h];
  return { points, bounds: boundsOf(points), category: "fog", mode: "obscured", distance: 5, blocksLight: false, ...overrides };
};
const from = { x: 0, y: 0 };
const toward = x => ({ x, y: 0 });
function boundaryDistance(polygon, point) {
  let result = Infinity;
  for (let i = 0, j = polygon.length - 2; i < polygon.length; j = i, i += 2) {
    const ax = polygon[j], ay = polygon[j + 1], dx = polygon[i] - ax, dy = polygon[i + 1] - ay;
    const t = Math.max(0, Math.min(1, ((point.x - ax) * dx + (point.y - ay) * dy) / (dx * dx + dy * dy || 1)));
    result = Math.min(result, Math.hypot(point.x - ax - t * dx, point.y - ay - t * dy));
  }
  return result;
}

test("outside observer sees the configured depth into fog", () => {
  const fog = [rectangle(20, -20, 40, 40)];
  assert.equal(rayBlocked(from, toward(19), fog), false);
  assert.equal(rayBlocked(from, toward(24), fog), false);
  assert.equal(rayBlocked(from, toward(25), fog), false);
  assert.equal(rayBlocked(from, toward(25.1), fog), true);
  assert.equal(rayBlocked(from, toward(100), fog), true);
});

test("inside observer starts consuming visibility depth at its position", () => {
  const fog = [rectangle(-20, -20, 40, 40)];
  assert.equal(rayBlocked(from, toward(5), fog), false);
  assert.equal(rayBlocked(from, toward(5.1), fog), true);
});

test("distance is configurable and measured along the ray", () => {
  const r = rectangle(20, -50, 40, 100, { distance: 15 });
  assert.equal(regionLimit(from, 1, 0, r, 100), 35);
  const d = Math.SQRT1_2;
  assert.ok(Math.abs(regionLimit(from, d, d, r, 100) - (20 / d + 15)) < 1e-6);
});

test("clear space does not consume the budget; a thin patch can be seen through", () => {
  assert.equal(rayBlocked(from, toward(100), [rectangle(20, -20, 4, 40)]), false);
  assert.equal(rayBlocked(from, toward(100), [rectangle(20, -20, 6, 40)]), true);
});

test("a concave region consumes distance in its separate crossed intervals", () => {
  const points = [20, -10, 26, -10, 26, 10, 24, 10, 24, -5, 22, -5, 22, 10, 20, 10];
  const r = { ...rectangle(0, 0, 1, 1), points, bounds: boundsOf(points), distance: 3 };
  assert.equal(regionLimit(from, 1, 0, r, 100), 25);
});

test("blocked vision stops on entry and is zero from inside", () => {
  assert.equal(regionLimit(from, 1, 0, rectangle(20, -20, 40, 40, { mode: "blocked" }), 100), 20);
  assert.equal(regionLimit(from, 1, 0, rectangle(-20, -20, 40, 40, { mode: "blocked" }), 100), 0);
});

test("a token on the boundary can look out and is restricted looking in", () => {
  const r = rectangle(0, -20, 40, 40);
  assert.equal(regionLimit(from, 1, 0, r, 100), 5);
  assert.equal(regionLimit(from, -1, 0, r, 100), 100);
});

test("each category exemption is independent", () => {
  const regions = [rectangle(20, -20, 40, 40, { category: "mist" }), rectangle(30, -20, 40, 40, { category: "smoke" })];
  assert.equal(rayBlocked(from, toward(29), regions, new Set(["mist"])), false);
  assert.equal(rayBlocked(from, toward(40), regions, new Set(["mist"])), true);
  assert.equal(rayBlocked(from, toward(40), regions, new Set(["mist", "smoke"])), false);
});

test("custom senses recognize explicit Ignore clauses, case and list punctuation", () => {
  assert.deepEqual([...ignoredCategories("darkvision; Ignore Mist, Fog, Rain, Sleet, Snow")], ["mist", "fog", "rain", "sleet", "snow"]);
  assert.deepEqual([...ignoredCategories("Ignore, MIST; Ignore: smoke and snow")], ["mist", "smoke", "snow"]);
  assert.deepEqual([...ignoredCategories("Ignore mist/fog")], ["mist", "fog"]);
  assert.equal(ignoredCategories("mist vision; fog; ignore misty things; smoke sense").size, 0);
});

test("the preset is neutral and malformed settings have bounded defaults", () => {
  const preset = defaultPreset();
  assert.equal(preset.config.kind, "obstruction");
  assert.equal(preset.negative, false);
  assert.equal("level" in preset.config, false);
  assert.deepEqual(normalize({ distance: -3, mode: "unknown", category: "unknown", blocksLight: "false" }), {
    name: "", category: "fog", mode: "obscured", baseline: "manual", distance: 5, visibility: 50, magical: false, creator: "", notes: "",
  });
});

test("mask restricts inside, outside, and overlapping areas", () => {
  for (const origin of [from, { x: 30, y: 0 }]) {
    const regions = [rectangle(20, -20, 40, 40), rectangle(35, -5, 10, 10, { category: "rain", mode: "blocked" })];
    const polygon = reachPolygon(origin, regions, 200);
    for (let x = -90.3; x < 120; x += 3.1) for (let y = -80.7; y < 100; y += 3.7) {
      const point = { x, y };
      const distance = Math.hypot(x - origin.x, y - origin.y);
      const cut = Math.min(...regions.map(r => regionLimit(origin, (x - origin.x) / distance, (y - origin.y) / distance, r, 400)));
      if (Math.abs(distance - cut) < 0.3 || boundaryDistance(polygon, point) < 0.3) continue;
      assert.equal(contains(polygon, point), !rayBlocked(origin, point, regions), `mask at ${JSON.stringify({ origin, point, cut })}`);
    }
  }
});

test("a thin fog patch leaves the farther map visible", () => {
  const polygon = reachPolygon(from, [rectangle(20, -20, 4, 40)], 200);
  assert.equal(contains(polygon, toward(100)), true);
  // At an oblique angle the ray crosses more fog and can exhaust the same budget.
  assert.equal(contains(polygon, { x: 30, y: 23 }), false);
});

test("legacy light-block flags do not defeat category exemptions", () => {
  const region = rectangle(20, -20, 40, 40, { blocksLight: true });
  assert.equal(reachPolygon(from, [region], 200, { ignored: new Set(["fog"]) }), null);
  assert.equal("blocksLight" in normalize(region), false);
});

test("blindsight can preserve the near FOV without changing the sight mask", () => {
  const fog = [rectangle(-20, -20, 40, 40, { mode: "blocked" })];
  assert.deepEqual(reachPolygon(from, fog, 200), []);
  const fov = reachPolygon(from, fog, 200, { minimum: 30 });
  assert.equal(contains(fov, toward(29)), true);
  assert.equal(contains(fov, toward(31)), false);
});

test("empty scenes and completely exempt observers skip polygon construction", () => {
  assert.equal(reachPolygon(from, [], 200), null);
  assert.equal(reachPolygon(from, [rectangle(20, -20, 40, 40)], 200, { ignored: new Set(["fog"]) }), null);
});

test("reversed polygon winding gives the same detection result", () => {
  const r = rectangle(20, -20, 40, 40);
  const points = [];
  for (let i = r.points.length - 2; i >= 0; i -= 2) points.push(r.points[i], r.points[i + 1]);
  assert.equal(regionLimit(from, 1, 0, { ...r, points }, 100), 25);
});

test("curved, overlapping masks agree with detection away from subpixel boundaries", () => {
  const circle = (x, y, radius, category) => {
    const points = [];
    for (let i = 0; i < 48; i++) points.push(x + radius * Math.cos(i * Math.PI / 24), y + radius * Math.sin(i * Math.PI / 24));
    return { points, bounds: boundsOf(points), category, mode: "obscured", distance: 50, blocksLight: true };
  };
  const regions = [circle(200, 80, 120, "fog"), circle(300, -60, 130, "mist"), rectangle(150, 200, 150, 100, { mode: "blocked" })];
  let seed = 12345;
  const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 2 ** 32; };
  for (const origin of [from, { x: 205, y: 65 }, { x: 340, y: -90 }]) {
    const polygon = reachPolygon(origin, regions, 2000);
    for (let i = 0; i < 1500; i++) {
      const point = { x: random() * 900 - 200, y: random() * 800 - 400 };
      if (boundaryDistance(polygon, point) < 0.4) continue;
      assert.equal(contains(polygon, point), !rayBlocked(origin, point, regions), JSON.stringify({ origin, point }));
    }
  }
});

test("mask contours remain connected when constrained through Clipper", () => {
  const regions = [rectangle(20, -20, 40, 40), rectangle(35, -5, 10, 10, { mode: "blocked" })];
  for (const origin of [from, { x: 30, y: 0 }, { x: 50, y: 20 }]) {
    const polygon = reachPolygon(origin, regions, 200);
    const clipper = new ClipperLib.Clipper();
    clipper.AddPath(pathOf([-100, -100, 100, -100, 100, 100, -100, 100]), ClipperLib.PolyType.ptSubject, true);
    clipper.AddPath(pathOf(polygon), ClipperLib.PolyType.ptClip, true);
    const result = [];
    clipper.Execute(ClipperLib.ClipType.ctIntersection, result, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    assert.equal(result.length, 1);
    const clipped = result[0].flatMap(p => [p.X / 100, p.Y / 100]);
    assert.equal(contains(clipped, origin), true);
    for (const point of [{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 50, y: 70 }]) {
      if (boundaryDistance(clipped, point) < 0.4) continue;
      assert.equal(contains(clipped, point), !rayBlocked(origin, point, regions));
    }
  }
});

import { ObstructionScene } from "../scripts/scene.mjs";
test("finite ray depth retains parity for distant exits, holes, islands and boundary endpoints", () => {
  const ring = (left, right) => [left, -10, right, -10, right, 10, left, 10];
  const region = { mode: "obscured", distance: 5,
    rings: [ring(-100, 100), ring(10, 20), ring(200, 300)],
    bounds: { minX: -100, minY: -10, maxX: 300, maxY: 10 } };
  assert.equal(regionLimit({ x: 0, y: 0 }, 1, 0, region, 4), 4);
  assert.equal(regionLimit({ x: 0, y: 0 }, 1, 0, region, 8), 5);
  assert.equal(regionLimit({ x: 15, y: 0 }, 1, 0, region, 10), 10);
  assert.equal(regionLimit({ x: 15, y: 0 }, 1, 0, region, 11), 10);
  assert.equal(regionLimit({ x: 100, y: 0 }, 1, 0, region, 105), 105);
  assert.equal(regionLimit({ x: 100, y: 0 }, 1, 0, region, 106), 105);
  assert.equal(regionLimit({ x: 0, y: 0, data: { externalRadius: 10 } }, 1, 0, region, 30), 25);
  assert.equal(regionLimit({ x: 0, y: 0 }, 1, 0, { ...region, mode: "blocked" }, 4), 0);
  assert.equal(regionLimit({ x: 15, y: 0 }, 1, 0, { ...region, mode: "blocked" }, 6), 5);
  assert.equal(regionLimit({ x: 0, y: 0 }, 1, 0, { ...region, sightRange: 7 }, 8), 7);
});

test("inside an area, visibility depth starts at the token edge for medium through colossal sizes", () => {
  const region = { category: "fog", mode: "obscured", distance: 100,
    points: [-1000, -1000, 1000, -1000, 1000, 1000, -1000, 1000],
    bounds: { minX: -1000, minY: -1000, maxX: 1000, maxY: 1000 } };
  // 100 canvas pixels per square: 1x1 through 5x5 token footprints.
  for (const radius of [50, 100, 150, 200, 250]) {
    const viewer = { x: 0, y: 0, data: { externalRadius: radius } };
    assert.equal(regionLimit(viewer, 1, 0, region, 500), radius + 100);
    assert.equal(rayBlocked(viewer, { x: radius + 100, y: 0 }, [region]), false);
    assert.equal(rayBlocked(viewer, { x: radius + 101, y: 0 }, [region]), true);
    assert.ok(Math.abs(reachPolygon(viewer, [region], 500)[0] - (radius + 100)) < 0.01);
  }
  const outside = { x: -1200, y: 0, data: { externalRadius: 150 } };
  assert.equal(regionLimit(outside, 1, 0, region, 500), 300);
  assert.equal(rayBlocked(outside, { x: -899, y: 0 }, [region]), true);
  assert.equal(regionLimit({ x: 0, y: 0, data: { externalRadius: 100 } }, 1, 0,
    { ...region, mode: "reduced" }, 500), 200);
  const opaque = { ...region, mode: "blocked" };
  assert.equal(regionLimit({ x: 0, y: 0, data: { externalRadius: 150 } }, 1, 0, opaque, 500), 0);
});

test("entering a finite obstruction retains full depth beyond the token footprint", () => {
  const points = [0, -1000, 1000, -1000, 1000, 1000, 0, 1000];
  const bounds = { minX: 0, minY: -1000, maxX: 1000, maxY: 1000 };
  for (const mode of ["obscured", "reduced"]) {
    const region = { category: "fog", mode, distance: 100, points, bounds };
    for (const radius of [50, 100, 150, 200, 250]) {
      for (const x of [-radius - 20, -radius, -radius + 20, -1, 0, 1, radius]) {
        const viewer = { x, y: 0, data: { externalRadius: radius } };
        const expected = Math.max(-x, radius) + 100;
        assert.equal(regionLimit(viewer, 1, 0, region, 800), expected);
        assert.equal(rayBlocked(viewer, { x: x + expected, y: 0 }, [region]), false);
        assert.equal(rayBlocked(viewer, { x: x + expected + 1, y: 0 }, [region]), true);
        const enteringFromRight = { ...viewer, x: 1000 - x };
        assert.equal(regionLimit(enteringFromRight, -1, 0, region, 800), expected);
      }
      const viewer = { x: -1, y: 0, data: { externalRadius: radius } };
      assert.ok(Math.abs(reachPolygon(viewer, [region], 800)[0] - (radius + 99)) < 0.01,
        "rendered clipping and target detection must use the same entry depth");
    }
    const ring = (a, b) => [a, -1000, b, -1000, b, 1000, a, 1000];
    const islands = { ...region, points: [...ring(-10, 10), ...ring(200, 300)],
      rings: [ring(-10, 10), ring(200, 300)], bounds: { ...bounds, minX: -10 } };
    assert.equal(regionLimit({ x: 0, y: 0, data: { externalRadius: 50 } }, 1, 0, islands, 800), 800,
      "an island within the token must not consume depth or create spare depth for a distant island");
    islands.distance = 5;
    assert.equal(regionLimit({ x: 0, y: 0, data: { externalRadius: 50 } }, 1, 0, islands, 800), 205);
  }
  const opaque = { mode: "blocked", distance: 0, points, bounds };
  assert.equal(regionLimit({ x: -1, y: 0, data: { externalRadius: 50 } }, 1, 0, opaque, 800), 1);
  assert.equal(regionLimit({ x: 1, y: 0, data: { externalRadius: 50 } }, 1, 0, opaque, 800), 0);
});

test("source and region obstructions share entry depth, unit conversion and disabled-area cleanup", () => {
  const previous = globalThis.canvas;
  const points = [0, -1000, 1000, -1000, 1000, 1000, 0, 1000];
  const source = { uuid: "fog-source", flags: { "pf1-vision": { config: {
    kind: "obstruction", obstruction: { category: "fog", mode: "obscured", distance: 5 },
  } } } };
  const behavior = { uuid: "fog-region", type: "pf1-vision.globalIllumination", disabled: false,
    system: { kind: "obstruction", category: "fog", obstructionMode: "obscured", distance: 5 } };
  const scene = { grid: { size: 100, distance: 5 }, lights: [source], tokens: [], tiles: [], templates: [],
    regions: [{ behaviors: [behavior], polygonTree: [{ polygon: { points } }] }] };
  globalThis.canvas = { scene, dimensions: { size: 100, distance: 5 } };
  try {
    const model = new ObstructionScene(() => points);
    const areas = model.get();
    assert.equal(areas.length, 2);
    for (const area of areas) {
      assert.equal(area.distance, 100);
      for (const radius of [50, 100, 150, 200, 250]) {
        const viewer = { x: -1, y: 0, data: { externalRadius: radius } };
        assert.equal(regionLimit(viewer, 1, 0, area, 800), radius + 100);
      }
    }
    behavior.disabled = true;
    model.invalidate();
    assert.deepEqual(model.get().map(area => area.id), ["fog-source"]);
    source.hidden = true;
    model.invalidate();
    assert.equal(model.get().length, 0);
    behavior.disabled = false;
    model.invalidate();
    assert.deepEqual(model.get().map(area => area.id), ["fog-region"]);
  } finally { globalThis.canvas = previous; }
});

