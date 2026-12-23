import { CATEGORY_LABELS, MODES, BASELINES, DEFAULTS, FLAG, LIGHTING, ID, configOf, normalize } from "./config.mjs";
import { escape, options, actorChoices } from "./form-utils.mjs";
import { table } from "./presets.mjs";

const SYNC = Symbol("obstructionControls");

export function injectControls(app, element, prefix) {
  const root = element instanceof HTMLElement ? element : element?.[0];
  const host = root?.querySelector(".pf1-lighting-config");
  if (!host) return;
  if (host[SYNC]) return host[SYNC]();
  const field = name => root.querySelector(`[name="${name}"]`);
  const type = host.querySelector(`select[data-drives="${prefix}.negative"]`);
  const upstream = field(`flags.${LIGHTING}.config.preset`);
  const negative = field(`${prefix}.negative`);
  const bright = field(`${prefix}.bright`);
  const dim = field(`${prefix}.dim`);
  if (!type || !upstream || !negative || !bright || !dim) return;
  const doc = app._preview ?? app.token ?? app.document;
  const config = configOf(doc);
  const value = normalize({ ...(config.obstruction ? {} : DEFAULTS),
    distance: pf1.utils.convertDistance(5)[0], ...config.obstruction });
  const editable = app.isEditable !== false;
  const presets = table();
  let active = config.kind === "obstruction";
  let hasSaved = active || !!doc?.flags?.[ID]?.config;
  let previousBright = active ? "0" : bright.value;

  // One combined selector, but Lighting only receives keys in its own table.
  // Delegate ordinary choices to its original change handler, including previews.
  const picker = upstream.cloneNode(true);
  picker.removeAttribute("name");
  picker.removeAttribute("id");
  picker.setAttribute("aria-label", "Preset");
  picker.dataset.areaPicker = "";
  const illumination = document.createElement("optgroup");
  illumination.label = "Illumination";
  for (const option of [...picker.options]) {
    if (option.value !== "custom") illumination.append(option);
  }
  picker.append(illumination);
  const group = document.createElement("optgroup");
  group.label = "Obstructions";
  for (const [key, preset] of Object.entries(presets)) group.append(new Option(preset.label, "area:" + key));
  picker.append(group);
  picker.disabled = type.disabled = !editable;
  upstream.hidden = true;
  upstream.before(picker);
  type.insertAdjacentHTML("beforeend", '<option value="obstruction">Obstruction</option>');
  host.insertAdjacentHTML("beforeend", `<input type="hidden" name="${FLAG}.kind">
    <input type="hidden" name="${FLAG}.preset">
    <div class="pf1-obstruction-controls">
    <div class="form-group"><label>Tooltip name</label><div class="form-fields"><input type="text" name="${FLAG}.obstruction.name" value="${escape(value.name)}" placeholder="${escape(CATEGORY_LABELS[value.category])}"></div></div>
    <div class="form-group"><label>Obstruction kind</label><div class="form-fields">
      <select name="${FLAG}.obstruction.category">${options(CATEGORY_LABELS, value.category)}</select>
    </div></div>
    <div class="form-group"><label>Vision</label><div class="form-fields">
      <select name="${FLAG}.obstruction.mode">${options(MODES, value.mode)}</select>
    </div></div>
    <div class="form-group" data-obstruction-baseline><label>Normal visibility</label><div class="form-fields">
      <select name="${FLAG}.obstruction.baseline">${options(BASELINES, value.baseline)}</select>
    </div><p class="hint">Automatic uses the observer's sight in the available light. Darkvision 60 ft at 25% allows 15 ft through the area; unlimited sight in sufficient light stays unlimited. Manual supplies a fixed baseline.</p></div>
    <div class="form-group" data-obstruction-distance><label>Visibility depth</label><div class="form-fields">
      <input type="number" name="${FLAG}.obstruction.distance" value="${value.distance}" min="0" step="any" data-dtype="Number">
      <span>${escape(canvas?.scene?.grid?.units ?? "ft")}</span>
    </div><p class="hint">Measured along the line of sight from where it enters the area, or from the token’s outer edge while entering or inside. Clear space does not consume this distance.</p></div>
    <div class="form-group" data-obstruction-visibility><label>Visibility retained (%)</label><div class="form-fields"><input type="number" name="${FLAG}.obstruction.visibility" value="${value.visibility}" min="0" max="100" step="any" data-dtype="Number"></div><p class="hint">The retained fraction becomes the distance you can see through the area. Rain retains 50%; severe storms retain 25%. The creature's total sight range still applies.</p></div>
    <div class="form-group"><label>Obstruction radius</label><div class="form-fields" data-obstruction-radius><span>${escape(canvas?.scene?.grid?.units ?? "ft")}</span></div></div>
    <p class="hint">Choose a visual effect in the Animation tab, such as Fog or Smoke Patch. Set its color and a nonzero Color Intensity in Basic Configuration. The animation follows the area's shape without providing illumination.</p>
    <div class="form-group"><label>Magical obstruction</label><div class="form-fields"><input type="checkbox" name="${FLAG}.obstruction.magical"${value.magical ? " checked" : ""}></div><p class="hint">Used by senses that distinguish magical from mundane effects. This gives the obstruction no spell level.</p></div>
    <div class="form-group" data-obstruction-creator><label>Creator</label><div class="form-fields"><select name="${FLAG}.obstruction.creator">${options(actorChoices(value.creator), value.creator)}</select></div><p class="hint">For abilities that see through a particular creature's magical effects.</p></div>
    <div class="form-group"><label>Rules notes</label><div class="form-fields"><textarea name="${FLAG}.obstruction.notes" rows="3">${escape(value.notes)}</textarea></div><p class="hint">Shown to players in the light-level tooltip. Use {depth} for the current visibility depth.</p></div>
    <p class="hint">Actor Senses → Obstruction sight selects bypasses. Perception penalties and attack miss chances are handled separately.</p>
  </div>`);
  const kind = field(FLAG + ".kind");
  const key = field(FLAG + ".preset");
  const controls = host.querySelector(".pf1-obstruction-controls");
  const areaField = name => field(FLAG + ".obstruction." + name);
  const radius = controls.querySelector("[data-obstruction-radius]");
  key.value = active && Object.hasOwn(presets, config.preset) ? config.preset : "custom";

  function sync() {
    host.classList.toggle("pf1-is-obstruction", active);
    controls.hidden = !active;
    kind.value = active ? "obstruction" : "off";
    kind.disabled = !editable || (!active && !hasSaved);
    key.disabled = !editable || !active;
    if (active) {
      type.value = "obstruction";
      upstream.value = "custom";
      negative.checked = false;
      bright.value = "0";
      if (dim.parentElement !== radius) radius.prepend(dim);
    }
    picker.value = active && key.value !== "custom" ? "area:" + key.value : upstream.value;
    for (const input of controls.querySelectorAll("input,select,textarea")) input.disabled = !active || !editable;
    dim.disabled = !editable;
    const mode = areaField("mode").value;
    controls.querySelector("[data-obstruction-baseline]").hidden = mode !== "reduced";
    const depth = controls.querySelector("[data-obstruction-distance]");
    depth.hidden = ["blocked", "clear"].includes(mode)
      || (mode === "reduced" && areaField("baseline").value === "automatic");
    depth.querySelector("label").textContent = mode === "reduced" ? "Normal visibility depth" : "Visibility depth";
    controls.querySelector("[data-obstruction-visibility]").hidden = mode !== "reduced";
    controls.querySelector("[data-obstruction-creator]").hidden = !areaField("magical").checked;
  }
  host[SYNC] = sync;

  function switchArea(next) {
    hasSaved ||= next;
    if (!active && next) previousBright = bright.value;
    if (active && !next) bright.value = previousBright;
    active = next;
    key.value = upstream.value = "custom";
  }

  function applyArea(id) {
    const preset = presets[id];
    switchArea(true);
    key.value = id;
    // Color pickers can emit changes from their setters. Preview once when the
    // native fields and the full obstruction rule are ready together.
    const pause = e => e.stopImmediatePropagation();
    root.addEventListener("input", pause, true);
    root.addEventListener("change", pause, true);
    try {
      const set = (name, value) => {
        const input = field(name);
        if (!input) return;
        if (input.type === "checkbox") input.checked = value === true;
        else input.value = value ?? "";
      };
      for (const [name, value] of Object.entries(normalize(preset.config.obstruction))) {
        set(FLAG + ".obstruction." + name, value);
      }
      for (const [name, value] of Object.entries(preset.light ?? {})) {
        if (name === "animation") {
          for (const [part, data] of Object.entries(value ?? {})) set(prefix + ".animation." + part, data);
        } else if (value === null || typeof value !== "object") set(prefix + "." + name, value);
      }
      if (prefix === "config") for (const [name, value] of Object.entries(preset.placement ?? {})) set(name, value);
      sync();
    } finally {
      root.removeEventListener("input", pause, true);
      root.removeEventListener("change", pause, true);
    }
    negative.dispatchEvent(new Event("change", { bubbles: true }));
  }

  picker.addEventListener("change", event => {
    event.stopPropagation();
    if (picker.value.startsWith("area:")) return applyArea(picker.value.slice(5));
    const selected = picker.value;
    if (selected !== "custom") switchArea(false);
    key.value = "custom";
    upstream.value = selected;
    upstream.dispatchEvent(new Event("change", { bubbles: true }));
  });
  // The native type driver dispatches a nested change. Set the rule before
  // Lighting handles that event, then restore the area radius after its sync.
  type.addEventListener("change", () => switchArea(type.value === "obstruction"));
  host.addEventListener("change", event => {
    if (event.target.name?.startsWith(FLAG + ".obstruction.")) key.value = "custom";
    sync();
  });
  sync();
}
