import { ID, LIGHTING, VISION, configOf, isObstruction, normalize } from "./config.mjs";
import { boundsOf } from "./geometry.mjs";
import { regionObstructions } from "./regions.mjs";

function* effects(doc) {
  const seen = new Set();
  for (const key of [ID, VISION, LIGHTING]) {
    for (const record of doc.flags?.[key]?.effects ?? []) {
      if (record.config?.kind !== "obstruction" || seen.has(record.id)) continue;
      seen.add(record.id);
      yield record;
    }
  }
}

export function carriesObstruction(doc) {
  if (isObstruction(doc)) return true;
  const flags = doc?.flags;
  if (!flags?.[ID]?.effects && !flags?.[LIGHTING]?.effects && !flags?.[VISION]?.effects) return false;
  return !effects(doc).next().done;
}

export class ObstructionScene {
  constructor(shapeFor = nativeShape) {
    this.shapeFor = shapeFor;
    this.regions = null;
    this.version = 0;
    this.hasCarried = this.hasExpiring = this.hasAnimated = false;
    this.owners = new WeakSet();
    this.shapes = new WeakMap();
  }

  invalidate(doc) {
    if (doc) this.shapes.delete(doc);
    else this.shapes = new WeakMap();
    this.regions = null;
    this.version++;
  }

  get() {
    if (this.regions) return this.regions;
    if (!canvas?.scene) return [];
    this.owners = new WeakSet();
    this.hasExpiring = false;
    this.regions = this.build(canvas.scene);
    this.hasRestrictions = this.regions.some(area => area.mode !== "clear");
    return this.regions;
  }

  build(scene) {
    const areas = [];
    this.hasCarried = false;
    this.hasAnimated = false;
    const scale = (canvas.dimensions?.size ?? scene.grid.size) / (canvas.dimensions?.distance ?? scene.grid.distance);
    const addArea = area => {
      areas.push({ ...area, depth: area.distance, rings: area.rings ?? [area.points],
        distance: area.distance * scale * (area.mode === "reduced" ? area.visibility / 100 : 1) });
    };
    const add = (doc, id, canvasSource = true) => {
      if (doc.hidden || !isObstruction(doc)) return;
      let points = this.shapes.get(doc);
      if (!points) {
        points = this.shapeFor(doc);
        if (points && canvasSource) this.shapes.set(doc, points);
      }
      if (!points || points.length < 6) return;
      if (canvasSource && (doc.config ?? doc.light)?.animation?.type) this.hasAnimated = true;
      const settings = normalize(configOf(doc).obstruction);
      addArea({ ...settings, id, points, bounds: boundsOf(points) });
    };
    for (const doc of scene.lights ?? []) {
      if (isObstruction(doc)) this.owners.add(doc);
      add(doc, doc.uuid);
    }
    for (const doc of scene.tokens ?? []) add(doc, doc.uuid);
    for (const area of regionObstructions(scene)) {
      addArea(area);
    }
    for (const collection of [scene.tokens, scene.tiles, scene.regions]) {
      for (const anchor of collection ?? []) {
        if (!carriesObstruction(anchor)) continue;
        this.owners.add(anchor);
        if (anchor.hidden) continue;
        if (anchor.documentName === "Token") this.hasCarried = true;
        for (const record of effects(anchor)) {
          if (record.expires != null) this.hasExpiring = true;
          if (record.expires != null && record.expires <= game.time.worldTime) continue;
          // Core migrates templates into Regions and retains their flags. A
          // template's origin is now on its first shape, not on the document.
          const shape = anchor.documentName === "Region" ? regionOrigin(anchor) : null;
          const point = shape ?? anchorPoint(anchor);
          if (record.light?.animation?.type && anchor.flags?.[LIGHTING]?.effects?.includes(record))
            this.hasAnimated = true;
          const doc = new CONFIG.AmbientLight.documentClass({
            _id: record.docId, x: Math.round(point.x), y: Math.round(point.y),
            elevation: anchor.documentName === "Region"
              ? (Number.isFinite(anchor.elevation?.bottom) ? anchor.elevation.bottom : canvas.level?.elevation?.bottom ?? 0)
              : anchor.elevation ?? 0,
            levels: anchor.documentName === "Token" && anchor.level ? [anchor.level] : [...(anchor.levels ?? [])],
            rotation: shape?.rotation ?? anchor.rotation ?? 0,
            walls: true, vision: false, hidden: false,
            config: { ...record.light, negative: false }, flags: { [ID]: { config: record.config } },
          }, { parent: scene });
          add(doc, `${anchor.uuid}:${record.id}`, false);
        }
      }
    }
    return areas;
  }
}

function regionOrigin(anchor) {
  return anchor.shapes?.find(s => Number.isFinite(s.x) && Number.isFinite(s.y));
}

function anchorPoint(anchor) {
  if (anchor.documentName === "Region") {
    const bounds = anchor.bounds;
    return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  }
  return anchor.object?.center ?? {
    x: anchor.x + (anchor.documentName === "Token" ? anchor.width * canvas.grid.size / 2 : 0),
    y: anchor.y + (anchor.documentName === "Token" ? anchor.height * canvas.grid.size / 2 : 0),
  };
}

/** A detached sweep also works before the placeable has been drawn and for attached areas. */
export function nativeShape(doc) {
  if (doc.documentName === "Token" && !doc.object) return null;
  const range = (doc.config ?? doc.light)?.darkness;
  const darkness = canvas.environment?.darknessLevel ?? 0;
  if (darkness < (range?.min ?? 0) || darkness > (range?.max ?? 1)) return null;
  const object = doc.object ?? new CONFIG.AmbientLight.objectClass(doc);
  const data = object._getLightSourceData();
  if (data.disabled || Math.max(data.dim ?? 0, data.bright ?? 0) <= 0) return null;
  // Reuse the current native sweep whenever it matches this document. A token
  // in motion can publish its new position before its source catches up.
  const live = doc.documentName === "Token" ? object.light : object.lightSource;
  if (live?.isObstruction && live.attached && !live.data.disabled && live.shape?.points?.length
    && live.x === Math.round(data.x) && live.y === Math.round(data.y)
    && ["dim", "bright", "walls", "angle", "rotation", "elevation", "level", "externalRadius"]
      .every(k => (live.data[k] ?? 0) === (data[k] ?? 0))) return live.shape.points.slice();
  const source = new CONFIG.Canvas.lightSourceClass({ object, sourceId: `obstruction-geometry:${doc.id}` });
  try {
    source.initialize(data);
    return source.shape?.points?.slice() ?? null;
  } finally {
    // This source is never added to the canvas collections.
    source.destroy();
  }
}
