import { normalize } from "./config.mjs";

export const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const options = (choices, selected) => Object.entries(choices).map(([value, label]) => `<option value="${escape(value)}"${value === String(selected) ? " selected" : ""}>${escape(label)}</option>`).join("");

export function actorChoices(current = "", blank = "Unspecified") {
  const choices = { "": blank };
  for (const actor of game.actors ?? []) choices[actor.uuid] = actor.name;
  for (const token of canvas?.tokens?.placeables ?? []) {
    if (token.actor?.isToken) choices[token.actor.uuid] = `${token.name} (scene token)`;
  }
  if (current && !choices[current]) choices[current] = `Unavailable actor (${current})`;
  return choices;
}

export function targetChoices(current = "") {
  const choices = { "": "Choose a target" };
  for (const token of canvas?.tokens?.placeables ?? []) choices[token.document.uuid] = token.name;
  if (current && !choices[current]) choices[current] = `Unavailable target (${current})`;
  return choices;
}

export function addAreaPresetControl(root, prefix, editable = true, presets = () => ({}), modeKey = "mode") {
  if (root.querySelector("[data-area-preset]")) return;
  const row = document.createElement("div");
  row.className = "form-group pf1-obstruction-field";
  const choices = Object.fromEntries(Object.entries(presets()).filter(([, p]) => p.config?.kind === "obstruction").map(([key, p]) => [key, p.label]));
  row.innerHTML = `<label>Obstruction preset</label><div class="form-fields"><select data-area-preset aria-label="Obstruction preset">${options({ "": "Custom settings", ...choices }, "")}</select></div><p class="hint">Uses the same presets as lights. Edit them in Obstruction Presets.</p>`;
  root.prepend(row);
  row.querySelector("select").disabled = !editable;
  row.querySelector("select").addEventListener("change", event => {
    const preset = presets()[event.target.value];
    if (preset?.config?.kind !== "obstruction") return;
    const config = normalize(preset.config.obstruction);
    for (const [key, value] of Object.entries(config)) {
      const field = root.querySelector(`[name="${prefix}.${key === "mode" ? modeKey : key}"]`);
      if (!field) continue;
      if (field.type === "checkbox") field.checked = value;
      else field.value = value;
    }
    root.querySelector(`[name="${prefix}.${modeKey}"]`).dispatchEvent(new Event("change", { bubbles: true }));
  });
}
