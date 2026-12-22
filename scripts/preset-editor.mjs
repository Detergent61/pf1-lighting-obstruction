import { ID, CATEGORY_LABELS, MODES, BASELINES, DEFAULTS, normalize } from "./config.mjs";
import { escape, options } from "./form-utils.mjs";
import { shippedPresets, table, setTable } from "./presets.mjs";

function row(key, preset) {
  const area = normalize({ ...DEFAULTS, ...preset.config?.obstruction });
  const animations = { "": "None", ...Object.fromEntries(Object.keys(CONFIG.Canvas.lightAnimations ?? {})
    .map(key => [key, key.replaceAll(/([A-Z])/g, " $1")])) };
  return `<details class="pf1-obstruction-preset" data-key="${escape(key)}">
    <summary>${escape(preset.label)}</summary><div class="pf1-obstruction-preset-body">
      <label>Name<input data-field="label" value="${escape(preset.label)}"></label>
      <label>Area radius<input type="number" min="0" step="any" data-field="dim" value="${Number(preset.light?.dim ?? 0)}"></label>
      <label>Beam angle (degrees)<input type="number" min="1" max="360" step="1" data-field="angle" value="${Number(preset.light?.angle ?? 360)}"></label>
      <label>Color (blank for native)<input data-field="color" value="${escape(preset.light?.color ?? "")}" placeholder="#cccccc"></label>
      <label>Color intensity<input type="number" min="0" max="1" step="0.01" data-field="alpha" value="${Number(preset.light?.alpha ?? 0.5)}"></label>
      <label>Animation<select data-field="animation">${options(animations, preset.light?.animation?.type ?? "")}</select></label>
      <label>Animation speed<input type="number" min="0" step="1" data-field="speed" value="${Number(preset.light?.animation?.speed ?? 5)}"></label>
      <label>Animation intensity<input type="number" min="0" step="1" data-field="intensity" value="${Number(preset.light?.animation?.intensity ?? 5)}"></label>
      <label data-area>Kind<select data-field="category">${options(CATEGORY_LABELS, area.category)}</select></label>
      <label data-area>Vision<select data-field="mode">${options(MODES, area.mode)}</select></label>
      <label data-area>Baseline<select data-field="baseline">${options(BASELINES, area.baseline)}</select></label>
      <label data-area>Depth<input type="number" min="0" step="any" data-field="distance" value="${area.distance}"></label>
      <label data-area>Visibility retained (%)<input type="number" min="0" max="100" step="any" data-field="visibility" value="${area.visibility}"></label>
      <label data-area>Magical<input type="checkbox" data-field="magical"${area.magical ? " checked" : ""}></label>
      <label data-area>Rules notes<textarea rows="2" data-field="notes">${escape(area.notes)}</textarea></label>
      <div class="pf1-obstruction-preset-actions"><button type="button" data-action="duplicate">Duplicate</button><button type="button" data-action="delete">Delete</button></div>
    </div></details>`;
}

function read(root, original) {
  const next = {};
  for (const card of root.querySelectorAll(".pf1-obstruction-preset")) {
    const key = card.dataset.key;
    const field = name => card.querySelector(`[data-field="${name}"]`);
    const preset = structuredClone(original[key] ?? shippedPresets()["pf1Obstruction.fog"]);
    preset.label = field("label").value.trim() || "Untitled preset";
    preset.negative = false;
    preset.config ??= {};
    preset.config.kind = "obstruction";
    preset.light ??= {};
    preset.light.bright = 0;
    preset.light.dim = Math.max(0, Number(field("dim").value) || 0);
    preset.light.angle = Math.max(1, Math.min(360, Math.round(Number(field("angle").value) || 360)));
    preset.light.color = field("color").value.trim() || null;
    preset.light.alpha = Math.max(0, Math.min(1, Number(field("alpha").value) || 0));
    preset.light.animation = { ...preset.light.animation,
      type: field("animation").value || null,
      speed: Math.max(0, Number(field("speed").value) || 0),
      intensity: Math.max(0, Number(field("intensity").value) || 0) };
    preset.config.obstruction = normalize({ ...preset.config.obstruction,
      name: preset.label.replace(" (rolled depth)", ""), category: field("category").value,
      mode: field("mode").value, baseline: field("baseline").value,
      distance: Number(field("distance").value), visibility: Number(field("visibility").value),
      magical: field("magical").checked, notes: field("notes").value });
    next[key] = preset;
  }
  return next;
}

export class PresetEditor extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    tag: "form", classes: ["theme-dark", "standard-form", "pf1-obstruction-editor"],
    position: { width: 660, height: 700 }, window: { title: "Obstruction Presets", icon: "fa-solid fa-cloud", resizable: true },
    form: { handler: this._onSave, closeOnSubmit: true },
  };

  async _renderHTML() {
    this.draft ??= table();
    const root = document.createElement("div");
    root.innerHTML = `<p class="hint">Area presets are shared by lights, token lights and Region behaviors. Distances use scene units.</p>
      <div class="pf1-obstruction-preset-list">${Object.entries(this.draft).map(([key, p]) => row(key, p)).join("")}</div>
      <div class="pf1-obstruction-preset-actions"><button type="button" data-action="add">Add preset</button>
      <button type="button" data-action="reset">Restore shipped presets</button></div>
      <footer class="form-footer"><button type="submit" class="button">Save presets</button></footer>`;
    return root;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }

  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element.querySelector(".pf1-obstruction-preset-list")?.parentElement;
    if (!root) return;
    const sync = card => {
      const field = name => card.querySelector(`[data-field="${name}"]`);
      const mode = field("mode").value;
      field("visibility").parentElement.hidden = field("baseline").parentElement.hidden = mode !== "reduced";
      field("distance").parentElement.hidden = ["blocked", "clear"].includes(mode)
        || (mode === "reduced" && field("baseline").value === "automatic");
    };
    for (const card of root.querySelectorAll(".pf1-obstruction-preset")) sync(card);
    root.addEventListener("change", event => {
      const card = event.target.closest(".pf1-obstruction-preset");
      if (card) sync(card);
    });
    root.addEventListener("click", event => {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      event.preventDefault();
      this.draft = read(root, this.draft);
      const action = button.dataset.action;
      const card = button.closest(".pf1-obstruction-preset");
      if (action === "delete") delete this.draft[card.dataset.key];
      else if (action === "add" || action === "duplicate") {
        const original = action === "duplicate" ? this.draft[card.dataset.key] : shippedPresets()["pf1Obstruction.fog"];
        const key = `custom.${foundry.utils.randomID()}`;
        this.draft[key] = structuredClone(original);
        this.draft[key].label = action === "duplicate" ? `${original.label} copy` : "New obstruction";
      } else if (action === "reset") this.draft = shippedPresets();
      this.render({ force: true });
    });
  }

  static async _onSave(_event, form) {
    const next = read(form, this.draft ?? table());
    await setTable(next);
  }
}

export function registerPresetEditor() {
  game.settings.registerMenu(ID, "editPresets", { name: "Obstruction Presets", label: "Configure",
    hint: "Edit area sizes, visibility rules, animations and notes.", icon: "fa-solid fa-cloud", type: PresetEditor, restricted: true });
}
