import { isObstruction } from "./config.mjs";

const INSTALLED = Symbol("obstructionSource");

// Let Foundry sweep walls, cones and levels for the area. Neither Foundry nor
// Lighting should register it as an emitter, reveal source or spell boundary.
export function installAreaSource() {
  const Base = CONFIG.Canvas.lightSourceClass;
  if (Base[INSTALLED]) return;
  CONFIG.Canvas.lightSourceClass = class AreaSource extends Base {
    static [INSTALLED] = true;

    _initialize(data) {
      this.isObstruction = isObstruction(this.object?.document);
      super._initialize(data);
      if (this.isObstruction) {
        this.data.priority = 0;
        this.data.vision = false;
      }
    }

    get active() {
      return !this.isObstruction && super.active;
    }

    get requiresEdges() {
      return !this.isObstruction && super.requiresEdges;
    }

    _getPolygonConfiguration() {
      if (!this.isObstruction) return super._getPolygonConfiguration();
      this.suppression.darkness = false;
      const config = super._getPolygonConfiguration();
      config.edgeTypes = { ...config.edgeTypes, source: false };
      return config;
    }

    get isAnimated() {
      if (!this.isObstruction) return super.isAnimated;
      return !!(super.active && this.data.animation?.type && this.coloration?.visible);
    }

    drawObstruction() {
      if (!this.isObstruction || !super.active || !this.data.animation?.type) return null;
      const layer = this.layers.coloration;
      if (!layer?.mesh) return null;
      this._refresh();
      layer.active = layer.shader?.isRequired !== false;
      try {
        return this._drawMesh("coloration");
      } finally {
        layer.active = false;
      }
    }
  };
}

export function installPlaceables() {
  for (const type of ["Token", "AmbientLight"]) {
    const Base = CONFIG[type].objectClass;
    CONFIG[type].objectClass = class extends Base {
      getRadius(dim, bright) {
        if (isObstruction(this.document)) return { dim, bright };
        return super.getRadius(dim, bright);
      }

      initializeLightSource(options) {
        const previous = type === "Token" ? this.light : this.lightSource;
        if (!options?.deleted && previous && !!previous.isObstruction !== isObstruction(this.document)) {
          // A reused ordinary light can retain Lighting's clip, shader levels
          // and hidden state. Let core retire it exactly as on a type change.
          super.initializeLightSource({ deleted: true });
        }
        return super.initializeLightSource(options);
      }
    };
  }
}

export function drawAnimations(effects) {
  for (const source of effects.lightSources) {
    if (!source.isObstruction) continue;
    const mesh = source.drawObstruction();
    if (!mesh) continue;
    effects.coloration.addChild(mesh);
    effects.coloration.visible = true;
  }
}
