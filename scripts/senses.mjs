import { CATEGORIES, CATEGORY_LABELS } from "./config.mjs";
import { SENSE_KEY, SENSE_PATH, ORIGINS, BENEFITS, senseOf, baseSenseOf, normalizeRule } from "./sense-rules.mjs";
import { SENSE_PRESETS, presetRules } from "./catalog.mjs";
import { escape, options, actorChoices, targetChoices } from "./form-utils.mjs";

const PATCH = Symbol("pf1ObstructionSenses");

/** Add a real typed sense while composing with the configured PF1 actor models. */
export function installSenseModels() {
  const { SchemaField, ArrayField, StringField, BooleanField, NumberField } = foundry.data.fields;
  for (const type of ["character", "npc"]) {
    const Base = CONFIG.Actor.dataModels[type];
    if (!Base || Base[PATCH]) continue;
    CONFIG.Actor.dataModels[type] = class extends Base {
      static [PATCH] = true;
      static defineSchema() {
        const schema = super.defineSchema();
        schema.traits.fields.senses.fields[SENSE_KEY] = new SchemaField({
          enabled: new BooleanField({ initial: false }),
          rules: new ArrayField(new SchemaField({
            label: new StringField({ initial: "Obstruction sight" }), enabled: new BooleanField({ initial: true }),
            categories: new ArrayField(new StringField({ choices: CATEGORIES }), { initial: [] }),
            origin: new StringField({ initial: "any", choices: Object.keys(ORIGINS) }),
            benefit: new StringField({ initial: "ignore", choices: [...Object.keys(BENEFITS), "notes"] }),
            value: new NumberField({ initial: 0, min: 0, nullable: false }),
            creator: new StringField({ initial: "" }), targetOnly: new BooleanField({ initial: false }),
            target: new StringField({ initial: "" }),
          }), { initial: [] }),
        }, { required: false, initial: undefined });
        return schema;
      }
    };
  }
}

function ruleHTML(input, open = false) {
  const rule = normalizeRule(input);
  const distance = ["range", "depth"].includes(rule.benefit) ? pf1.utils.convertDistance(rule.value)[0] : rule.value;
  return `<details class="pf1-obstruction-rule"${open ? " open" : ""}>
    <summary>${escape(rule.label)}</summary><div class="pf1-obstruction-rule-fields">
    <label class="pf1-obstruction-toggle"><input type="checkbox" data-rule="enabled"${rule.enabled ? " checked" : ""}> Enabled</label>
    <label>Ability name<input type="text" data-rule="label" value="${escape(rule.label)}"></label>
    <label>Obstruction origin<select data-rule="origin">${options(ORIGINS, rule.origin)}</select></label>
    <label data-rule-creator>Creator<select data-rule="creator">${options(actorChoices(rule.creator, "This actor"), rule.creator)}</select></label>
    <label>Benefit<select data-rule="benefit">${options(BENEFITS, rule.benefit)}</select></label>
    <label data-rule-value><span data-value-label>Distance / multiplier</span><input type="number" min="0" step="any" data-rule="value" value="${distance}"></label>
    <p class="hint" data-benefit-hint></p>
    <fieldset><legend>Obstructions affected</legend><div class="pf1-obstruction-category-grid">${CATEGORIES.map(kind =>
      `<label><input type="checkbox" data-category="${kind}"${rule.categories.includes(kind) ? " checked" : ""}> ${escape(CATEGORY_LABELS[kind])}</label>`).join("")}</div></fieldset>
    <label class="pf1-obstruction-toggle"><input type="checkbox" data-rule="targetOnly"${rule.targetOnly ? " checked" : ""}> Only reveal a selected target</label>
    <label data-rule-target>Target<select data-rule="target">${options(targetChoices(rule.target), rule.target)}</select></label>
    <button type="button" class="button" data-obstruction-action="remove">Remove rule</button>
    </div></details>`;
}

function syncRule(card) {
  const value = key => card.querySelector(`[data-rule="${key}"]`);
  const benefit = value("benefit").value;
  card.querySelector("[data-rule-creator]").hidden = value("origin").value !== "own";
  card.querySelector("[data-rule-target]").hidden = !value("targetOnly").checked;
  card.querySelector("[data-rule-value]").hidden = !["range", "depth", "multiply"].includes(benefit);
  const unit = pf1.utils.convertDistance(1)[1] ?? "ft";
  card.querySelector("[data-value-label]").textContent = benefit === "multiply" ? "Multiplier (2 = twice as far)" : `Distance (${pf1.config?.measureUnitsShort?.[unit] ?? unit})`;
  card.querySelector("[data-benefit-hint]").textContent = {
    ignore: "Bypasses selected obstructions within normal sight. Existing light, blindness and wall rules still apply.",
    range: "Measured from the observer. Beyond this range, the obstruction's usual restrictions apply.",
    depth: "Measured through the obstruction from its edge, or from the observer when inside. Clear gaps consume no depth.",
    multiply: "Multiplies the area's visibility depth. A completely blocked area still has zero visibility.",
  }[benefit];
}

export function renderSenseControls(app, root, { sense, hint = "Nonvisual senses use their own PF1 settings." } = {}) {
  if ((!sense && !["character", "npc"].includes(app.document?.type)) || root.querySelector(".pf1-obstruction-sense")) return;
  sense ??= baseSenseOf(app.document);
  const section = document.createElement("fieldset");
  section.className = "pf1-obstruction-sense";
  section.innerHTML = `<legend>Obstruction sight</legend>
    <label class="pf1-obstruction-toggle"><input type="checkbox" data-sense-enabled${sense.enabled ? " checked" : ""}> Enable obstruction sight</label>
    <p class="hint">Choose an ability, then adjust the obstructions it affects.</p>
    <div class="pf1-obstruction-sense-add"><select aria-label="Obstruction sight preset" data-sense-preset>${options(Object.fromEntries(Object.entries(SENSE_PRESETS).map(([key, p]) => [key, p.label])), "custom")}</select>
      <button type="button" class="button" data-obstruction-action="add">Add</button></div>
    <div data-sense-rules>${sense.rules.map(r => ruleHTML(r)).join("")}</div>
    <p class="hint">${escape(hint)}</p>`;
  const custom = root.querySelector('[name="system.traits.senses.custom"]')?.closest(".form-group");
  if (custom) custom.before(section); else root.append(section);
  for (const card of section.querySelectorAll(".pf1-obstruction-rule")) syncRule(card);
  if (!app.isEditable) {
    for (const field of section.querySelectorAll("input,select,textarea,button")) field.disabled = true;
    return;
  }
  section.addEventListener("click", event => {
    const action = event.target.closest("[data-obstruction-action]");
    if (!action) return;
    event.preventDefault();
    if (action.dataset.obstructionAction === "remove") action.closest(".pf1-obstruction-rule").remove();
    else {
      const list = section.querySelector("[data-sense-rules]");
      for (const rule of presetRules(section.querySelector("[data-sense-preset]").value)) list.insertAdjacentHTML("beforeend", ruleHTML(rule, true));
      section.querySelector("[data-sense-enabled]").checked = true;
      for (const card of list.children) syncRule(card);
    }
  });
  section.addEventListener("change", event => {
    const card = event.target.closest(".pf1-obstruction-rule");
    if (card) {
      syncRule(card);
      card.querySelector("summary").textContent = card.querySelector('[data-rule="label"]').value || "Obstruction sight";
    }
  });
}

export function readSenseControls(form) {
  const section = form.querySelector(".pf1-obstruction-sense");
  if (!section) return null;
  const rules = [...section.querySelectorAll(".pf1-obstruction-rule")].map(card => {
    const data = Object.fromEntries([...card.querySelectorAll("[data-rule]")].map(field => [field.dataset.rule, field.type === "checkbox" ? field.checked : field.value]));
    data.categories = [...card.querySelectorAll("[data-category]:checked")].map(field => field.dataset.category);
    if (["range", "depth"].includes(data.benefit)) data.value = (pf1.utils.getStandardDistance ?? pf1.utils.convertDistanceBack)(Number(data.value))[0];
    return normalizeRule(data);
  });
  return { enabled: section.querySelector("[data-sense-enabled]").checked, rules };
}


// Keep PF1 Lighting's Sightless checkbox and its save handler in the same chain.
export function installSenseEditor() {
  Hooks.on("renderSensesSelector", (app, element) => renderSenseControls(app, element));
  const form = pf1.applications.SensesSelector.DEFAULT_OPTIONS.form;
  const save = form.handler;
  form.handler = function(event, element, formData) {
    const sense = readSenseControls(element);
    if (sense && this.isEditable) formData.object[SENSE_PATH] = sense;
    return save.call(this, event, element, formData);
  };
}

export function installSenseLabels() {
  const proto = pf1.applications.actor.abstract.BaseCharacterSheetPF.prototype;
  const original = proto._prepareSenseLabels;
  proto._prepareSenseLabels = function(...args) {
    // PF1 treats unknown sense fields as distance records, even an absent optional field.
    // Give the existing label chain an actor view retaining Lighting's real flag reader.
    const actor = this.actor;
    const { obstruction, ...native } = actor.system.traits.senses;
    const view = Object.create(actor, {
      system: { value: { traits: { senses: native } } },
      getFlag: { value: actor.getFlag.bind(actor) },
    });
    const labels = original.apply(Object.create(this, { actor: { value: view } }), args);
    const sense = senseOf(actor);
    if (sense.enabled) {
      const names = new Set(sense.rules.filter(r => r.enabled && r.categories.length)
        .map(r => r.label.trim() || "Obstruction sight"));
      let index = 0;
      for (const label of names) {
        const cssId = "obstruction" + index++;
        labels[cssId] = { label, cssId };
      }
    }
    return labels;
  };
}
