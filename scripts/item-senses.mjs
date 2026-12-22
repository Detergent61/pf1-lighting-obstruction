import { ID, LIGHTING } from "./config.mjs";
import { ITEM_SENSE_PATH, itemSenseOf } from "./sense-rules.mjs";
import { renderSenseControls, readSenseControls } from "./senses.mjs";

/** A document sheet keeps ownership checks and item/compendium serialization native. */
export function createItemSightEditor() {
  return class ItemObstructionSight extends foundry.applications.api.DocumentSheetV2 {
    static DEFAULT_OPTIONS = {
      tag: "form", classes: ["pf1-v2", "theme-dark", "standard-form", "pf1-obstruction-item-sight"],
      position: { width: 440 }, window: { icon: "fa-solid fa-eye", resizable: true },
      form: { handler: this._onSave, submitOnChange: false, closeOnSubmit: true }, sheetConfig: false,
    };
    get title() { return `Obstruction sight: ${this.document.name}`; }
    async _renderHTML() {
      const root = document.createElement("div");
      renderSenseControls(this, root, { sense: itemSenseOf(this.document),
        hint: "Granted while this item is active. Buffs use Active, features use Enabled, and equipment uses Equipped." });
      const footer = document.createElement("footer"), save = document.createElement("button");
      footer.className = "form-footer";
      save.type = "submit"; save.className = "button"; save.textContent = "Save"; save.disabled = !this.isEditable;
      footer.append(save); root.append(footer);
      return root;
    }
    _replaceHTML(result, content) { content.replaceChildren(result); }
    static async _onSave(_event, form) {
      if (!this.isEditable) return;
      const sense = readSenseControls(form);
      if (sense) await this.document.update({ [ITEM_SENSE_PATH]: sense });
    }
  };
}

export function renderItemSight(app, openEditor) {
  const item = app.document;
  const section = document.createElement("div");
  section.className = "item-groups-list pf1-obstruction-item-grant";
  // PF1 shades the header and rows by their position inside .item-list.
  // Keep the same list structure as Enabled Flags in item-changes.hbs.
  section.innerHTML = `
    <ol class="item-list">
      <li class="item-list-header">
        <h3>Obstruction Sight</h3>
        <div class="controls">
          <a class="control" role="button" tabindex="0"><i inert></i></a>
        </div>
      </li>
    </ol>`;
  const list = section.querySelector(".item-list");
  const sense = itemSenseOf(item);
  const names = new Set(sense.rules.map(rule => {
    const label = rule.label.trim() || "Custom rule";
    return sense.enabled && rule.enabled && rule.categories.length ? label : `${label} (disabled)`;
  }));
  for (const name of names) {
    const row = document.createElement("li");
    row.className = "item change-flag flexrow";
    row.innerHTML = '<div class="item-name flag-name flexrow"><h4></h4></div>';
    row.querySelector("h4").textContent = name;
    list.append(row);
  }
  if (!names.size) list.insertAdjacentHTML("beforeend", '<p class="info placeholder">No sight rules.</p>');
  const button = section.querySelector(".control");
  const action = app.isEditable ? "Edit obstruction sight" : "View obstruction sight";
  button.setAttribute("aria-label", action);
  button.dataset.tooltip = app.isEditable ? "PF1.Edit.Verb" : action;
  button.querySelector("i").className = app.isEditable ? "fa-solid fa-edit fa-fw" : "fa-solid fa-eye fa-fw";
  button.addEventListener("click", event => { event.preventDefault(); openEditor(item); });
  button.addEventListener("keydown", event => {
    if (["Enter", " "].includes(event.key)) { event.preventDefault(); button.click(); }
  });
  return section;
}

export async function installItemSightEditor() {
  const { registerSheetSection } = await import(foundry.utils.getRoute(`modules/${LIGHTING}/src/common/sheet/inject.mjs`));
  const Editor = createItemSightEditor(), editors = new WeakMap();
  const openEditor = item => {
    if (!editors.has(item)) editors.set(item, new Editor({ document: item }));
    editors.get(item).render({ force: true });
  };
  registerSheetSection({
    id: `${ID}.sight`,
    host: "item",
    part: "changes",
    anchor: ":scope > .changeflags-list",
    position: "afterend",
    required: true,
    render: app => renderItemSight(app, openEditor),
  });
}
