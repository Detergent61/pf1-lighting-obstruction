import { ID, VISION, DEFAULTS, defaultPreset, normalize } from "./config.mjs";
import { AREA_PRESETS } from "./catalog.mjs";

export const SETTING = "presetTable";
const number = value => globalThis.pf1?.utils?.convertDistance?.(value)?.[0] ?? value;

export function shippedPresets() {
  const table = {};
  for (const [key, area] of Object.entries(AREA_PRESETS)) {
    const preset = defaultPreset(number(5), number(area.radius ?? 20));
    preset.label = area.label;
    preset.config.obstruction = normalize({ ...DEFAULTS, ...area,
      name: area.label.replace(" (rolled depth)", ""), distance: number(area.distance ?? DEFAULTS.distance) });
    table[`pf1Obstruction.${key}`] = preset;
  }
  return table;
}

export function sorted(table) {
  const variantOrder = ["light", "clear", "murky", "moderate", "strong", "heavy", "severe"];
  return Object.fromEntries(Object.entries(table).filter(([key, p]) =>
    !(key === "pf1Obstruction" && p.label === "Obstruction")
  ).sort(([, a], [, b]) => {
    const parse = p => {
      const name = p.label.toLowerCase().replace(/\s*\(rolled depth\)$/, "");
      const [base, suffix] = name.split(/,\s*/, 2);
      const index = variantOrder.indexOf(suffix);
      return { group: index < 0 ? name : base, index, name };
    };
    const x = parse(a), y = parse(b);
    return x.group.localeCompare(y.group, "en") || x.index - y.index || x.name.localeCompare(y.name, "en");
  }));
}


export function registerPresets() {
  game.settings.register(ID, SETTING, {
    name: "Obstruction presets", scope: "world", config: false, type: Object, default: {},
  });
}

export function table() {
  const saved = game.settings.get(ID, SETTING);
  // Empty tables are intentional after deleting all presets. Never edit either parent table.
  if (saved?.areas) return sorted(saved.areas);
  const world = game.settings.storage.get("world");
  const previous = world?.getSetting(`${VISION}.${SETTING}`)?.value;
  if (previous) {
    const entries = Object.entries(previous).filter(([, p]) => p?.config?.kind === "obstruction");
    if (entries.length) return sorted(Object.fromEntries(entries));
  }
  return sorted(shippedPresets());
}

export async function setTable(next) {
  if (!game.user.isGM) return false;
  await game.settings.set(ID, SETTING, { areas: sorted(next) });
  return true;
}
