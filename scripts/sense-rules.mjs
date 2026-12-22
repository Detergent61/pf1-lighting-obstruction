import { ID, VISION, CATEGORIES, ignoredCategories } from "./config.mjs";

export const SENSE_KEY = "obstruction";
export const SENSE_PATH = `system.traits.senses.${SENSE_KEY}`;
export const ITEM_SENSE_PATH = `flags.${ID}.sight`;
export const ORIGINS = Object.freeze({ any: "Mundane and magical", mundane: "Mundane only", magical: "Magical only", own: "Magic from a specific creator" });
export const BENEFITS = Object.freeze({ ignore: "Ignore completely", range: "Ignore within sight range", depth: "See at least this deep", multiply: "Multiply visibility depth" });

const LEGACY_LABELS = Object.freeze({
  "Fog Vision (silver dragon)": "Fog Vision", "Mist Vision (cloud dragon)": "Mist Vision",
  "Water Sight (waves oracle / shaman)": "Water Sight", "Windsight (kineticist)": "Windsight",
  "Smokesight (smoke wizard)": "Smokesight", "Stormwalker (10th-level benefit)": "Stormwalker",
  "Hunter's Eye (fog / mist target)": "Hunter's Eye", "Imported obstruction sight": "Obstruction sight",
  "Murksight: mundane weather": "Murksight", "Murksight: magical weather": "Murksight", "Murksight: murky water": "Murksight",
  "Smokesight: mundane areas": "Smokesight", "Smokesight: creator's magic": "Smokesight",
});

export function normalizeRule(rule = {}) {
  const value = Number(rule.value);
  const label = String(rule.label ?? "Obstruction sight");
  return { label: LEGACY_LABELS[label] ?? label, enabled: rule.enabled !== false,
    categories: [...new Set(Array.isArray(rule.categories) ? rule.categories.filter(k => CATEGORIES.includes(k)) : [])],
    origin: Object.hasOwn(ORIGINS, rule.origin) ? rule.origin : "any",
    // Keep the retired value inert when reading an older actor; never turn it into a bypass.
    benefit: rule.benefit === "notes" ? "notes" : Object.hasOwn(BENEFITS, rule.benefit) ? rule.benefit : "ignore",
    value: Number.isFinite(value) && value >= 0 ? value : 0,
    creator: String(rule.creator ?? ""), targetOnly: rule.targetOnly === true, target: String(rule.target ?? "") };
}

export function itemGrant(item) {
  return item?.flags?.[ID]?.sight ?? item?.flags?.[VISION]?.sight;
}

export function itemSenseOf(item) {
  return normalizeSense(itemGrant(item));
}

function normalizeSense(saved) {
  return { enabled: saved?.enabled === true, rules: (saved?.rules ?? []).filter(r => r.benefit !== "notes").map(normalizeRule) };
}

/** Only inherent senses are edited on the actor; item grants must never be saved here. */
export function baseSenseOf(actor) {
  const senses = actor?.system?.traits?.senses ?? {};
  const saved = senses[SENSE_KEY];
  if (saved) return normalizeSense(saved);
  const categories = [...ignoredCategories(senses.custom)];
  return { enabled: categories.length > 0, rules: categories.length ? [normalizeRule({ label: "Imported obstruction sight", categories })] : [] };
}

/** PF1's own active state handles buffs, disabled features, equipment and containers. */
export function senseOf(actor) {
  const base = baseSenseOf(actor);
  const granted = [];
  for (const item of actor?.items ?? []) {
    if (!itemGrant(item)?.enabled || !item.isActive) continue;
    granted.push(...itemSenseOf(item).rules.filter(rule => rule.enabled && rule.categories.length));
  }
  return granted.length ? { enabled: true, rules: [...(base.enabled ? base.rules : []), ...granted] } : base;
}

export function actorIdentities(actor) {
  return new Set([actor?.uuid, actor?.id ? `Actor.${actor.id}` : null].filter(Boolean));
}

export function ruleApplies(rule, region, actor) {
  return rule.enabled && rule.categories.includes(region.category)
    && (rule.origin !== "mundane" || !region.magical)
    && (rule.origin !== "magical" || region.magical)
    && (rule.origin !== "own" || (region.magical && region.creator
      && (rule.creator ? rule.creator === region.creator : actorIdentities(actor).has(region.creator))));
}

/** Match the same token, actor and synthetic-actor aliases without allocating a Set. */
export function ruleMatchesTarget(rule, target) {
  if (!rule.targetOnly) return true;
  if (!rule.target || !target) return false;
  const doc = target.document ?? target;
  const actor = target.actor ?? doc.actor;
  return rule.target === doc.uuid || rule.target === target.actor?.uuid || rule.target === doc.actor?.uuid
    || (!!actor?.id && rule.target === `Actor.${actor.id}`);
}

/** Resolve once per observer/scene generation, outside the per-point detection loop. */
export function applySenseRules(regions, sense, actor, pixelsPerFoot, target = null) {
  if (!sense.enabled) return regions;
  const rules = sense.rules.filter(rule => rule.enabled && rule.benefit !== "notes"
    && ruleMatchesTarget(rule, target));
  if (!rules.length) return regions;
  return regions.map(region => {
    let depth = region.mode === "blocked" ? 0 : region.distance;
    let multiplier = 1, range = 0, ignore = false;
    for (const rule of rules) {
      if (!ruleApplies(rule, region, actor)) continue;
      if (rule.benefit === "ignore") { ignore = true; break; }
      if (rule.benefit === "range") range = Math.max(range, rule.value * pixelsPerFoot);
      if (rule.benefit === "depth") depth = Math.max(depth, rule.value * pixelsPerFoot);
      if (rule.benefit === "multiply") multiplier = Math.max(multiplier, rule.value);
    }
    // Benefits use the best applicable result; separate abilities do not multiply one another.
    const distance = Math.max(depth, (region.mode === "blocked" ? 0 : region.distance) * multiplier);
    return ignore ? null : { ...region, distance, sightRange: range,
      mode: region.mode === "blocked" && distance > 0 ? "obscured" : region.mode };
  }).filter(Boolean);
}
