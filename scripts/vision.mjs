import { ID, LIGHTING } from "./config.mjs";
import { SENSE_KEY, senseOf, applySenseRules, ruleMatchesTarget } from "./sense-rules.mjs";
import { rayBlocked, reachPolygon, withinElevation, pathOf, SCALE } from "./geometry.mjs";
import { visibilityRangeKey, visibilityRanges, resolveVisibility } from "./visibility.mjs";

export class ObstructionVision {
  constructor(scene, lighting) {
    this.scene = scene;
    this.lighting = lighting;
    this.cache = new WeakMap();
  }

  observer(source) {
    const actor = source.object?.actor;
    const doc = source.object?.document;
    const raw = actor?.system?.traits?.senses?.[SENSE_KEY];
    const text = actor?.system?.traits?.senses?.custom ?? "";
    const rangeKey = visibilityRangeKey(source);
    const elevation = source.elevation ?? source.data?.elevation ?? doc?.elevation ?? 0;
    let state = this.cache.get(source);
    const sameObserver = state?.actor === actor && state.doc === doc && state.raw === raw
      && state.text === text && state.rangeKey === rangeKey;
    const unchanged = sameObserver && state.version === this.scene.version && state.elevation === elevation;
    if (!unchanged || state.x !== source.x || state.y !== source.y) {
      // Position and scene changes invalidate geometry. Sight rules and ranges
      // remain valid until the actor, its grants, or its sight data changes.
      const sense = sameObserver ? state.sense : senseOf(actor);
      const ranges = sameObserver ? state.ranges : visibilityRanges(source);
      const pixelsPerFoot = sameObserver ? state.pixelsPerFoot
        : pf1.utils.convertDistance(1)[0] * canvas.dimensions.size / canvas.dimensions.distance;
      // Height changes select a fresh area slice, while ordinary horizontal movement reuses it.
      const areas = unchanged ? state.areas : this.scene.get().filter(area =>
        area.mode !== "clear" && withinElevation(area, elevation));
      const automatic = unchanged ? state.automatic
        : areas.some(region => region.mode === "reduced" && region.baseline === "automatic");
      const targetedRules = sameObserver ? state.targetedRules : sense.enabled
        ? sense.rules.filter(r => r.enabled && r.targetOnly && r.target && r.benefit !== "notes") : [];
      state = { actor, doc, raw, text, x: source.x, y: source.y, version: this.scene.version, sense, pixelsPerFoot, ranges, rangeKey,
        targeted: targetedRules.length > 0, targetedRules,
        automatic, areas, elevation,
        regions: unchanged ? state.regions : new Map(), masks: null };
      this.cache.set(source, state);
    }
    return state;
  }

  regions(state, baseline, target = null) {
    const doc = target?.document ?? target;
    let targets = "";
    if (state.targeted && doc?.uuid) for (let i = 0; i < state.targetedRules.length; i++) {
      if (ruleMatchesTarget(state.targetedRules[i], target)) targets += `${i},`;
    }
    if (!targets) target = null;
    // Tokens affected by the same rules share one result, including untargeted
    // tokens. Cache size follows applicable rule combinations rather than NPC count.
    const key = `${state.automatic ? baseline : "manual"}:${targets}`;
    if (!state.regions.has(key)) {
      state.regions.set(key, applySenseRules(
        resolveVisibility(state.areas, baseline), state.sense, state.actor, state.pixelsPerFoot, target));
    }
    return state.regions.get(key);
  }

  blocks(source, point, target = null) {
    const areas = this.scene.get();
    if (!areas.length || this.scene.hasRestrictions === false) return false;
    const state = this.observer(source);
    if (!state.areas.length) return false;
    let baseline = state.ranges.personal;
    if (state.automatic) {
      // Manual depths already reject distant areas in regionLimit. Only the
      // automatic path needs an earlier check to avoid querying scene lighting.
      const minX = Math.min(source.x, point.x), maxX = Math.max(source.x, point.x);
      const minY = Math.min(source.y, point.y), maxY = Math.max(source.y, point.y);
      let intersects = false;
      for (const area of state.areas) {
        const b = area.bounds;
        if (!b || (b.maxX >= minX && b.minX <= maxX && b.maxY >= minY && b.minY <= maxY)) {
          intersects = true;
          break;
        }
      }
      if (!intersects) return false;
      const tier = this.lighting.brightnessAt({ x: point.x, y: point.y, elevation: point.elevation ?? state.elevation },
        { observer: source.object });
      const { TIER } = this.lighting;
      baseline = tier >= TIER.DIM
        ? state.ranges.normal
        : tier === TIER.DARK && state.ranges.darkvision > 0 ? state.ranges.darkvision : Infinity;
    }
    return rayBlocked(source, point, this.regions(state, baseline, target));
  }

  // Lighting treats an area as unseen for ground painting only if one provider
  // withholds it from both layers. Put the common restriction there. Apply any
  // stricter percentage limit to the relevant layer alone.
  masks(source) {
    if (!this.scene.get().length || !this.scene.hasRestrictions) return null;
    const cached = this.cache.get(source);
    if (cached?.version === this.scene.version && cached.masks?.los === source.los) return cached.masks;
    const state = this.observer(source);
    if (!state.areas.length) return null;
    const masks = state.masks = { los: source.los };
    const bounds = source.los.bounds ?? source.los.getBounds?.();
    if (bounds && !state.areas.some(({ bounds: b }) => !b ||
      (b.maxX >= bounds.x && b.minX <= bounds.x + bounds.width
        && b.maxY >= bounds.y && b.minY <= bounds.y + bounds.height))) return masks;
    const reach = bounds ? Math.max(Math.abs(bounds.x - source.x), Math.abs(bounds.y - source.y),
      Math.abs(bounds.x + bounds.width - source.x), Math.abs(bounds.y + bounds.height - source.y)) + 1
      : canvas.dimensions.maxR * 2;
    const light = state.automatic ? state.ranges.normal : Infinity;
    const sight = state.automatic ? state.ranges.darkvision || Infinity : Infinity;
    const blind = state.actor?.flags?.[LIGHTING]?.sightless
      || state.doc?.hasStatusEffect?.(CONFIG.specialStatusEffects.BLIND);
    const feet = blind ? state.actor?.system?.traits?.senses?.bs?.total : 0;
    const minimum = feet > 0 ? source.object.getLightRadius(pf1.utils.convertDistance(feet)[0]) : 0;
    const common = Math.max(light, sight);
    const cut = (baseline, min) => withheldPolygons(source, this.regions(state, baseline), reach, min);
    masks.both = cut(common, minimum);
    if (light < common || minimum) masks.light = cut(light, 0);
    if (sight < common) masks.sight = cut(sight, minimum);
    return masks;
  }

  register() {
    const { withheld } = this.lighting;
    withheld.register(ID, source => this.masks(source)?.both);
    for (const [name, layer] of [["light", withheld.LAYERS.LIGHT], ["sight", withheld.LAYERS.SIGHT]]) {
      withheld.register(ID + "." + name, source => this.masks(source)?.[name], { layers: [layer] });
    }
  }
}

// reachPolygon returns what is visible. Lighting consumes what is hidden.
// Subtract at its own scale, preserving ring winding for the shared non-zero fill.
// An empty reach (inside opaque fog) must still withhold the whole view.
export function withheldPolygons(source, areas, reach, minimum = 0) {
  const points = reachPolygon(source, areas, reach, { minimum });
  if (points === null) return null;
  const { x, y } = source;
  const box = [x-reach, y-reach, x+reach, y-reach, x+reach, y+reach, x-reach, y+reach];
  if (!points.length) return [new PIXI.Polygon(box)];
  const { Clipper, ClipType, PolyType, PolyFillType } = ClipperLib;
  const clipper = new Clipper();
  clipper.AddPath(pathOf(box), PolyType.ptSubject, true);
  clipper.AddPath(pathOf(points), PolyType.ptClip, true);
  const result = [];
  clipper.Execute(ClipType.ctDifference, result, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
  return result.map(path => new PIXI.Polygon(path.flatMap(p => [p.X / SCALE, p.Y / SCALE])));
}

// The public withheld API is render-only. Layer the same ray check over the
// live sight-mode instances after PF1 Lighting has installed its own tests.
export function installDetection(vision) {
  const { SIGHT } = foundry.canvas.perception.DetectionMode.DETECTION_TYPES;
  for (const mode of Object.values(CONFIG.Canvas.detectionModes)) {
    if (mode.type !== SIGHT) continue;
    const Base = mode.constructor;
    class ObstructionDetection extends Base {
      _testPoint(source, config, target, test) {
        if (!super._testPoint(source, config, target, test)) return false;
        return !vision.blocks(source, test.point, target);
      }
    }
    Object.setPrototypeOf(mode, ObstructionDetection.prototype);
  }
}
