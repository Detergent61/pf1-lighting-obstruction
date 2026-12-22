import test, { describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { applySenseRules, normalizeRule, senseOf } from "../scripts/sense-rules.mjs";
import { renderSenseControls, readSenseControls, installSenseModels } from "../scripts/senses.mjs";
import { SENSE_PRESETS, presetRules } from "../scripts/catalog.mjs";
import { boundsOf, regionLimit, rayBlocked, reachPolygon, contains } from "../scripts/geometry.mjs";
import { ObstructionScene } from "../scripts/scene.mjs";
import { ObstructionVision } from "../scripts/vision.mjs";

describe("structured obstruction senses", () => {
  const points = [20, -20, 80, -20, 80, 20, 20, 20];
  const area = overrides => ({ category: "fog", mode: "obscured", distance: 5, points, bounds: boundsOf(points), magical: false, ...overrides });
  const actor = sense => ({ type: "character", uuid: "Actor.wizard", id: "wizard", system: { traits: { senses: { obstruction: sense } } } });
  const sense = (...rules) => ({ enabled: true, rules: rules.map(normalizeRule) });
  const apply = (regions, rules, owner = actor(), target = null) => applySenseRules(regions, rules, owner, 1, target);
  const from = { x: 0, y: 0 };

  beforeEach(() => {
    const dom = new JSDOM('<form><div class="form-group"><input name="system.traits.senses.custom" value=""></div></form>');
    globalThis.HTMLElement = dom.window.HTMLElement;
    globalThis.Event = dom.window.Event;
    globalThis.document = dom.window.document;
    globalThis.canvas = { scene: { grid: { units: "ft" } }, dimensions: { size: 100, distance: 5, maxR: 2000 } };
    globalThis.pf1 = { utils: { convertDistance: n => [n], convertDistanceBack: n => [n] } };
    globalThis.game = { actors: [] };
  });

  test("legacy text is a migration fallback; an explicitly disabled native sense stays disabled", () => {
    const a = actor(); a.system.traits.senses.custom = "Ignore Fog, Mist";
    assert.deepEqual(senseOf(a).rules[0].categories, ["fog", "mist"]);
    a.system.traits.senses.obstruction = { enabled: false, rules: [] };
    assert.deepEqual(senseOf(a), { enabled: false, rules: [] });
    a.system.traits.senses.obstruction = sense({ categories: ["smoke"] });
    assert.deepEqual(senseOf(a).rules[0].categories, ["smoke"]);
  });

  test("magical qualification belongs to the area and each bypass rule", () => {
    const regions = [area(), area({ magical: true })];
    assert.deepEqual(apply(regions, sense({ categories: ["fog"], origin: "mundane" })).map(r => r.magical), [true]);
    assert.deepEqual(apply(regions, sense({ categories: ["fog"], origin: "magical" })).map(r => r.magical), [false]);
    assert.equal(apply(regions, sense({ categories: ["fog"], origin: "any" })).length, 0);
  });

  test("creator-specific magic distinguishes the caster, other casters, and granted sight", () => {
    const regions = [area({ magical: true, creator: "Actor.wizard" }), area({ magical: true, creator: "Actor.other" }), area({ magical: true })];
    const rules = sense({ categories: ["fog"], origin: "own" });
    assert.deepEqual(apply(regions, rules).map(r => r.creator), ["Actor.other", undefined]);
    const recipient = { ...actor(), uuid: "Actor.friend", id: "friend" };
    assert.equal(apply(regions, rules, recipient).length, 3);
    rules.rules[0].creator = "Actor.wizard";
    assert.equal(apply(regions, rules, recipient).length, 2);
  });

  test("limited sight is measured from the observer, while depth starts at the area", () => {
    const range = sense({ categories: ["fog"], benefit: "range", value: 30 });
    assert.equal(regionLimit(from, 1, 0, apply([area()], range)[0], 100), 30);
    const depth = sense({ categories: ["fog"], benefit: "depth", value: 30 });
    assert.equal(regionLimit(from, 1, 0, apply([area()], depth)[0], 100), 50);
    range.rules[0].value = 10;
    assert.equal(regionLimit(from, 1, 0, apply([area()], range)[0], 100), 25, "ordinary visibility beyond the bonus range remains available");
    assert.equal(regionLimit({ x: 30, y: 0 }, 1, 0, apply([area({ mode: "blocked" })], range)[0], 100), 10);
  });

  test("multipliers improve finite depth and leave complete blocking intact", () => {
    const rules = sense({ categories: ["fog"], benefit: "multiply", value: 2 });
    assert.equal(regionLimit(from, 1, 0, apply([area()], rules)[0], 100), 30);
    assert.equal(regionLimit(from, 1, 0, apply([area({ mode: "blocked" })], rules)[0], 100), 20);
  });

  test("overlapping benefits take the strongest result without multiplying each other", () => {
    const rules = sense({ categories: ["fog"], benefit: "depth", value: 12 },
      { categories: ["fog"], benefit: "multiply", value: 2 }, { categories: ["fog"], benefit: "multiply", value: 3 });
    assert.equal(apply([area()], rules)[0].distance, 15);
    rules.rules.push(normalizeRule({ categories: ["fog"], benefit: "range", value: 40 }));
    assert.equal(regionLimit(from, 1, 0, apply([area()], rules)[0], 100), 40);
  });

  test("target-specific bypass leaves scenery and other targets obscured", () => {
    const rules = sense({ categories: ["fog"], targetOnly: true, target: "Scene.test.Token.target" });
    const target = { document: { uuid: "Scene.test.Token.target" } };
    assert.equal(rayBlocked(from, { x: 60, y: 0 }, apply([area()], rules)), true);
    assert.equal(rayBlocked(from, { x: 60, y: 0 }, apply([area()], rules, actor(), target)), false);
    assert.equal(rayBlocked(from, { x: 60, y: 0 }, apply([area()], rules, actor(), { document: { uuid: "other" } })), true);
    rules.rules[0].target = "";
    assert.equal(apply([area()], rules, actor(), target).length, 1, "an unassigned target never grants global sight");
  });

  test("concealment-only areas leave visibility unchanged", () => {
    const r = area({ mode: "clear", blocksLight: true });
    assert.equal(regionLimit(from, 1, 0, r, 100), 100);
    assert.equal(reachPolygon(from, [r], 100), null);
    assert.equal(apply([area()], sense({ categories: ["fog"], benefit: "notes" }))[0].distance, 5);
  });

  test("range-limited rendering agrees with detection and ends at the observer's radius", () => {
    const regions = apply([area({ mode: "blocked" })], sense({ categories: ["fog"], benefit: "range", value: 35 }));
    const polygon = reachPolygon(from, regions, 100);
    for (const target of [{ x: 34, y: 0 }, { x: 36, y: 0 }, { x: 0, y: 70 }, { x: 30, y: 8 }]) {
      assert.equal(contains(polygon, target), !rayBlocked(from, target, regions));
    }
  });

  test("reduced visibility scales the scene-unit baseline and preserves magical metadata", () => {
    globalThis.PIXI = { Polygon: class { constructor(points) { this.points = points; } } };
    canvas.scene.lights = [{ flags: { "pf1-vision": { config: { kind: "obstruction", obstruction: {
      category: "rain", mode: "reduced", distance: 100, visibility: 50, magical: true, creator: "Actor.wizard" } } } } }];
    const model = new ObstructionScene(() => points);
    assert.equal(model.get()[0].distance, 1000);
    assert.equal(model.get()[0].creator, "Actor.wizard");
    assert.equal(model.get()[0].magical, true);
  });

  test("source caching distinguishes native rule replacement and targeted detection", () => {
    const model = { version: 1, get: () => [area()] };
    const vision = new ObstructionVision(model);
    const a = actor(sense({ categories: ["fog"], targetOnly: true, target: "target" }));
    const source = { ...from, object: { actor: a } };
    assert.equal(vision.blocks(source, { x: 60, y: 0 }), true);
    assert.equal(vision.blocks(source, { x: 60, y: 0 }, { document: { uuid: "target" } }), false);
    const first = vision.observer(source);
    assert.equal(first, vision.observer(source));
    a.system.traits.senses.obstruction = { enabled: false, rules: [] };
    assert.notEqual(first, vision.observer(source));
    assert.equal(vision.blocks(source, { x: 60, y: 0 }, { document: { uuid: "target" } }), true);
  });

  test("retired sense rules stay inert and disappear from the editor", () => {
    globalThis.PIXI = { Polygon: class { constructor(points) { this.points = points; } } };
    const retired = { label: "Storm Goggles (notes only)", benefit: "notes", categories: ["fog"], notes: "Old description" };
    const a = actor(sense(retired));
    assert.equal(senseOf(a).rules.length, 0);
    assert.equal(apply([area()], sense(retired)).length, 1);
    const form = document.querySelector("form");
    renderSenseControls({ document: a, isEditable: true }, form);
    assert.equal(form.querySelectorAll(".pf1-obstruction-rule").length, 0);
    assert.equal(form.querySelector('[data-rule="notes"]'), null);
  });

  test("named presets retain visual benefits with concise names and omit rule-only senses", () => {
    assert.ok(presetRules("mistsight")[0].categories.includes("smoke"));
    const murk = sense(...presetRules("murksight"));
    assert.equal(apply([area()], murk).length, 0);
    assert.equal(apply([area({ magical: true })], murk)[0].sightRange, 15);
    assert.equal(apply([area()], sense(...presetRules("smogSight")))[0].distance, 10);
    for (const key of ["snowSight", "stormGoggles", "seaReaver"]) assert.equal(SENSE_PRESETS[key], undefined);
    assert.equal(SENSE_PRESETS.fogVision.label, "Fog Vision");
    assert.equal(SENSE_PRESETS.smokesight.label, "Smokesight");
    assert.equal(SENSE_PRESETS.eyesOfStorm.label, "Eyes of the Storm (storm druid)");
    assert.ok(Object.values(SENSE_PRESETS).every(p => p.notes === undefined && p.rules.every(r => r.benefit !== "notes")));
  });

  test("sense editor saves checkboxes, range units and magic selectors without custom text", () => {
    pf1.utils.convertDistance = n => [n * 0.3, "m"]; pf1.utils.convertDistanceBack = n => [n / 0.3];
    const a = actor(sense({ categories: ["fog", "smoke"], origin: "magical", benefit: "range", value: 60, label: '<img src=x onerror="x">' }));
    const form = document.querySelector("form");
    renderSenseControls({ document: a, isEditable: true }, form);
    assert.equal(form.querySelector('[data-rule="value"]').value, "18");
    assert.equal(form.querySelector('[data-value-label]').textContent, "Distance (m)");
    assert.equal(form.querySelector("img"), null);
    form.querySelector('[data-category="smoke"]').checked = false;
    const saved = readSenseControls(form);
    assert.equal(saved.rules[0].value, 60);
    assert.deepEqual(saved.rules[0].categories, ["fog"]);
    assert.equal(saved.rules[0].origin, "magical");
    assert.equal(form.querySelector('[name="system.traits.senses.custom"]').value, "");
  });

  test("read-only actor senses remain read-only", () => {
    const form = document.querySelector("form");
    renderSenseControls({ document: actor(sense({ categories: ["fog"] })), isEditable: false }, form);
    for (const field of form.querySelectorAll(".pf1-obstruction-sense input, .pf1-obstruction-sense select, .pf1-obstruction-sense textarea, .pf1-obstruction-sense button")) assert.equal(field.disabled, true);
  });

  test("adding a preset, changing its qualifiers and disabling the sense survives serialization", () => {
    const form = document.querySelector("form");
    renderSenseControls({ document: actor(), isEditable: true }, form);
    form.querySelector('[data-sense-preset]').value = "murksight";
    form.querySelector('[data-obstruction-action="add"]').click();
    assert.equal(readSenseControls(form).rules.length, 3);
    assert.equal(readSenseControls(form).enabled, true);
    const card = form.querySelectorAll('.pf1-obstruction-rule')[1];
    card.querySelector('[data-rule="origin"]').value = "own";
    card.querySelector('[data-rule="origin"]').dispatchEvent(new Event("change", { bubbles: true }));
    assert.equal(card.querySelector('[data-rule-creator]').hidden, false);
    form.querySelector('[data-sense-enabled]').checked = false;
    const saved = readSenseControls(form);
    assert.equal(saved.enabled, false);
    assert.equal(saved.rules[1].origin, "own");
    card.querySelector('[data-obstruction-action="remove"]').click();
    assert.equal(readSenseControls(form).rules.length, 2);
  });

  test("typed sense extends configured character/NPC schemas without replacing other fields", () => {
    class Field { constructor(options) { this.options = options; } }
    class Schema extends Field { constructor(fields, options) { super(options); this.fields = fields; } }
    class ArrayField extends Field { constructor(element, options) { super(options); this.element = element; } }
    const createSchema = () => ({ traits: new Schema({ senses: new Schema({ custom: new Field(), dv: new Field() }) }), extra: new Field() });
    class Base { static defineSchema() { return createSchema(); } }
    globalThis.CONFIG = { Actor: { dataModels: { character: Base, npc: Base, vehicle: Base } } };
    globalThis.foundry = { data: { fields: { SchemaField: Schema, ArrayField, StringField: Field, BooleanField: Field, NumberField: Field } } };
    installSenseModels();
    const Model = CONFIG.Actor.dataModels.character;
    const schema = Model.defineSchema();
    assert.ok(Model.prototype instanceof Base);
    assert.ok(schema.extra);
    assert.ok(schema.traits.fields.senses.fields.dv);
    assert.ok(schema.traits.fields.senses.fields.obstruction.fields.rules instanceof ArrayField);
    assert.equal(Base.defineSchema().traits.fields.senses.fields.obstruction, undefined);
    assert.equal(CONFIG.Actor.dataModels.vehicle, Base);
    installSenseModels(); assert.equal(CONFIG.Actor.dataModels.character, Model);
  });

});
