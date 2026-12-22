// Native source polygons use integer scale 100. Distances below are canvas pixels.
export const SCALE = 100;
const EPSILON = 0.01;

/** Region elevation bounds are inclusive, in scene units, as in RegionDocument.testPoint. */
export function withinElevation(area, elevation = 0) {
  return (area.elevation?.bottom ?? -Infinity) <= elevation && elevation <= (area.elevation?.top ?? Infinity);
}

export function pathOf(points) {
  const path = [];
  for (let i = 0; i < points.length; i += 2) path.push({ X: Math.round(points[i] * SCALE), Y: Math.round(points[i + 1] * SCALE) });
  return path;
}

function segmentDistanceSquared(p, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const size = dx * dx + dy * dy;
  const t = size ? Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / size)) : 0;
  return (p.x - ax - t * dx) ** 2 + (p.y - ay - t * dy) ** 2;
}

export function contains(points, p) {
  let inside = false;
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    const ax = points[j], ay = points[j + 1], bx = points[i], by = points[i + 1];
    if (segmentDistanceSquared(p, ax, ay, bx, by) <= EPSILON ** 2) return true;
    if ((ay > p.y) !== (by > p.y) && p.x < (bx - ax) * (p.y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export function boundsOf(points) {
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (let i = 0; i < points.length; i += 2) {
    bounds.minX = Math.min(bounds.minX, points[i]);
    bounds.maxX = Math.max(bounds.maxX, points[i]);
    bounds.minY = Math.min(bounds.minY, points[i + 1]);
    bounds.maxY = Math.max(bounds.maxY, points[i + 1]);
  }
  return bounds;
}

/** Distance to the point at which a ray exhausts its permitted travel inside one area. */
export function regionLimit(origin, dx, dy, region, maximum) {
  if (region.mode === "clear" || region.distance === Infinity) return maximum;
  const targetX = origin.x + dx * maximum, targetY = origin.y + dy * maximum;
  const b = region.bounds;
  if (Math.max(origin.x, targetX) < b.minX || Math.min(origin.x, targetX) > b.maxX
    || Math.max(origin.y, targetY) < b.minY || Math.min(origin.y, targetY) > b.maxY) return maximum;
  const hits = [];
  let crossings = 0;
  // A native region may have several islands and holes. All rings share one depth budget;
  // even-odd crossings leave the clear holes empty without inventing edges between islands.
  for (const points of region.rings ?? [region.points]) {
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
      const ax = points[j] - origin.x, ay = points[j + 1] - origin.y;
      const bx = points[i] - origin.x, by = points[i + 1] - origin.y;
      const aSide = dx * ay - dy * ax, bSide = dx * by - dy * bx;
      // Half-open crossing rule counts a polygon vertex once and a tangent zero times.
      if ((aSide > 0) === (bSide > 0)) continue;
      const fraction = aSide / (aSide - bSide);
      const t = (ax + (bx - ax) * fraction) * dx + (ay + (by - ay) * fraction) * dy;
      if (t > 1e-7) {
        // Distant crossings determine parity but cannot consume this ray's depth.
        crossings++;
        if (t <= maximum) hits.push(t);
      }
    }
  }
  hits.sort((a, b) => a - b);
  // Crossing parity at +infinity is outside, including when origin lies exactly on a boundary.
  let inside = crossings % 2 === 1;
  let previous = 0;
  // Charge only the part of each obscured segment beyond the token's outer
  // edge, including while its footprint crosses an area before its center.
  // Opaque areas still block sight at their first boundary.
  const padding = region.mode !== "blocked"
    ? Math.max(0, Number(origin.data?.externalRadius) || 0) : 0;
  let remaining = region.mode === "blocked" ? 0 : region.distance;
  for (let i = 0; i <= hits.length; i++) {
    const end = i < hits.length ? hits[i] : Infinity;
    const stop = Math.min(maximum, end);
    if (inside) {
      const start = Math.max(previous, padding);
      const travel = Math.max(0, stop - start);
      if (travel > remaining + 1e-7) {
        const limit = start + remaining;
        return Math.min(maximum, Math.max(limit, region.sightRange ?? 0));
      }
      remaining -= travel;
    }
    if (end >= maximum) break;
    previous = end;
    inside = !inside;
  }
  return maximum;
}

export function rayBlocked(origin, target, regions, ignored = null) {
  const distance = Math.hypot(target.x - origin.x, target.y - origin.y);
  if (distance <= 1e-7) return false;
  const dx = (target.x - origin.x) / distance, dy = (target.y - origin.y) / distance;
  for (const region of regions) {
    if (ignored?.has(region.category)) continue;
    if (regionLimit(origin, dx, dy, region, distance) < distance - 1e-7) return true;
  }
  return false;
}

/**
 * Source geometry uses the same ray limits as detection. Vertex rays preserve silhouettes;
 * adaptive subdivision follows the curved visibility boundary to 0.2 canvas pixels.
 * No ray sampling or polygon construction happens in the per-target detection path.
 */
export function reachPolygon(origin, regions, reach, { ignored = new Set(), minimum = 0 } = {}) {
  const relevant = regions.filter(r => r.mode !== "clear" && r.distance !== Infinity && !ignored.has(r.category)
    && (!r.bounds || !(r.bounds.maxX < origin.x - reach || r.bounds.minX > origin.x + reach
      || r.bounds.maxY < origin.y - reach || r.bounds.minY > origin.y + reach)));
  if (!relevant.length) return null;
  const TAU = Math.PI * 2;
  const angles = new Set();
  // Also seeds intervals in which the permitted fog depth creates a new silhouette.
  for (let i = 0; i < 32; i++) angles.add(i * TAU / 32);
  for (const region of relevant) {
    for (let i = 0; i < region.points.length; i += 2) {
      const angle = Math.atan2(region.points[i + 1] - origin.y, region.points[i] - origin.x);
      // Opaque edges jump at their vertices. Fog's depth boundary is continuous there.
      const offsets = region.mode === "blocked" || region.distance === 0 ? [-1e-7, 0, 1e-7] : [0];
      for (const offset of offsets) angles.add((angle + offset + TAU) % TAU);
    }
  }
  const at = angle => {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    let distance = reach / Math.max(Math.abs(dx), Math.abs(dy));
    for (const region of relevant) distance = Math.min(distance, regionLimit(origin, dx, dy, region, distance));
    distance = Math.max(distance, minimum);
    return { x: origin.x + distance * dx, y: origin.y + distance * dy, distance };
  };
  const points = [];
  const subdivide = (a, p, b, q, depth = 0) => {
    const mid = (a + b) / 2, m = at(mid);
    const jump = Math.abs(p.distance - q.distance) > Math.max(1, Math.min(p.distance, q.distance) / 4);
    if (depth < 20 && (b - a) * reach > 0.01
      && (jump || segmentDistanceSquared(m, p.x, p.y, q.x, q.y) > 0.04)) {
      subdivide(a, p, mid, m, depth + 1);
      subdivide(mid, m, b, q, depth + 1);
    } else points.push(p.x, p.y);
  };
  const sorted = [...angles].sort((a, b) => a - b);
  const vertices = sorted.map(at);
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i], b = sorted[(i + 1) % sorted.length] + (i === sorted.length - 1 ? TAU : 0);
    subdivide(a, vertices[i], b, vertices[(i + 1) % sorted.length]);
  }
  return points.every((v, i) => Math.abs(v - (i % 2 ? origin.y : origin.x)) < 1e-7) ? [] : points;
}
