import test, { describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { ID } from "../scripts/config.mjs";
import { ITEM_SENSE_PATH, senseOf, baseSenseOf, itemSenseOf, normalizeRule, applySenseRules } from "../scripts/sense-rules.mjs";
import { renderSenseControls, readSenseControls } from "../scripts/senses.mjs";
import { createItemSightEditor, renderItemSight } from "../scripts/item-senses.mjs";

const grant = (overrides = {}) => ({ enabled: true, rules: [normalizeRule({ label: "Goz Mask", categories: ["fog"], ...overrides })] });
const item = (sight = grant()) => ({ type: "buff", name: "Vision buff", isActive: true, flags: { [ID]: { sight } } });
const actor = (items = []) => ({ type: "character", uuid: "Actor.hero", system: { traits: { senses: {} } }, items });
function flatten(data, prefix = "", result = {}) {
  for (const [key, value] of Object.entries(data)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length) flatten(value, path, result);
    else result[path] = value;
  }
  return result;
}

describe("item-granted obstruction sight", () => {
  beforeEach(() => {
    const dom = new JSDOM('<form></form>');
    globalThis.document = dom.window.document; globalThis.HTMLElement = dom.window.HTMLElement; globalThis.Event = dom.window.Event;
    globalThis.pf1 = { utils: { convertDistance: n => [n, "ft"], convertDistanceBack: n => [n] } };
    globalThis.game = { actors: [] };
    globalThis.canvas = { dimensions: { size: 5, distance: 5, maxR: 100 }, scene: { grid: { units: "ft" } } };
    globalThis.foundry = { utils: { flattenObject: flatten, mergeObject: (base, extra) => ({ ...base, ...extra }) },
      applications: { api: { DocumentSheetV2: class {
        constructor({ document }) { this.document = document; this.isEditable = true; }
      } } } };
  });

  test("temporary grants coexist with inherent senses and are never saved into the actor editor", () => {
    const a = actor([item()]);
    a.system.traits.senses.obstruction = { enabled: false, rules: [normalizeRule({ categories: ["smoke"] })] };
    assert.equal(senseOf(a).enabled, true);
    assert.deepEqual(senseOf(a).rules.map(r => r.categories), [["fog"]]);
    const form = document.querySelector("form");
    renderSenseControls({ document: a, isEditable: true }, form);
    assert.deepEqual(readSenseControls(form), baseSenseOf(a));
    assert.equal(form.querySelector('[data-sense-enabled]').checked, false);
    a.items[0].isActive = false;
    assert.equal(senseOf(a).enabled, false);
    a.system.traits.senses.obstruction.enabled = true;
    a.items[0].isActive = true;
    assert.deepEqual(senseOf(a).rules.map(r => r.categories), [["smoke"], ["fog"]]);
    a.items = [];
    assert.deepEqual(senseOf(a).rules.map(r => r.categories), [["smoke"]]);
  });

  test("granted range, origin and target qualifiers retain the existing rules", () => {
    const a = actor([item(grant({ benefit: "depth", value: 10, origin: "magical" })), item(grant({ benefit: "depth", value: 15, origin: "magical" }))]);
    const areas = [{ category: "fog", magical: true, mode: "blocked", distance: 0 }, { category: "fog", magical: false, mode: "blocked", distance: 0 }];
    assert.deepEqual(applySenseRules(areas, senseOf(a), a, 1).map(r => r.distance), [15, 0]);
    a.items = [item(grant({ origin: "own", creator: "Actor.caster", targetOnly: true, target: "Scene.s.Token.target" }))];
    areas[0].creator = "Actor.caster";
    assert.equal(applySenseRules(areas, senseOf(a), a, 1).length, 2);
    assert.equal(applySenseRules(areas, senseOf(a), a, 1, { uuid: "Scene.s.Token.target" }).length, 1);
  });

  test("item editor saves only item flags, converts range units and supports removing all grants", async () => {
    pf1.utils.convertDistance = n => [n * 0.3, "m"];
    pf1.utils.convertDistanceBack = n => [n / 0.3];
    const buff = item(grant({ benefit: "range", value: 60, origin: "magical" }));
    let saved; buff.update = async data => { saved = data; };
    const Editor = createItemSightEditor(), app = new Editor({ document: buff });
    const content = await app._renderHTML();
    const form = document.querySelector("form"); app._replaceHTML(content, form);
    assert.equal(form.querySelector('[data-rule="value"]').value, "18");
    form.querySelector('[data-rule="value"]').value = "9";
    await Editor.DEFAULT_OPTIONS.form.handler.call(app, null, form);
    assert.deepEqual(Object.keys(saved), [ITEM_SENSE_PATH]);
    assert.equal(saved[ITEM_SENSE_PATH].rules[0].value, 30);
    assert.equal(saved[ITEM_SENSE_PATH].rules[0].origin, "magical");
    form.querySelector('[data-obstruction-action="remove"]').click();
    await Editor._onSave.call(app, null, form);
    assert.deepEqual(saved[ITEM_SENSE_PATH].rules, []);
    assert.equal(itemSenseOf(buff).rules[0].value, 60, "editor does not mutate item data before save");
  });

  test("read-only item editors block changes and writes", async () => {
    const buff = item(); buff.update = () => assert.fail("read-only write");
    const Editor = createItemSightEditor(), app = new Editor({ document: buff }); app.isEditable = false;
    const content = await app._renderHTML();
    assert.ok([...content.querySelectorAll("input,select,button")].every(el => el.disabled));
    await Editor._onSave.call(app, null, content);
  });

  test("Changes list opens a separate editor and keeps rule labels out of markup and native form data", () => {
    const buff = item(grant({ label: "<img src=x>" }));
    let opened; const open = doc => { opened = doc; };
    const root = renderItemSight({ document: buff, isEditable: true }, open);
    assert.equal(root.querySelector("h3").textContent.trim(),"Obstruction Sight");
    assert.equal(root.querySelector("img"), null);
    assert.equal(root.querySelector("[name]"), null);
    const control = root.querySelector(".control");
    assert.equal(control.getAttribute("aria-label"),"Edit obstruction sight");
    assert.ok(control.querySelector("i.fa-solid.fa-edit.fa-fw"));
    assert.equal(root.querySelector(".item-list > .item.change-flag .flag-name h4").textContent, '<img src=x>');
    control.click(); assert.equal(opened, buff);
  });

  test("locked items keep their rule summary and view action", () => {
    const buff = item({ ...grant(), enabled:false });
    let opened;
    const root = renderItemSight({ document:buff, isEditable:false }, doc=>{opened=doc;});
    assert.equal(root.querySelector(".flag-name h4").textContent, "Goz Mask (disabled)");
    const view = root.querySelector(".control");
    assert.equal(view.getAttribute("aria-label"),"View obstruction sight");
    view.dispatchEvent(new document.defaultView.KeyboardEvent("keydown",{key:"Enter"}));
    assert.equal(opened,buff);
  });

  test("each distinct sight ability has one PF1 row even when it grants several rules", () => {
    const buff = item({enabled:true, rules:[
      ...grant().rules, ...grant({categories:["smoke"]}).rules, ...grant({label:"Mistsight"}).rules,
    ]});
    const root = renderItemSight({document:buff,isEditable:true},()=>{});
    assert.deepEqual([...root.querySelectorAll(".item-list > li.item h4")].map(h=>h.textContent),["Goz Mask","Mistsight"]);
    assert.equal(root.querySelector(".placeholder"),null);
  });

});
