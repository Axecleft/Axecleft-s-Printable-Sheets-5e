// Axecleft's Printable Sheets 5e: print a dnd5e character on paper — the character sheet with every number worked out
// by the system, the class features and traits written out in full, the equipment, and the spells with their slots and
// descriptions. Adds Print to actor sheets' title bars and to the Actors sidebar's right-click menu.
import { buildData } from "./data.js";
import { t, MODULE_ID, loadLanguage } from "./i18n.js";

const TEMPLATE = `modules/${MODULE_ID}/templates/sheet5e.hbs`;
const CSS = `modules/${MODULE_ID}/styles/sheet5e.css`;

const renderTpl = (path, data) => (foundry.applications?.handlebars?.renderTemplate ?? globalThis.renderTemplate)(path, data);
function absolute(path) {
  if (!path || /^(https?:|data:|blob:)/.test(path)) return path;
  return new URL(path.replace(/^\//, ""), `${window.location.origin}${foundry.utils.getRoute("/")}`).href;
}
const setting = (k) => game.settings.get(MODULE_ID, k);

/** The options the settings give, with what a caller passes on top. */
function printOptions(extra = {}) {
  return { features: setting("features"), spellText: setting("spellText"), portrait: setting("portrait"), ...extra };
}

/** Print a character (or an NPC, on the same sheet). */
export async function printActor(actor, extra = {}) {
  if (!actor) return;
  if (!actor.testUserPermission(game.user, "OBSERVER")) return ui.notifications.warn(t("You need at least Observer permission to print {name}.", { name: actor.name }));
  ui.notifications.info(t("Preparing {name} for printing...", { name: actor.name }));
  try {
    const opts = printOptions(extra);
    const data = await buildData(actor, opts);
    data.img = opts.portrait && actor.img && !actor.img.includes("mystery-man") ? absolute(actor.img) : null;
    data.L = labels();
    await printHTML(actor.name, data);
  } catch (err) {
    console.error(`${MODULE_ID} |`, err);
    ui.notifications.error(t("Could not build the printable sheet: {error}", { error: err.message }));
  }
}

/** The sheet's fixed words, in the world's language. */
function labels() {
  const words = ["Character name", "Class & level", "Background", "Alignment", "Experience points", "Player", "Size",
    "Armor Class", "Initiative", "Speed", "Proficiency bonus", "Hit points", "Maximum", "Current", "Temporary", "Hit dice", "Spent",
    "Death saves", "Successes", "Failures", "Exhaustion", "Saving throw", "Skills", "Senses", "Attacks & cantrips", "Name",
    "Attack / DC", "Damage & type", "Notes", "Mastery", "Proficiencies & languages", "Armor", "Weapons", "Tools", "Languages",
    "Weapon masteries", "Features & traits", "Uses", "Equipment", "Qty", "Weight", "Coins", "Attunement", "Carrying",
    "Personality", "Appearance", "Backstory", "Spellcasting", "Spellcasting ability", "Spell save DC", "Spell attack bonus",
    "Prepared", "Spell slots", "Time", "Range", "Components", "Duration", "Concentration", "Ritual", "Spell descriptions",
    "Prepared (tick)", "Always prepared", "C = concentration, R = ritual", "Equipped", "Attuned", "Background feature",
    "Rules", "Printed", "Level", "Feature", "per", "More spells"];
  return Object.fromEntries(words.map((w) => [w, t(w)]));
}

async function printHTML(name, data) {
  let frame;
  try {
    const [body, css] = await Promise.all([renderTpl(TEMPLATE, data), fetch(absolute(CSS)).then((r) => r.text())]);
    const title = foundry.utils.escapeHTML?.(name) ?? name;
    const html = `<!doctype html><html lang="${game.i18n.lang}"><head><meta charset="utf-8"><title>${title}</title><style>${css}</style></head><body>${body}</body></html>`;
    // Print from a hidden frame inside the Foundry page: no pop-up window for the desktop app or the browser to block.
    document.getElementById("axp5-print-frame")?.remove();
    frame = document.createElement("iframe");
    frame.id = "axp5-print-frame";
    Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    doc.open(); doc.write(html); doc.close();
    await Promise.race([
      Promise.all([...doc.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = () => { img.remove(); r(); }; })))),
      new Promise((r) => setTimeout(r, 3000))
    ]);
    await new Promise((r) => setTimeout(r, 200));
    const win = frame.contentWindow;
    win.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 500), { once: true });
    win.focus();
    win.print();
  } catch (err) {
    frame?.remove();
    throw err;
  }
}

const printable = (actor) => actor?.documentName === "Actor" && ["character", "npc"].includes(actor.type);

// ---------- title-bar button (dnd5e's sheets are ApplicationV2; V1 sheets from other modules too) ----------
Hooks.on("getHeaderControlsApplicationV2", (app, controls) => {
  const actor = app.document;
  if (!printable(actor)) return;
  controls.unshift({ icon: "fas fa-print", label: t("Print"), action: "axp5Print", onClick: () => printActor(actor) });
});
Hooks.on("getActorSheetHeaderButtons", (app, buttons) => {
  if (!printable(app.actor)) return;
  buttons.unshift({ label: t("Print"), class: "axp5-print", icon: "fas fa-print", onclick: () => printActor(app.actor) });
});

// ---------- Actors sidebar right-click menu ----------
function actorFromLi(li) {
  const el = li?.[0] ?? li;
  const id = el?.dataset?.entryId ?? el?.dataset?.documentId;
  const actor = game.actors.get(id);
  return printable(actor) ? actor : null;
}
const entries = () => [
  { name: t("Print character sheet"), icon: '<i class="fas fa-print"></i>', condition: (li) => !!actorFromLi(li), callback: (li) => printActor(actorFromLi(li)) },
  { name: t("Print character sheet (no spell descriptions)"), icon: '<i class="fas fa-print"></i>', condition: (li) => actorFromLi(li)?.items.some((i) => i.type === "spell"), callback: (li) => printActor(actorFromLi(li), { spellText: false }) }
];
Hooks.on("getActorContextOptions", (_app, options) => options.push(...entries()));
Hooks.on("getActorDirectoryEntryContext", (_html, options) => options.push(...entries()));

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "features", {
    name: "Feature and trait text", hint: "How much of each class feature, species trait and feat the printed sheet writes out.",
    scope: "client", config: true, type: String, default: "full",
    choices: { full: "Full text (best for new players)", none: "Names and uses only" }
  });
  game.settings.register(MODULE_ID, "spellText", {
    name: "Spell descriptions", hint: "Print every spell's full description after the spell list.",
    scope: "client", config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, "portrait", {
    name: "Portrait", hint: "Print the character's portrait on the first page.",
    scope: "client", config: true, type: Boolean, default: true
  });
});

Hooks.once("setup", loadLanguage);

Hooks.once("ready", () => {
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = { printActor, buildData: (actor, o) => buildData(actor, printOptions(o)) };
});
