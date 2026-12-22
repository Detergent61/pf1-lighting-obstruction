import { ID, LIGHTING, VISION, isObstruction } from "./config.mjs";
import { ObstructionScene, carriesObstruction } from "./scene.mjs";
import { ObstructionVision, installDetection } from "./vision.mjs";
import { installAreaSource, installPlaceables, drawAnimations } from "./sources.mjs";
import { registerRegionBehavior, registerRegionHooks, styleRegionBehavior } from "./regions.mjs";
import { installSenseModels, installSenseEditor, installSenseLabels } from "./senses.mjs";
import { installItemSightEditor } from "./item-senses.mjs";
import { itemGrant } from "./sense-rules.mjs";
import { registerPresets, table } from "./presets.mjs";
import { registerPresetEditor } from "./preset-editor.mjs";
import { injectControls } from "./controls.mjs";
import { ObstructionReadout } from "./readout.mjs";

function fail(message) {
  Hooks.once("ready", () => ui.notifications.error("PF1 Lighting: Obstructions — " + message, { permanent: true }));
}

Hooks.once("init", () => {
  if (game.modules.get(VISION)?.active) return fail("Disable PF1 Vision and reload.");
  if (!game.modules.get(LIGHTING)?.active) return fail("Enable PF1 Lighting 0.3.0 or later.");
  installSenseModels();
  registerPresets();
  registerPresetEditor();
  registerRegionBehavior();
  Hooks.once("setup", setup);
});

function setup() {
  const api = game.modules.get(LIGHTING)?.api;
  if (!api?.withheld?.register || !api.withheld.invalidate || !api.withheld.active?.() || !api.brightnessAt) {
    return fail("PF1 Lighting’s visibility API is unavailable. Check the installed version and reload.");
  }

  const scene = new ObstructionScene();
  const vision = new ObstructionVision(scene, api);
  const readout = new ObstructionReadout(scene);
  vision.register();
  installDetection(vision);
  installSenseLabels();
  installSenseEditor();
  installPlaceables();
  Hooks.on("canvasInit", installAreaSource);
  Hooks.on("renderAmbientLightConfig", (app, html) => injectControls(app, html, "config"));
  Hooks.on("renderTokenApplication", (app, html) => injectControls(app, html, "light"));
  Hooks.on("renderRegionBehaviorConfig", (app, html) => styleRegionBehavior(app, html, table));
  readout.registerHooks();
  registerUpdates(scene, vision, readout);
  game.modules.get(ID).api = Object.freeze({
    obstructionScene: scene,
    blocks: (source, point, target) => vision.blocks(source, point, target),
    presets: table,
  });
  return installItemSightEditor().catch(error => {
    console.error(ID + " | Cannot register the Obstruction Sight item section", error);
    ui.notifications.error("PF1 Lighting: Obstructions could not load PF1 Lighting’s item sheet controls.");
  });
}

const changes = data => Object.keys(foundry.utils.flattenObject(data)).map(key => key.replaceAll("-=", ""));
const touches = (keys, path) => keys.some(k => k === path || k.startsWith(path + ".") || path.startsWith(k + "."));

export function registerUpdates(scene, vision, readout) {
  const withheld = vision.lighting.withheld;
  let wallChanged = false;
  let frame = null;
  let darkness;
  function refresh(doc) {
    scene.invalidate(doc);
    if (!canvas?.ready) return;
    // Lighting coalesces refreshVision. Never rebuild all lighting or re-sweep
    // every observer to change a per-observer mask.
    withheld.invalidate();
    if (frame === null) frame = requestAnimationFrame(() => {
      frame = null;
      readout.update();
    });
  }

  Hooks.on("canvasReady", () => {
    darkness = canvas.environment.darknessLevel;
    refresh();
    scene.get();
  });
  Hooks.on("canvasTearDown", () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    wallChanged = false;
    vision.cache = new WeakMap();
    scene.invalidate();
    scene.hasCarried = scene.hasAnimated = scene.hasExpiring = false;
  });

  registerRegionHooks(() => refresh());
  Hooks.on("lightingRefresh", effects => {
    scene.get();
    if (scene.hasAnimated) drawAnimations(effects);
  });
  Hooks.on("initializeCanvasEnvironment", () => {
    if (!canvas?.ready || darkness === canvas.environment.darknessLevel) return;
    darkness = canvas.environment.darknessLevel;
    refresh();
  });
  Hooks.on("updateScene", (doc, changed) => {
    if (doc === canvas?.scene && ("grid" in changed || "levels" in changed)) refresh();
  });
  Hooks.on("updateWorldTime", () => { if (scene.hasExpiring) refresh(); });
  Hooks.on("initializeLightSources", () => {
    if (!wallChanged) return;
    wallChanged = false;
    refresh();
  });
  const positions = new WeakMap();
  Hooks.on("refreshToken", token => {
    if (!scene.hasCarried || !scene.owners.has(token.document)) return;
    const { x, y } = token.center;
    const key = [x, y, token.document.elevation, token.document.rotation].join(":");
    if (key === positions.get(token)) return;
    positions.set(token, key);
    refresh(token.document);
  });

  for (const verb of ["create", "update", "delete"]) {
    Hooks.on(verb + "Wall", doc => {
      if (doc.parent === canvas?.scene && scene.regions?.length) {
        wallChanged = true;
        scene.invalidate();
      }
    });
    for (const type of ["AmbientLight", "Token", "Tile", "Region"]) {
      Hooks.on(verb + type, (doc, changed) => {
        if (doc.parent !== canvas?.scene) return;
        if (!scene.owners.has(doc) && !carriesObstruction(doc)) return;
        if (verb === "update") {
          const keys = changes(changed);
          if (keys.every(k => /^(name|displayName|displayBars|bar1|bar2|sort)(\.|$)/.test(k))) return;
          // A flag-only conversion may not initialize a token light in core.
          if (type === "Token" && doc.object?.light
            && !!doc.object.light.isObstruction !== isObstruction(doc)) {
            doc.object.initializeLightSource();
            canvas.perception.update({ initializeLighting: true });
          }
        }
        refresh(doc);
      });
    }
    Hooks.on(verb + "Item", (item, changed) => {
      if (!item.actor || !canvas?.ready) return;
      if (!itemGrant(item)) {
        if (verb !== "update" || !changed.flags) return;
        const keys = changes(changed);
        if (![ID, VISION].some(id => touches(keys, "flags." + id + ".sight"))) return;
      }
      refreshObserver(item.actor);
    });
  }
  Hooks.on("updateActor", (actor, changed) => {
    if (!canvas?.ready) return;
    const keys = changes(changed);
    if (["system.traits.senses", "system.changeFlags", "flags." + LIGHTING + ".sightless"]
      .some(path => touches(keys, path))) refreshObserver(actor);
  });

  function refreshObserver(actor) {
    const tokens = actor.getDependentTokens?.({ scenes: [canvas.scene] });
    if (tokens) {
      for (const token of tokens) {
        if (token.object?.vision) vision.cache.delete(token.object.vision);
      }
    } else vision.cache = new WeakMap();
    if (scene.regions?.length) withheld.invalidate();
  }
}
