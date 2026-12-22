export const ID = "pf1-lighting-obstruction";
export const LIGHTING = "pf1-lighting";
export const VISION = "pf1-vision";
export const FLAG = `flags.${ID}.config`;
export const PRESET = "pf1Obstruction";
export const CATEGORY_LABELS = Object.freeze({ mist: "Mist", fog: "Fog", smoke: "Smoke", rain: "Rain", sleet: "Sleet", snow: "Snow",
  cloud: "Cloud", vapor: "Vapor", gas: "Gas", steam: "Steam", dust: "Dust", sand: "Sand", ash: "Ash / cinders", spores: "Spores",
  fire: "Fire", murkyWater: "Murky water", clearWater: "Clear water", silt: "Underwater silt", foliage: "Foliage / undergrowth",
  ice: "Ice", heatHaze: "Heat haze", wind: "Wind / storm" });
export const CATEGORIES = Object.freeze(Object.keys(CATEGORY_LABELS));
export const MODES = Object.freeze({ obscured: "Limited visibility depth", blocked: "Blocked completely", reduced: "Reduced visibility", clear: "No sight cutoff" });
export const BASELINES = Object.freeze({ automatic: "Automatic lighting and senses", manual: "Manual visibility depth" });
export const DEFAULTS = Object.freeze({ name: "", category: "fog", mode: "obscured", distance: 5, visibility: 50, baseline: "automatic",
  magical: false, creator: "", notes: "" });

export function configOf(doc) {
  const flags = doc?.flags;
  // Saving a conversion back to an ordinary light must mask any old Vision flag.
  if (flags?.[ID]?.config) return flags[ID].config;
  if (flags?.[VISION]?.config) return flags[VISION].config;
  return flags?.[LIGHTING]?.config ?? {};
}

export function isObstruction(doc) {
  return configOf(doc).kind === "obstruction";
}

export function normalize(config = {}) {
  const distance = Number(config.distance);
  return {
    name: typeof config.name === "string" ? config.name : "",
    category: CATEGORIES.includes(config.category) ? config.category : DEFAULTS.category,
    mode: Object.hasOwn(MODES, config.mode) ? config.mode : DEFAULTS.mode,
    // Areas saved before automatic visibility retain their authored depth.
    baseline: config.baseline === "automatic" ? "automatic" : "manual",
    distance: Number.isFinite(distance) && distance >= 0 ? distance : DEFAULTS.distance,
    visibility: Number.isFinite(Number(config.visibility)) ? Math.max(0, Math.min(100, Number(config.visibility))) : DEFAULTS.visibility,
    magical: config.magical === true,
    creator: typeof config.creator === "string" ? config.creator : "",
    notes: typeof config.notes === "string" ? config.notes : "",
  };
}

/** Only an explicit Ignore clause grants exemptions; unrelated senses remain text. */
export function ignoredCategories(text) {
  const ignored = new Set();
  const pattern = /\bignore\b\s*[:,]?\s*((?:mist|fog|smoke|rain|sleet|snow)\b(?:\s*(?:,\s*|\/\s*|\band\b\s*)(?:mist|fog|smoke|rain|sleet|snow)\b)*)/gi;
  for (const match of String(text ?? "").matchAll(pattern)) {
    for (const category of match[1].toLowerCase().match(/mist|fog|smoke|rain|sleet|snow/g)) ignored.add(category);
  }
  return ignored;
}

export function defaultPreset(distance = 5, radius = 20) {
  return {
    label: "Fog",
    negative: false,
    config: { kind: "obstruction", obstruction: { ...DEFAULTS, distance } },
    light: { bright: 0, dim: radius, angle: 360, color: "#cccccc", alpha: 0.5, attenuation: 0,
      animation: { type: null, speed: 5, intensity: 5, reverse: false } },
    placement: { walls: true, vision: false, rotation: 0 },
  };
}
