// Run separately with a local PF1 Lighting 0.3.0 installation. No upstream files are packaged.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import ClipperLib from "clipper-lib";
import { ID, LIGHTING, VISION, FLAG } from "../scripts/config.mjs";
import { notesAt } from "../scripts/readout.mjs";
import { ObstructionScene } from "../scripts/scene.mjs";

const data = process.env.FOUNDRY_DATA ?? join(process.env.LOCALAPPDATA, "FoundryVTT", "Data");
const root = join(data, "modules", LIGHTING);
const lighting = name => import(pathToFileURL(join(root, "src", "scripts", name + ".mjs")));
const json = path => JSON.parse(readFileSync(path, "utf8"));
const manifest = json(join(root, "module.json"));
const english = json(join(root, "lang", "en.json"));
const system = join(data, "systems", "pf1");
const sources = json(join(system, "pf1.mjs.map"));
const pf = name => sources.sourcesContent[sources.sources.findIndex(s => s.endsWith(name))].replaceAll("\r\n","\n");
const dom = new JSDOM("<body></body>",{url:"https://example.test/game"});
for (const name of ["document","window","HTMLElement","Option","MutationObserver","Event","FormData","localStorage"]) globalThis[name] = dom.window[name];
globalThis.CSS = {escape: value=>value.replaceAll(".", "\\.")};

const handlers = new Map();
function on(name, fn) {
  if (!handlers.has(name)) handlers.set(name, []);
  handlers.get(name).push(fn);
}
const emit = (name, ...args) => (handlers.get(name) ?? []).map(fn=>fn(...args));
class Field { constructor(options) { this.options = options; } }
class Mode {
  constructor(id, type) { Object.assign(this,{id,type}); }
  _testRange() { return false; }
  _testPoint(_source, _config, _target, test) { return test.allowed !== false; }
}
class Light {
  _initialize(data) { this.data = {...data}; this.suppression = { darkness: true }; }
  get active() { return !this.data.disabled; }
  get requiresEdges() { return this.data.priority > 0; }
  _getPolygonConfiguration() { return {radius: this.suppression.darkness ? 0 : this.data.dim, edgeTypes:{wall:true}}; }
  _refresh() {}
  _drawMesh(id) { return this.layers[id].active ? this.layers[id].mesh : null; }
}
class Placeable { getRadius(dim, bright) { return { dim: dim*2, bright: bright*2 }; } }
const expandObject = flat => {
  const obj = {};
  for (const [path, value] of Object.entries(flat)) {
    const names = path.split(".");
    const end = names.pop();
    names.reduce((o,k)=>o[k]??={}, obj)[end]=value;
  }
  return obj;
};
const flattenObject = (obj, prefix="", result={}) => {
  for(const [key,v] of Object.entries(obj)){
    if(v && typeof v==="object" && !Array.isArray(v)) flattenObject(v,prefix+key+".",result);
    else result[prefix+key]=v;
  }
  return result;
};
const updates = [];
const settings = new Map();
const modules = new Map([[ID, { active:true }],[LIGHTING, { active:true }]]);
Object.assign(globalThis, {
  ClipperLib, Hooks:{on,once:on,callAll:emit},requestAnimationFrame: fn => setImmediate(fn),cancelAnimationFrame: clearImmediate,
  PIXI: {SCALE_MODES:{},FORMATS:{},MSAA_QUALITY:{},Filter:class {},Polygon:class {constructor(points){this.points=points}},Geometry:class{},Mesh:class{}},
  foundry:{
    applications:{api:{ApplicationV2:class{},DocumentSheetV2:class{},HandlebarsApplicationMixin:c=>c},sheets:{AmbientLightConfig:class{}}},
    data:{fields:{SchemaField:Field,ArrayField:Field,BooleanField:Field,StringField:Field,NumberField:Field},
      regionBehaviors:{RegionBehaviorType:class{}}},
    canvas:{groups:{CanvasVisibility:class {refreshVisibility(){ emit("visibilityRefresh", this); }}},perception:{DetectionMode:{DETECTION_TYPES:{SIGHT:0}}}},
    utils:{expandObject,flattenObject,getRoute:path=>pathToFileURL(join(data,path)).href,
      getProperty:(o,path)=>path.split(".").reduce((v,k)=>v?.[k],o)}
  },
  game:{user:{isGM:true},modules,actors:[],i18n:{localize:k=>foundry.utils.getProperty(english,k)??k,format:k=>k},
    settings:{get:(id,k)=>settings.get(id+"."+k),set:(id,k,v)=>settings.set(id+"."+k,v),
      register:(id,k,o)=>settings.set(id+"."+k,o.default),registerMenu(){},storage:new Map([["world",{getSetting(){}}]])}},
  canvas:{ready:false,environment:{darknessLevel:0},dimensions:{size:5,distance:5,maxR:200},
    perception:{update:flags=>updates.push(flags)},effects:{lightSources:[],darknessSources:[],visionSources:[]},
    scene:{id:"scene",grid:{units:"ft",size:5,distance:5},lights:[],regions:[],tokens:[],tiles:[]},tokens:{placeables:[]}},
  CONFIG:{Canvas:{lightSourceClass:Light,lightAnimations:{},detectionModes:{
    lightPerception:new Mode("lightPerception",0), basicSight:new Mode("basicSight",0),
    seeInvisibility:new Mode("seeInvisibility",0), blindSight:new Mode("blindSight",1)}},
    Actor:{dataModels:{npc:class{},character:class{}}},Token:{objectClass:Placeable},AmbientLight:{objectClass:Placeable},
    RegionBehavior:{dataModels:{},typeIcons:{}},specialStatusEffects:{BLIND:"blind"}}
});
const selector = new Function(pf("/applications/senses-selector.mjs").replace("export class SensesSelector","return class SensesSelector"))();
const sheet = pf("/base-character-sheet.mjs");
const labelStart = sheet.indexOf("  _prepareSenseLabels() {");
assert.ok(labelStart>0);
const BaseSheet = new Function("return class {"+sheet.slice(labelStart,sheet.indexOf("\n  }",labelStart)+4)+"}")();
globalThis.pf1 = {utils:{convertDistance:n=>[n,"ft"],getStandardDistance:n=>[n]},settings:{vision:true},
  config:{senses:{},measureUnitsShort:{ft:"ft"}},applications:{SensesSelector:selector,actor:{abstract:{BaseCharacterSheetPF:BaseSheet}}}};

settings.set("pf1-lighting.perceptionEnabled",true);
settings.set("pf1-lighting.disableNativeSuppression",true);
settings.set("pf1-lighting.umbraPerception",false);
canvas.environment.globalLightSource={active:true,sourceId:"global"};
canvas.effects.lightSources.push(canvas.environment.globalLightSource);
const api = (await lighting("api")).publish();
const withheld = await lighting("withheld");
const detection = await lighting("vision/detection");
const sightless = await lighting("vision/sightless");
(await lighting("vision/umbra-mask")).applyPatch();
(await lighting("ui/light-config")).registerHooks();
const readout = await lighting("ui/readout");
readout.registerSettings();
readout.registerHooks();
(await lighting("ui/item-descriptor")).registerHooks();
sightless.registerHooks();
detection.mixinDetectionModes();
sightless.applyFormPatch();
sightless.applySheetPatch();
const blind = CONFIG.Canvas.detectionModes.blindSight.constructor;
await import("../scripts/main.mjs");
emit("init");
await Promise.all(emit("setup"));
emit("canvasInit");
canvas.ready=true;
emit("canvasReady");
emit("ready");
const addon = game.modules.get(ID).api;
const region = (system, bottom=0, top=10) => ({
  parent:canvas.scene,documentName:"Region",elevation:{bottom,top},
  behaviors:[{type:ID+".obstruction",uuid:"beh",system}],
  polygonTree:[{polygon:{points:[20,-20,80,-20,80,20,20,20]}}]
});
function setRegion(system) {
  const doc=region(system);
  canvas.scene.regions=[doc];
  emit("createRegion",doc);
  return doc;
}
function observer() {
  const object = new CONFIG.Token.objectClass();
  object.document={uuid:"Token.A",detectionModes:{lightPerception:{enabled:true,range:Infinity}}};
  object.actor={type:"character",getFlag(){return false},system:{traits:{senses:{dv:{total:60}}}},items:[]};
  return object.vision={object,sourceId:"Token."+Math.random(),x:0,y:0,data:{elevation:0},los:{bounds:{x:-100,y:-100,width:200,height:200}}};
}
const point = x=>({x,y:0});
const sees = (s,x,id="lightPerception",allowed=true) => CONFIG.Canvas.detectionModes[id]._testPoint(s,{},null,{point:point(x),allowed});
test("installed API and v14 registration",()=>{
  assert.equal(manifest.version,"0.3.0");
  assert.equal(api.withheld.active(),true);
  assert.ok(addon);
  assert.equal(withheld.list().length,3);
  assert.equal(blind,CONFIG.Canvas.detectionModes.blindSight.constructor);
  assert.ok(CONFIG.RegionBehavior.dataModels[ID+".obstruction"].defineSchema().mode);
  assert.equal(sees(observer(),60),true);
});

test("live provider and detection chain agree, respect upstream rejection, and preserve nonvisual modes",()=>{
  setRegion({mode:"obscured",category:"fog",distance:5});
  const s=observer();
  for(const x of [5,23,27,60]) {
    assert.equal(withheld.unseenFor(s,point(x)),x>25);
    for(const id of ["lightPerception","basicSight","seeInvisibility"]) assert.equal(sees(s,x,id),x<=25);
  }
  assert.equal(sees(s,23,"basicSight",false),false);
  assert.equal(sees(s,60,"blindSight"),true);
  const cached=withheld.collect(s);
  assert.equal(cached,withheld.collect(s));
  const second=observer();
  second.object.actor.system.traits.senses.custom="Ignore Fog";
  assert.equal(withheld.unseenFor(second,point(50)),false);
  assert.equal(sees(second,50),true);
  assert.equal(sees(s,50),false);
  s.data.elevation=11;
  s.los={...s.los};
  assert.equal(withheld.unseenFor(s,point(60)),false);
  assert.equal(sees(s,60),true);
});

test("automatic weather separates the real Lighting sight and light masks",async()=>{
  setRegion({mode:"reduced",category:"rain",baseline:"automatic",visibility:25});
  const s=observer();
  const masks=withheld.collect(s);
  assert.equal(masks.light.length,0);
  assert.ok(masks.sight.length>0);
  assert.equal(masks.every.length,0);
  const covers=x=>masks.sight.some(path=>ClipperLib.Clipper.PointInPolygon({X:x*100,Y:0},path)!==0);
  assert.equal(covers(34),false);
  assert.equal(covers(36),true);
  canvas.environment.darknessLevel=1;
  assert.equal(api.brightnessAt(point(40),{observer:s.object}),api.TIER.DARK);
  assert.equal(sees(s,40),false);
  canvas.environment.darknessLevel=0;
  await new Promise(r=>setImmediate(r));
  assert.ok(api.brightnessAt(point(40),{observer:s.object})>=api.TIER.DIM);
  assert.equal(sees(s,40),true);
});

test("active legacy item grants refresh the same stationary observer",()=>{
  setRegion({mode:"blocked",category:"fog"});
  const s=observer();
  const actor=s.object.actor;
  actor.getDependentTokens=()=>[{object:s.object}];
  const item={actor,isActive:false,flags:{[VISION]:{sight:{enabled:true,rules:[{categories:["fog"]}]}}}};
  actor.items.push(item);
  assert.equal(withheld.unseenFor(s,point(40)),true);
  item.isActive=true;
  emit("updateItem",item,{system:{active:true}});
  assert.equal(withheld.unseenFor(s,point(40)),false);
  assert.equal(sees(s,40),true);
  actor.items=[];
  emit("deleteItem",item);
  assert.equal(withheld.unseenFor(s,point(40)),true);
  assert.ok(updates.every(u=>!u.initializeLighting && !u.initializeVision));
});

test("opaque area containing the observer withholds both layers",()=>{
  setRegion({mode:"blocked",category:"sleet"});
  const s=observer();
  s.x=50;
  assert.equal(withheld.unseenFor(s,point(49)),true);
  assert.equal(withheld.unseenFor(s,point(1)),true);
});

for (const prefix of ["config","light"]) test(prefix+" sheet integrates into Lighting’s actual controls and switches presets",()=>{
  const form=document.createElement("form");
  form.innerHTML='<fieldset>'+["dim","bright","negative"].map(n=>'<div class="form-group"><input name="'+prefix+'.'+n+'" type="'+(n==="negative"?"checkbox":"number")+'" value="10"></div>').join("")+'</fieldset>';
  const hook=prefix==="config"?"renderAmbientLightConfig":"renderTokenApplication";
  const app={options:{},document:{flags:{}},isEditable:true};
  const field=n=>form.querySelector('[name="'+n+'"]');
  const change=(el,value)=>{el.value=value;el.dispatchEvent(new Event("change",{bubbles:true}));};
  emit(hook,app,form);
  const picker=form.querySelector("[data-area-picker]");
  assert.ok(picker);
  const upstream=field("flags.pf1-lighting.config.preset");
  const [custom,illumination,obstructions]=picker.children;
  assert.equal(picker.children.length,3);
  assert.equal(custom.value,"custom");
  assert.equal(illumination.tagName,"OPTGROUP");
  assert.equal(illumination.label,"Illumination");
  assert.equal(obstructions.tagName,"OPTGROUP");
  assert.equal(obstructions.label,"Obstructions");
  assert.deepEqual([...illumination.querySelectorAll("option")].map(option=>option.value),
    [...upstream.options].filter(option=>option.value!=="custom").map(option=>option.value));
  assert.equal(picker.value,"custom");
  const type=form.querySelector('select[data-drives="'+prefix+'.negative"]');
  assert.equal(new FormData(form).has(FLAG+".kind"),false);
  change(picker,"area:pf1Obstruction.fog");
  emit(hook,app,form);
  assert.equal(type.value,"obstruction");
  assert.equal(field(prefix+".negative").checked,false);
  assert.equal(field(prefix+".dim").value,"20");
  assert.equal(field(prefix+".bright").value,"0");
  assert.equal(new FormData(form).get(FLAG+".kind"),"obstruction");
  assert.equal(new FormData(form).get("flags.pf1-lighting.config.preset"),"custom");
  assert.equal(new FormData(form).getAll(prefix+".dim").length,1);
  assert.equal(new FormData(form).get(FLAG+".obstruction.distance"),"5");
  assert.equal(new FormData(form).get(FLAG+".obstruction.name"),"Fog");
  assert.match(new FormData(form).get(FLAG+".obstruction.notes"),/20% miss chance/);
  change(picker,"darkness");
  assert.equal(field(prefix+".negative").checked,true);
  assert.equal(type.value,"darkness");
  assert.equal(new FormData(form).has(FLAG+".obstruction.distance"),false);
  change(type,"obstruction");
  assert.equal(field(prefix+".negative").checked,false);
  assert.equal(type.value,"obstruction");
  change(picker,"torch");
  assert.equal(type.value,"light");
  assert.equal(field(prefix+".bright").value,"20");
  assert.equal(field(prefix+".dim").value,"40");
  assert.equal(new FormData(form).get("flags.pf1-lighting.config.preset"),"torch");
  assert.equal(form.querySelectorAll("[data-area-picker]").length,1);
});

test("PF1 12.1 SensesSelector, Sightless and permanent bypasses use one save chain", async()=>{
  const form=document.createElement("form");
  form.innerHTML='<section class="form-body"><div class="form-group"><input name="system.traits.senses.custom"></div></section>';
  let saved;
  const actor={id:"test",type:"character",items:[],flags:{},system:{traits:{senses:{custom:"",obstruction:undefined}}},
    getFlag(id,key){return this.flags[id]?.[key]},async setFlag(id,key,value){this.flags[id]={[key]:value}},
    update(change){saved=change["system.traits.senses"]}};
  const app={isEditable:true,document:actor,constructor:selector,setPosition(){}};
  emit("renderSensesSelector",app,form);
  assert.equal(form.querySelectorAll('[name="flags.pf1-lighting.sightless"]').length,1);
  assert.equal(form.querySelectorAll(".pf1-obstruction-sense").length,1);
  form.querySelector("[data-sense-preset]").value="greensight";
  form.querySelector('[data-obstruction-action="add"]').click();
  form.querySelector("[data-sense-enabled]").checked=true;
  const sheet=new BaseSheet();
  sheet.actor=actor;
  assert.deepEqual(sheet._prepareSenseLabels(),{});
  await selector.DEFAULT_OPTIONS.form.handler.call(app,{},form,{object:{"flags.pf1-lighting.sightless":true,
    "system.traits.senses.dv.value":60}});
  assert.equal(saved.dv.value,60);
  assert.ok(actor.flags[LIGHTING].sightless);
  assert.equal(saved.obstruction.rules[0].value,60);
  actor.system.traits.senses.obstruction=saved.obstruction;
  const labels=sheet._prepareSenseLabels();
  assert.equal(labels.sightless.cssId,"sightless");
  assert.equal(labels.obstruction0.label,"Greensight");
});

test("Lighting's emitter registry skips an obstruction and native coloration remains available",async()=>{
  const registry=await lighting("model/registry");
  const doc={flags:{[VISION]:{config:{kind:"obstruction"}}}};
  const obj=new CONFIG.AmbientLight.objectClass();
  obj.document=doc;
  assert.deepEqual(obj.getRadius(20,0),{dim:20,bright:0});
  const source=new CONFIG.Canvas.lightSourceClass();
  source.object=obj;
  source._initialize({priority:3,vision:true,dim:20,animation:{type:"fog"}});
  source.layers={coloration:{mesh:{visible:true},shader:{isRequired:true}}};
  source.coloration=source.layers.coloration.mesh;
  assert.equal(source.active,false);
  assert.equal(source.isAnimated,true);
  assert.equal(source.requiresEdges,false);
  assert.equal(source.data.vision,false);
  assert.deepEqual(source._getPolygonConfiguration(),{radius:20,edgeTypes:{wall:true,source:false}});
  assert.equal(source.drawObstruction(),source.layers.coloration.mesh);
  assert.equal(source.layers.coloration.active,false);
  canvas.effects.lightSources.push(source);
  registry.invalidate();
  assert.equal(registry.emitters().some(entry=>entry.source===source),false);
  canvas.effects.lightSources.pop();
  doc.flags[ID]={config:{kind:"off"}};
  source._initialize({dim:20,priority:3});
  assert.equal(source.active,true);
  assert.equal(source.requiresEdges,true);
  assert.deepEqual(obj.getRadius(20,0),{dim:40,bright:0});
});

test("region holes, edge elevations and note-only presets share the same geometry",()=>{
  const doc=setRegion({mode:"clear",category:"wind",name:"Gust",notes:"Range {depth}",distance:30});
  doc.polygonTree.push({polygon:{points:[30,-5,50,-5,50,5,30,5]}});
  emit("updateRegion",doc,{shapes:[]});
  const areas=addon.obstructionScene.get();
  assert.equal(notesAt(areas,{x:25,y:0,elevation:10})[0].text,"Range 30 ft");
  assert.equal(notesAt(areas,{x:25,y:0,elevation:11}).length,0);
  assert.equal(notesAt(areas,{x:35,y:0,elevation:0}).length,0);
  assert.equal(withheld.collect(observer()).every.length,0);
  const b=doc.behaviors[0];
  b.parent=doc;
  b.disabled=true;
  emit("updateRegionBehavior",b,{disabled:true});
  assert.equal(addon.obstructionScene.get().length,0);
});

test("carried area movement reuses stationary shapes and ordinary movement does not rebuild them",()=>{
  const area={kind:"obstruction",obstruction:{category:"fog",mode:"obscured",distance:5}};
  const make=type=>({uuid:type,documentName:type,flags:{[ID]:{config:area}},parent:canvas.scene});
  const stationary=make("AmbientLight"),carried=make("Token");
  canvas.scene.lights=[stationary];
  canvas.scene.tokens=[carried];
  const calls=[];
  const scene=new ObstructionScene(doc=>{calls.push(doc);return [10,-10,30,-10,30,10,10,10]});
  scene.get();
  scene.invalidate(carried);
  scene.get();
  assert.deepEqual(calls,[stationary,carried,carried]);
  const original=addon.obstructionScene.shapeFor;
  addon.obstructionScene.shapeFor=()=>[10,-10,30,-10,30,10,10,10];
  emit("createToken",carried);
  addon.obstructionScene.get();
  const generation=api.withheld.generation;
  emit("refreshToken",{document:{},center:point(1)});
  assert.equal(api.withheld.generation,generation);
  const token={document:carried,center:point(1)};
  emit("refreshToken",token);
  assert.ok(api.withheld.generation>generation);
  const moved=api.withheld.generation;
  emit("refreshToken",token);
  assert.equal(api.withheld.generation,moved);
  canvas.scene.lights=[];
  canvas.scene.tokens=[];
  emit("deleteToken",carried);
  addon.obstructionScene.shapeFor=original;
  assert.equal(addon.obstructionScene.get().length,0);
});


test("Lighting's v0.3.0 mask pipeline trims both graphics and restores native source polygons",async()=>{
  setRegion({mode:"obscured",category:"fog",distance:5});
  const s=observer();
  const original=new PIXI.Polygon([-100,-100,100,-100,100,100,-100,100]);
  Object.assign(s,{light:original,shape:original,active:true,origin:point(0),radius:100,lightRadius:100});
  canvas.effects.visionSources=[s];
  const layer=()=>({rings:[],beginFill(){},endFill(){},beginHole(){},endHole(){},drawPolygon(points){this.rings.push(points)}});
  const light=layer(),sight=layer();
  const visibility=new foundry.canvas.groups.CanvasVisibility();
  visibility.vision={light:{mask:light},sight};
  visibility.refreshVisibility();
  canvas.effects.visionSources=[];
  assert.equal(s.light,original);
  assert.equal(s.shape,original);
  const report=(await lighting("vision/umbra-mask")).lastPassReport();
  assert.equal(report.drawnLight,1);
  assert.equal(report.drawnSight,1);
  for(const g of [light,sight]) {
    const inside=x=>g.rings.some(r=>ClipperLib.Clipper.PointInPolygon({X:x*100,Y:0},
      Array.from({length:r.length/2},(_,i)=>({X:Math.round(100*r[2*i]),Y:Math.round(100*r[2*i+1])})))!==0);
    assert.equal(inside(24),true);
    assert.equal(inside(26),false);
    assert.equal(inside(-90),true);
  }
});

test("world tables import area presets only and keep additions independent of Lighting and Vision",async()=>{
  const { table, setTable, shippedPresets }=await import("../scripts/presets.mjs");
  const world=game.settings.storage.get("world");
  const old=shippedPresets()["pf1Obstruction.fog"];
  old.label="Cavern fog";
  const data={value:{torch:{label:"Torch",config:{kind:"mundane"}},custom:old}};
  world.getSetting=k=>k==="pf1-vision.presetTable"?data:null;
  assert.deepEqual(Object.keys(table()),["custom"]);
  await setTable({own:{...old,label:"Ice mist"}});
  assert.deepEqual(Object.keys(table()),["own"]);
  assert.equal(data.value.custom.label,"Cavern fog");
  assert.equal(settings.has("pf1-lighting.presetTable"),false);
  await setTable({});
  assert.deepEqual(table(),{});
  world.getSetting=()=>null;
  settings.set(ID+".presetTable",{});
});

test("region form applies a shared preset, including magical status and depth controls",()=>{
  const form=document.createElement("form");
  const fog=addon.presets()["pf1Obstruction.fog"].config.obstruction;
  form.innerHTML=Object.entries(fog).map(([k,v])=>'<div class="form-group"><label></label><input name="system.'+k+'" type="'+(typeof v==="boolean"?"checkbox":"text")+'"></div>').join("");
  const app={isEditable:true,document:{type:ID+".obstruction"}};
  emit("renderRegionBehaviorConfig",app,form);
  const picker=form.querySelector("[data-area-preset]");
  const field=k=>form.querySelector('[name="system.'+k+'"]');
  picker.value="pf1Obstruction.sleetStorm";
  picker.dispatchEvent(new Event("change",{bubbles:true}));
  assert.equal(field("mode").value,"blocked");
  assert.equal(field("magical").checked,true);
  assert.equal(field("distance").closest(".form-group").hidden,true);
  picker.value="pf1Obstruction.fog";
  picker.dispatchEvent(new Event("change",{bubbles:true}));
  assert.equal(field("mode").value,"obscured");
  assert.equal(field("distance").closest(".form-group").hidden,false);
  assert.equal(field("distance").value,"5");
  emit("renderRegionBehaviorConfig",app,form);
  assert.equal(form.querySelectorAll("[data-area-preset]").length,1);
});

test("hidden sources and activation limits suppress geometry, matching live sweeps are reused",async()=>{
  const {nativeShape}=await import("../scripts/scene.mjs");
  const points=[0,0,10,0,10,10,0,10];
  const data={dim:30,bright:0,x:30,y:40,angle:360,elevation:0};
  const object={_getLightSourceData:()=>data,lightSource:{data,attached:true,isObstruction:true,shape:{points},x:30,y:40}};
  const doc={object,flags:{[ID]:{config:{kind:"obstruction",obstruction:{category:"fog"}}}},
    config:{darkness:{min:0,max:1}},documentName:"AmbientLight"};
  assert.deepEqual(nativeShape(doc),points);
  assert.notEqual(nativeShape(doc),points);
  doc.config.darkness.min=0.5;
  assert.equal(nativeShape(doc),null);
  doc.config.darkness.min=0;
  data.disabled=true;
  assert.equal(nativeShape(doc),null);
  const scene=new ObstructionScene(()=>{throw Error("Hidden source requested a sweep")});
  canvas.scene.lights=[{...doc,hidden:true}];
  canvas.scene.regions=[];
  assert.equal(scene.get().length,0);
  canvas.scene.lights=[];
});

test("distribution targets Foundry 14 and declares the installed Lighting version as a requirement",()=>{
  const pkg=json(new URL("../module.json",import.meta.url));
  assert.equal(pkg.id,ID);
  assert.equal(pkg.compatibility.verified,"14.371");
  assert.equal(pkg.relationships.systems[0].id,"pf1");
  assert.equal(pkg.relationships.requires[0].id,LIGHTING);
  assert.equal(pkg.relationships.requires[0].compatibility.minimum,manifest.version);
  assert.equal(pkg.relationships.conflicts[0].id,VISION);
});

const frame = () => new Promise(resolve => setImmediate(resolve));
const chip = document.getElementById("pf1-lighting-readout");
const board = document.createElement("canvas");
document.body.append(board);
canvas.app = {view:board};
canvas.masks = {depth:{mapElevation:z=>z}};
async function move(x, y = 0) {
  canvas.mousePosition = {x,y};
  board.dispatchEvent(new window.MouseEvent("mousemove",{bubbles:true,clientX:x,clientY:y}));
  await frame();
}
const labels = () => [...chip.querySelectorAll(".pf1-obstruction-readout strong")].map(el=>el.textContent);

test("a placed Fog light adds its preset notes to the native chip and removes them when hidden",async()=>{
  settings.set("pf1-lighting.readoutEnabled",true);
  canvas.scene.regions=[];
  const data={dim:20,bright:0,x:40,y:0,angle:360,elevation:0};
  const points=[20,-20,60,-20,60,20,20,20];
  const object={_getLightSourceData:()=>data,lightSource:{data,attached:true,isObstruction:true,shape:{points},x:40,y:0}};
  const doc={object,parent:canvas.scene,documentName:"AmbientLight",uuid:"Light.fog",
    flags:{[ID]:{config:addon.presets()["pf1Obstruction.fog"].config}}};
  canvas.scene.lights=[doc];
  emit("createAmbientLight",doc);
  await move(40);
  assert.deepEqual(labels(),["Fog"]);
  assert.match(chip.querySelector(".pf1-obstruction-readout").textContent,/20% miss chance/);
  doc.hidden=true;
  emit("updateAmbientLight",doc,{hidden:true});
  await frame();
  assert.deepEqual(labels(),[]);
  assert.ok(chip.querySelector(":scope > .readout-tier"));
  canvas.scene.lights=[];
  emit("deleteAmbientLight",doc);
  settings.set("pf1-lighting.readoutEnabled",false);
});

test("Lighting's actual chip follows pointer and area edits, even with no rules notes",async()=>{
  const doc=setRegion({name:"Sea fog",category:"fog",notes:"Visibility {depth}",distance:10});
  await move(30);
  assert.equal(chip.style.display,"none");
  settings.set("pf1-lighting.readoutEnabled",true);
  await move(30);
  assert.equal(chip.style.display,"flex");
  assert.ok(chip.querySelector(":scope > .readout-tier"));
  assert.equal(chip.querySelector(".pf1-obstruction-readout")?.textContent,"Sea fog: Visibility 10 ft");
  await move(90);
  assert.deepEqual(labels(),[]);
  doc.behaviors[0].system={category:"smoke",notes:"  "};
  emit("updateRegion",doc,{});
  await move(30);
  assert.deepEqual(labels(),["Smoke"]);
  doc.behaviors[0].system.name="Choking smoke";
  emit("updateRegion",doc,{});
  await frame();
  assert.deepEqual(labels(),["Choking smoke"]);
  await move(31);
  assert.deepEqual(labels(),["Choking smoke"]);
  document.dispatchEvent(new Event("mouseleave"));
  await frame();
  assert.equal(chip.style.display,"none");
  assert.deepEqual(labels(),[]);
});

test("the chip follows token elevation, resets to the pointer and respects visibility and GM-only settings",async()=>{
  settings.set("pf1-lighting.readoutEnabled",true);
  setRegion({category:"mist",name:"Bright mist"});
  const token={center:point(40),document:{name:"Scout",elevation:10},hover:true,visible:true};
  await move(10);
  emit("hoverToken",token,true);
  await frame();
  assert.equal(chip.querySelector(".readout-name")?.textContent,"Scout");
  assert.deepEqual(labels(),["Bright mist"]);
  token.document.elevation=11;
  emit("refreshToken",token);
  await frame();
  assert.deepEqual(labels(),[]);
  token.document.elevation=0;
  emit("refreshToken",token);
  await frame();
  assert.deepEqual(labels(),["Bright mist"]);
  emit("deleteToken",token.document);
  await frame();
  assert.deepEqual(labels(),[]);
  game.user.isGM=false;
  canvas.visibility={testVisibility:p=>p.x<40};
  await move(50);
  assert.deepEqual(labels(),[]);
  await move(30);
  assert.deepEqual(labels(),["Bright mist"]);
  settings.set("pf1-lighting.readoutGmOnly",true);
  await move(30);
  assert.equal(chip.style.display,"none");
  assert.deepEqual(labels(),[]);
  settings.set("pf1-lighting.readoutGmOnly",false);
  game.user.isGM=true;
  delete canvas.visibility;
});

test("overlapping areas share one chip, survive Lighting redraws and clear on scene change",async()=>{
  settings.set("pf1-lighting.readoutEnabled",true);
  const doc=setRegion({category:"rain"});
  canvas.scene.regions.push(region({category:"rain"}),region({category:"fog",name:"<img>",notes:"<b>Fog</b>"}));
  emit("updateRegion",doc,{});
  await move(40);
  assert.deepEqual(labels(),["Rain","<img>"]);
  assert.equal(chip.querySelector("img,b"),null);
  const first=chip.querySelector(".pf1-obstruction-readout");
  await move(45);
  assert.equal(chip.querySelector(".pf1-obstruction-readout"),first);
  emit("canvasTearDown");
  assert.deepEqual(labels(),[]);
  canvas.scene.regions=[];
  emit("canvasReady");
  await move(40);
  assert.deepEqual(labels(),[]);
  setRegion({category:"snow"});
  await frame();
  assert.deepEqual(labels(),["Snow"]);
});

function itemWindow() {
  const app=new window.EventTarget();
  app.isEditable=true;
  app.document={type:"buff",flags:{}};
  app.element=document.createElement("form");
  document.body.append(app.element);
  app.rebuild=(parts=["changes","advanced"])=>{
    const options={parts};
    emit("preRenderItemSheetPF",app,{},options);
    for(const part of parts){
      app.element.querySelector(`[data-application-part="${part}"]`)?.remove();
      const body=part==="changes"
        ? '<div class="item-groups-list changeflags-list"></div><ol class="item-groups-list changes-list"></ol>'
        : '<div class="script-calls"></div>';
      app.element.insertAdjacentHTML("beforeend",`<section class="tab ${part}" data-tab="${part}" data-application-part="${part}">${body}</section>`);
    }
    emit("renderItemSheetPF",app,app.element,{},options);
  };
  app.close=()=>{app.dispatchEvent(new Event("close"));app.element.remove();};
  return app;
}

test("Obstruction Sight sits between Enabled Flags and Changes and leaves Lighting's picker alone",()=>{
  const app=itemWindow(), form=app.element;
  const section=()=>form.querySelector(".pf1-obstruction-item-grant");
  app.rebuild(["advanced"]);
  assert.equal(section(),null);
  app.rebuild();
  assert.ok(form.querySelector(".tab.changes > .changeflags-list + .item-groups-list.pf1-obstruction-item-grant + .changes-list"));
  assert.ok(section().querySelector(":scope > ol.item-list > li.item-list-header:first-child > h3"));
  assert.ok(section().querySelector(".item-list-header > .controls > .control > i.fa-edit.fa-fw"));
  assert.equal(section().querySelector(".item-list > .info.placeholder").textContent,"No sight rules.");
  assert.equal(section().querySelector("[name], [data-action], [style]"),null);
  assert.equal(section().hasAttribute("data-sheet-niche"),false);
  const options=form.querySelectorAll(".advanced .pf1-lighting-emits-niche-option");
  assert.deepEqual([...options].map(el=>el.textContent),["Light"]);
  const before=section();
  app.rebuild(["advanced"]);
  assert.equal(section(),before);
  app.rebuild(["changes"]);
  assert.notEqual(section(),before);
  emit("renderItemSheetPF",app,form,{},{parts:["changes"]});
  assert.equal(form.querySelectorAll(".pf1-obstruction-item-grant").length,1);
  assert.deepEqual(app.document.flags,{});
  app.close();
});

test("saved and legacy sight grants use native flag rows on editable and locked sheets",()=>{
  for(const id of [ID,VISION]){
    const app=itemWindow(), form=app.element;
    app.document.type="feat";
    app.document.flags[id]={sight:{enabled:true,rules:[{label:"Goz Mask",categories:["fog"]}]}};
    const sight=()=>form.querySelector(".pf1-obstruction-item-grant");
    app.rebuild();
    assert.equal(form.querySelector("[data-sheet-niche-picker]"),null);
    assert.equal(sight().querySelector(".item-list > li.change-flag > .flag-name > h4").textContent,"Goz Mask");
    assert.equal(sight().querySelector(".placeholder"),null);
    app.isEditable=false;
    app.rebuild(["changes"]);
    assert.equal(sight().querySelector(".control").getAttribute("aria-label"),"View obstruction sight");
    assert.ok(sight().querySelector(".control > i.fa-eye.fa-fw"));
    app.document.flags={};
    app.rebuild(["changes"]);
    assert.ok(sight().querySelector(".placeholder"));
    form.querySelector(".changeflags-list").remove();
    emit("renderItemSheetPF",app,form,{},{parts:["changes"]});
    assert.equal(sight(),null);
    app.close();
  }
});
