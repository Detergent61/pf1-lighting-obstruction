import { CATEGORY_LABELS } from "./config.mjs";
import { contains, withinElevation } from "./geometry.mjs";

export function notesAt(regions, point) {
  const areas = regions.filter(area => {
    if (!withinElevation(area, point.elevation)) return false;
    const b = area.bounds;
    return point.x >= b.minX && point.x <= b.maxX && point.y >= b.minY && point.y <= b.maxY
      && (area.rings ?? [area.points]).filter(ring => contains(ring, point)).length % 2 === 1;
  });
  const entries = areas.map(area => ({
    label: area.name?.trim() || CATEGORY_LABELS[area.category],
    text: (area.notes ?? "").trim().replaceAll("{depth}", () => `${Number(Number(area.depth ?? area.distance ?? 0).toFixed(2))} ${canvas.scene?.grid?.units ?? "ft"}`),
  }));
  return entries.filter((entry, i) => entries.findIndex(other => other.label === entry.label && other.text === entry.text) === i);
}

/** Follow upstream's actual chip: its toggle, GM permission and pointer lifecycle stay authoritative. */
export class ObstructionReadout {
  constructor(scene) { this.scene = scene; this.hovered = null; }

  connect(element) {
    if (!element || this.element === element) return;
    this.observer?.disconnect();
    this.element = element;
    this.section = document.createElement("div");
    this.section.className = "pf1-obstruction-readout";
    this.notesKey = "";
    this.observer = new MutationObserver(() => this.update());
    this.update();
  }

  update() {
    const element = this.element;
    if (!element) return;
    // Disconnect during our own writes so appending notes cannot schedule an observer loop.
    this.observer.disconnect();
    const section = this.section;
    // Scene changes reconnect us. Even an area with blank notes has a label.
    const areas = !this.suspended && canvas?.ready && this.scene.get();
    if (!areas?.length) {
      section.remove();
      return;
    }
    try {
      if (element.style.display === "none") {
        section.remove();
        return;
      }
      if (this.hovered?.destroyed || this.hovered?.hover !== true) this.hovered = null;
      const token = this.hovered;
      const location = token?.center ?? canvas.mousePosition;
      const controlled = canvas.tokens?.controlled;
      const observer = controlled?.length === 1 ? controlled[0] : null;
      const point = location && { x: location.x, y: location.y, elevation: token?.document?.elevation ??
        observer?.document?.elevation ?? location.elevation ?? canvas.level?.elevation?.base ?? 0 };
      const notes = point ? notesAt(areas, point) : [];
      // Visibility is expensive. Only ask when there is an area to disclose.
      const visible = notes.length && (game.user.isGM || canvas.visibility?.testVisibility(point, { tolerance: 0, object: token }));
      if (!visible) {
        section.remove();
        return;
      }
      // Lighting replaces all its children on each mouse move. Keep our rows
      // across frames and reattach them after the native light level.
      const key = JSON.stringify(notes);
      if (this.notesKey !== key) {
        section.replaceChildren();
        for (const note of notes) {
          const row = document.createElement("div"), label = document.createElement("strong");
          label.className = "readout-tier";
          label.textContent = note.label;
          row.append(label);
          if (note.text) {
            const text = document.createElement("span");
            text.className = "readout-reason";
            text.textContent = note.text;
            row.append(": ", text);
          }
          section.append(row);
        }
        this.notesKey = key;
      }
      if (section.parentElement !== element) element.append(section);
      // The native token-name and darkness explanation can also widen the chip.
      const contentKey = `${element.className}\0${element.style.display}\0${window.innerWidth}\0${window.innerHeight}\0` +
        [...element.children].map(child => `${child.className}\0${child.hidden}\0${child.textContent}`).join("\0");
      let right, bottom;
      if (contentKey !== this.contentKey) {
        const rect = element.getBoundingClientRect();
        this.width = rect.width;
        this.height = rect.height;
        this.contentKey = contentKey;
        right = rect.right;
        bottom = rect.bottom;
      } else {
        right = (Number.parseFloat(element.style.left) || 0) + this.width;
        bottom = (Number.parseFloat(element.style.top) || 0) + this.height;
      }
      if (right > window.innerWidth - 8) element.style.left = `${Math.max(8, window.innerWidth - this.width - 8)}px`;
      if (bottom > window.innerHeight - 8) element.style.top = `${Math.max(8, window.innerHeight - this.height - 8)}px`;
    } finally {
      this.observer.observe(element, { childList: true, attributes: true, attributeFilter: ["style"] });
    }
  }

  registerHooks() {
    Hooks.on("hoverToken", (token, hovered) => { if (hovered) this.hovered = token; else if (this.hovered === token) this.hovered = null; });
    Hooks.on("deleteToken", doc => { if (this.hovered?.document === doc) this.hovered = null; });
    Hooks.on("canvasTearDown", () => { this.suspended = true; this.hovered = null; this.update(); });
    Hooks.on("canvasReady", () => { this.suspended = false; this.update(); });
    Hooks.once("ready", () => this.connect(document.getElementById("pf1-lighting-readout")));
  }
}
