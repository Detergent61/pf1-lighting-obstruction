import { ID, CATEGORY_LABELS, MODES, BASELINES, DEFAULTS, normalize } from "./config.mjs";
import { boundsOf } from "./geometry.mjs";
import { options, actorChoices, addAreaPresetControl } from "./form-utils.mjs";
export const BEHAVIOR_TYPE = `${ID}.obstruction`;

/** Passive region settings, independent of the lighting tier. */
export function registerRegionBehavior() {
  const { StringField, NumberField, BooleanField } = foundry.data.fields;
  class ObstructionBehavior extends foundry.data.regionBehaviors.RegionBehaviorType {
    static defineSchema() {
      return {
        name: new StringField({ initial: "", label: "PF1OBSTRUCTION.Name" }),
        category: new StringField({ required: true, blank: false, initial: DEFAULTS.category,
          choices: () => CATEGORY_LABELS,
          label: "PF1OBSTRUCTION.Category", hint: "PF1OBSTRUCTION.CategoryHint" }),
        mode: new StringField({ required: true, blank: false, initial: DEFAULTS.mode,
          choices: () => MODES,
          label: "PF1OBSTRUCTION.Vision" }),
        baseline: new StringField({ required: true, blank: false, initial: "manual", choices: () => BASELINES,
          label: "PF1OBSTRUCTION.Baseline", hint: "PF1OBSTRUCTION.BaselineHint" }),
        distance: new NumberField({ required: true, nullable: false, min: 0,
          initial: () => pf1.utils.convertDistance(DEFAULTS.distance)[0],
          label: "PF1OBSTRUCTION.Distance", hint: "PF1OBSTRUCTION.DistanceHint" }),
        visibility: new NumberField({ required: true, nullable: false, initial: DEFAULTS.visibility, min: 0, max: 100,
          label: "PF1OBSTRUCTION.Visibility", hint: "PF1OBSTRUCTION.VisibilityHint" }),
        magical: new BooleanField({ initial: false, label: "PF1OBSTRUCTION.Magical", hint: "PF1OBSTRUCTION.MagicalHint" }),
        creator: new StringField({ initial: "", label: "PF1OBSTRUCTION.Creator", hint: "PF1OBSTRUCTION.CreatorHint" }),
        notes: new StringField({ initial: "", label: "PF1OBSTRUCTION.Notes", hint: "PF1OBSTRUCTION.NotesHint" }),
      };
    }
  }
  CONFIG.RegionBehavior.dataModels[BEHAVIOR_TYPE] = ObstructionBehavior;
  CONFIG.RegionBehavior.typeIcons[BEHAVIOR_TYPE] = "fa-solid fa-cloud";
}


const LEGACY = "pf1-vision.obstruction";
const ADJUST = "pf1-vision.globalIllumination";

export function isAreaBehavior(behavior) {
  return behavior.type === BEHAVIOR_TYPE || behavior.type === LEGACY
    || (behavior.type === ADJUST && behavior.system?.kind === "obstruction");
}

// Foundry's polygonTree supplies the merged outlines and all holes.
export function* regionObstructions(scene) {
  for (const doc of scene.regions ?? []) {
    if (canvas.level && doc.includedInLevel?.(canvas.level) === false) continue;
    const behaviors = [...doc.behaviors].filter(b => !b.disabled && isAreaBehavior(b));
    if (!behaviors.length) continue;
    const rings = [];
    for (const node of doc.polygonTree ?? []) {
      const nativePoints = node.polygon?.points;
      if (!nativePoints || nativePoints.length < 6) continue;
      const points = Array.from(nativePoints);
      rings.push(points);
    }
    if (!rings.length) continue;
    const points = rings.flat(), bounds = boundsOf(points);
    const elevation = { bottom: doc.elevation?.bottom ?? -Infinity, top: doc.elevation?.top ?? Infinity };
    for (const behavior of behaviors) {
      const settings = behavior.type === ADJUST
        ? { ...behavior.system, mode: behavior.system.obstructionMode } : behavior.system;
      yield { ...normalize(settings), id: behavior.uuid, rings, points, bounds, elevation };
    }
  }
}

/** Shape edits and behavior edits are distinct document hooks in Foundry. */
export function registerRegionHooks(refresh) {
  for (const verb of ["create", "update", "delete"]) {
    Hooks.on(`${verb}Region`, doc => {
      if (doc.parent?.id === canvas?.scene?.id
        && [...doc.behaviors].some(isAreaBehavior)) refresh();
    });
    Hooks.on(`${verb}RegionBehavior`, (doc, changed = {}) => {
      if (doc.parent?.parent?.id === canvas?.scene?.id
        && (isAreaBehavior(doc) || doc.type === ADJUST
          || Object.hasOwn(changed, "type"))) refresh();
    });
  }
}

export function styleRegionBehavior(app, element, presets) {
  if (app.document?.type !== BEHAVIOR_TYPE) return;
  const root = element instanceof HTMLElement ? element : element?.[0];
  if (!root || root.querySelector("[data-area-preset]")) return;
  root.classList.add("pf1-obstruction-region-config");
  for (const name of Object.keys(DEFAULTS)) {
    root.querySelector(`[name="system.${name}"]`)?.closest(".form-group")?.classList.add("pf1-obstruction-field");
  }
  const mode = root.querySelector(`[name="system.mode"]`);
  const distance = root.querySelector('[name="system.distance"]')?.closest(".form-group");
  if (!mode || !distance) return;
  const creator = root.querySelector('input[name="system.creator"]');
  if (creator) {
    const select = document.createElement("select");
    select.name = creator.name; select.id = creator.id; select.disabled = creator.disabled;
    select.innerHTML = options(actorChoices(creator.value), creator.value);
    creator.replaceWith(select);
  }
  const notes = root.querySelector('input[name="system.notes"]');
  if (notes) {
    const textarea = document.createElement("textarea");
    textarea.name = notes.name; textarea.id = notes.id; textarea.disabled = notes.disabled;
    textarea.rows = 3; textarea.value = notes.value;
    notes.replaceWith(textarea);
  }
  // The behavior's schema-generated groups share one parent in Foundry's sheet.
  if (root.querySelector('[name="system.category"]')) addAreaPresetControl(mode.closest(".form-group").parentElement,
    "system", app.isEditable !== false, presets);
  const sync = () => {
    const baseline = root.querySelector('[name="system.baseline"]');
    if (baseline) baseline.closest(".form-group").hidden = mode.value !== "reduced";
    distance.hidden = ["blocked", "clear"].includes(mode.value) || (mode.value === "reduced" && baseline?.value === "automatic");
    const label = distance.querySelector("label");
    if (label) label.textContent = mode.value === "reduced" ? "Normal visibility depth" : game.i18n.localize("PF1OBSTRUCTION.Distance");
    const visibility = root.querySelector('[name="system.visibility"]')?.closest(".form-group");
    if (visibility) visibility.hidden = mode.value !== "reduced";
    const magical = root.querySelector('[name="system.magical"]');
    const creatorRow = root.querySelector('[name="system.creator"]')?.closest(".form-group");
    if (creatorRow) creatorRow.hidden = !magical?.checked;
  };
  if (!mode.dataset.obstructionSync) {
    mode.addEventListener("change", sync);
    root.querySelector('[name="system.baseline"]')?.addEventListener("change", sync);
    root.querySelector('[name="system.magical"]')?.addEventListener("change", sync);
    mode.dataset.obstructionSync = "true";
  }
  sync();
}
