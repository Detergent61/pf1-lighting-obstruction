import { LIGHTING } from "./config.mjs";

const isSightless = actor => actor?.flags?.[LIGHTING]?.sightless === true;

/** Inputs that can change a viewer's ranges without moving its vision source. */
export function visibilityRangeKey(source) {
  const doc = source.object?.document;
  const senses = source.object?.actor?.system?.traits?.senses ?? {};
  const light = doc?.detectionModes?.lightPerception;
  return `${isSightless(source.object?.actor)}:${senses.sid === true}:${senses.tr?.total ?? 0}`
    + `:${senses.dv?.total ?? 0}:${senses.bs?.total ?? 0}`
    + `:${doc?._source?.sight?.range ?? doc?.sight?.range ?? 0}`
    + `:${light?.enabled ?? "none"}:${light?.range ?? "unlimited"}`
    + `:${doc?.flags?.pf1?.customVisionRules === true}:${globalThis.pf1?.settings?.vision === false}`
    + `:${globalThis.pf1?.settings?.distance?.metric === true}`
    + `:${source.data?.externalRadius ?? 0}`
    + `:${canvas.dimensions.size}:${canvas.dimensions.distance}`;
}

/** Ranges are actual visibility distances, before native token-size padding. */
export function visibilityRanges(source) {
  const doc = source.object?.document;
  const actor = source.object?.actor;
  const senses = actor?.system?.traits?.senses ?? {};
  const visual = !isSightless(actor);
  const scale = canvas.dimensions.size / canvas.dimensions.distance;
  const scenePixels = range => range === Infinity ? Infinity : Math.max(0, Number(range) || 0) * scale;
  const feetPixels = range => range === Infinity ? Infinity : scenePixels(pf1.utils.convertDistance(range ?? 0)[0]);
  const light = doc?.detectionModes?.lightPerception;
  // Foundry's light perception is unlimited unless an explicit range is set.
  // A source-level null is prepared as Infinity by Foundry.
  const normal = visual ? (light ? (light.enabled ? scenePixels(light.range ?? Infinity) : 0) : Infinity) : 0;
  const supernatural = visual ? (senses.sid === true ? Infinity : feetPixels(senses.tr?.total)) : 0;
  // Read the authored base range: PF1's prepared range may contain nonvisual blindsight.
  const base = visual ? scenePixels(doc?._source?.sight?.range ?? doc?.sight?.range ?? 0) : 0;
  const custom = doc?.flags?.pf1?.customVisionRules === true || globalThis.pf1?.settings?.vision === false;
  const darkvision = visual && !custom ? feetPixels(senses.dv?.total) : 0;
  const personal = Math.max(base, supernatural, darkvision, feetPixels(senses.bs?.total));
  return { normal, personal, supernatural, darkvision };
}

/** Apply an observer-specific depth to automatic reduced-visibility areas. */
export function resolveVisibility(regions, baseline) {
  return regions.map(region => {
    if (region.mode !== "reduced") return region;
    const distance = region.baseline === "automatic"
      ? region.visibility === 0 ? 0 : baseline * region.visibility / 100
      : region.distance;
    return region.baseline === "automatic" ? { ...region, distance } : region;
  });
}
