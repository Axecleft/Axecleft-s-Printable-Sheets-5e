// Axecleft's Printable Sheets 5e: everything the printed sheet shows, read from a dnd5e actor as the system prepared it
// (ability modifiers, saves, skill totals, AC, attacks, spell DCs…), so the paper matches the Foundry sheet.
// Each part is read on its own: a part that fails is left blank and logged, and the rest still prints.
import { t, MODULE_ID } from "./i18n.js";

const C = () => CONFIG.DND5E ?? {};
const loc = (k) => (k ? game.i18n.localize(k) : "");
const signed = (n) => { const v = Number(n) || 0; return v >= 0 ? `+${v}` : `−${Math.abs(v)}`; };
const num = (v) => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const boxes = (n, cap = 20) => Array.from({ length: Math.max(0, Math.min(cap, Number(n) || 0)) });
const warn = (part, err) => console.warn(`${MODULE_ID} | ${part}:`, err);
function safe(part, fn, fallback = null) {
  try { return fn(); } catch (err) { warn(part, err); return fallback; }
}
async function safeAsync(part, fn, fallback = null) {
  try { return await fn(); } catch (err) { warn(part, err); return fallback; }
}

/** The label of a trait key (a language, tool, weapon or armor proficiency…), through the system's own helper. */
function traitLabel(key, trait) {
  try {
    const T = globalThis.dnd5e?.documents?.Trait;
    const l = T?.keyLabel?.(key, { trait });
    if (l) return l;
  } catch (e) { /* fall through */ }
  const cfg = C()[{ languages: "languages", weapon: "weaponProficiencies", armor: "armorProficiencies", tool: "toolProficiencies", dr: "damageTypes", di: "damageTypes", dv: "damageTypes", ci: "conditionTypes" }[trait]] ?? {};
  const v = cfg[key];
  return (typeof v === "string" ? loc(v) : loc(v?.label)) || key;
}
function traitList(data, trait) {
  if (!data) return [];
  const out = [...(data.value ?? [])].map((k) => traitLabel(k, trait));
  if (data.custom) out.push(...String(data.custom).split(";").map((s) => s.trim()).filter(Boolean));
  return out;
}

/** dnd5e's rich text as plain, printable HTML: enrichers worked out for the actor, links and buttons turned into text. */
export async function printableHTML(html, doc) {
  if (!html) return "";
  const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  let out = html;
  try {
    out = await TE.enrichHTML(html, { rollData: doc?.getRollData?.() ?? {}, relativeTo: doc, secrets: false, documents: true, links: true, rolls: true });
  } catch (err) { warn("enrich", err); }
  const box = document.createElement("div");
  box.innerHTML = out;
  box.querySelectorAll("script, style, img, video, audio, iframe, button, i.fa-solid, i.fas, i.fa, .secret, [data-action='rollRequest'] i").forEach((el) => el.remove());
  box.querySelectorAll("a, span.content-link, .roll-link-group").forEach((el) => el.replaceWith(document.createTextNode(el.textContent)));
  box.querySelectorAll("[style]").forEach((el) => el.removeAttribute("style"));
  box.querySelectorAll("[class]").forEach((el) => { if (!["TABLE", "TR", "TD", "TH"].includes(el.tagName)) el.removeAttribute("class"); });
  box.querySelectorAll("p").forEach((p) => { if (!p.textContent.trim() && !p.querySelector("table")) p.remove(); });
  return box.innerHTML.trim();
}

/** Which rules the character is built with: its class, species and background items say (2014 or 2024), else the world's setting. */
export function rulesOf(actor) {
  const votes = { 2014: 0, 2024: 0 };
  for (const i of actor.items) {
    if (!["class", "subclass", "race", "background"].includes(i.type)) continue;
    const r = String(i.system?.source?.rules ?? "");
    if (r in votes) votes[r] += i.type === "class" ? 2 : 1;
  }
  if (votes[2024] !== votes[2014]) return votes[2024] > votes[2014] ? "2024" : "2014";
  return globalThis.dnd5e?.settings?.rulesVersion === "legacy" ? "2014" : "2024";
}

function usesOf(item) {
  const u = item.system?.uses;
  const max = num(u?.max);
  if (!max) return null;
  const periods = (u.recovery ?? []).map((r) => {
    const p = C().limitedUsePeriods?.[r.period];
    return loc(p?.abbreviation) || loc(p?.label) || r.period;
  }).filter(Boolean);
  return { max, boxes: boxes(max), per: periods.join(", ") };
}

function activitiesOf(item) {
  const acts = item.system?.activities;
  return acts ? [...(acts.values?.() ?? acts)] : [];
}
/** "+5", "DC 13 Dex", and the damage of an item's attack or save activities. */
function strikeOf(item, actor) {
  let hit = "", dmg = [];
  for (const a of activitiesOf(item)) {
    if (a.type === "attack" && !hit) hit = a.labels?.toHit ?? "";
    if (a.type === "save" && !hit) {
      const dc = a.save?.dc?.value ?? actor.system.attributes?.spell?.dc;
      const abl = [...(a.save?.ability ?? [])].map((k) => C().abilities?.[k]?.abbreviation ?? k).join("/");
      if (dc) hit = t("DC {dc} {ability}", { dc, ability: abl ? loc(abl) || abl.toUpperCase() : "" }).trim();
    }
    for (const d of a.labels?.damages ?? a.labels?.damage ?? []) if (d?.label && !dmg.includes(d.label)) dmg.push(d.label);
  }
  return { hit, dmg: dmg.join(" + ") };
}

function propertyLabels(item) {
  const props = item.system?.properties;
  if (!props) return [];
  const valid = item.system?.validProperties;
  return [...props].filter((p) => !valid || valid.has(p)).filter((p) => !["mgc"].includes(p))
    .map((p) => loc(C().itemProperties?.[p]?.label) || p);
}

function rangeText(item) {
  const r = item.system?.range;
  if (item.labels?.range) return item.labels.range;
  if (!r?.value) return r?.reach ? `${r.reach} ${r.units ?? "ft"}` : "";
  return r.long && r.long !== r.value ? `${r.value}/${r.long} ${r.units ?? "ft"}` : `${r.value} ${r.units ?? "ft"}`;
}

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const PROF_MARK = (v) => (v >= 2 ? "◉" : v >= 1 ? "●" : v > 0 ? "◐" : "○");

/** Build the printed sheet's data. options: { features: "full"|"short", spellText: bool } */
export async function buildData(actor, options = {}) {
  const sys = actor.system;
  const attr = sys.attributes ?? {};
  const rules = rulesOf(actor);
  const modern = rules === "2024";
  const opt = { features: "full", spellText: true, ...options };
  const d = { name: actor.name, rules, modern, generated: new Date().toLocaleDateString(game.i18n.lang) };

  // ---------- Identity ----------
  safe("identity", () => {
    const classes = Object.values(actor.classes ?? {}).sort((a, b) => (b.system.levels ?? 0) - (a.system.levels ?? 0));
    d.classes = classes.map((c) => `${c.name}${c.subclass ? ` (${c.subclass.name})` : ""} ${c.system.levels ?? ""}`.trim()).join(" / ");
    d.level = sys.details?.level ?? classes.reduce((n, c) => n + (c.system.levels ?? 0), 0);
    const species = actor.items.find((i) => i.type === "race");
    const bg = actor.items.find((i) => i.type === "background");
    d.species = species?.name ?? "";
    d.speciesLabel = modern ? t("Species") : t("Race");
    d.background = bg?.name ?? "";
    d.alignment = sys.details?.alignment ?? "";
    d.xp = sys.details?.xp?.value ?? "";
    d.xpNext = sys.details?.xp?.max ?? "";
    d.size = loc(C().actorSizes?.[sys.traits?.size]?.label) || "";
    const owner = game.users.find((u) => !u.isGM && actor.testUserPermission(u, "OWNER"));
    d.player = owner?.name ?? "";
  });

  // ---------- Abilities, saves, skills ----------
  safe("abilities", () => {
    const skillsBy = {};
    for (const [k, s] of Object.entries(sys.skills ?? {})) {
      const cfg = C().skills?.[k];
      (skillsBy[s.ability] ??= []).push({
        key: k, label: loc(cfg?.label) || k, total: signed(s.total ?? s.mod ?? 0), passive: s.passive,
        mark: PROF_MARK(s.value ?? s.proficient ?? 0), prof: (s.value ?? 0) > 0
      });
    }
    for (const list of Object.values(skillsBy)) list.sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang));
    d.abilities = ABILITIES.filter((k) => sys.abilities?.[k]).map((k) => {
      const a = sys.abilities[k];
      const cfg = C().abilities?.[k];
      const save = a.save?.value ?? a.save ?? a.mod;
      return {
        key: k, label: loc(cfg?.label) || k.toUpperCase(), abbr: (loc(cfg?.abbreviation) || k).toUpperCase(),
        score: a.value, mod: signed(a.mod), save: signed(save), saveMark: PROF_MARK(a.proficient ?? 0), saveProf: (a.proficient ?? 0) > 0,
        skills: skillsBy[k] ?? []
      };
    });
    const sk = sys.skills ?? {};
    d.passives = [["prc", t("Passive Perception")], ["ins", t("Passive Insight")], ["inv", t("Passive Investigation")]]
      .filter(([k]) => sk[k]).map(([k, label]) => ({ label, value: sk[k].passive }));
  });

  // ---------- Combat numbers ----------
  safe("vitals", () => {
    d.prof = signed(attr.prof ?? 2);
    d.ac = attr.ac?.value ?? "";
    d.init = signed(attr.init?.total ?? attr.init?.mod ?? 0);
    const hp = attr.hp ?? {};
    d.hp = { max: hp.max ?? hp.effectiveMax ?? "", value: hp.value ?? "", temp: hp.temp || "" };
    const mv = attr.movement ?? {};
    const speeds = mv.speeds ?? mv;
    const units = mv.units ?? "ft";
    const parts = [];
    for (const [k, v] of Object.entries(speeds ?? {})) {
      const n = num(v);
      if (!n || ["units", "hover", "special", "ignoredDifficultTerrain"].includes(k)) continue;
      const label = k === "walk" ? "" : (loc(C().movementTypes?.[k]?.label ?? C().movementTypes?.[k]) || k);
      parts.push(`${label ? `${label} ` : ""}${n} ${units}`);
    }
    if (mv.hover) parts.push(t("hover"));
    d.speed = parts.join(", ");
    d.walk = num(speeds?.walk) ?? "";
    const sn = attr.senses ?? {};
    const ranges = sn.ranges ?? sn;
    const senses = [];
    for (const [k, v] of Object.entries(ranges ?? {})) {
      const n = num(v);
      if (!n || ["units", "special"].includes(k)) continue;
      senses.push(`${loc(C().senses?.[k]?.label ?? C().senses?.[k]) || k} ${n} ${sn.units ?? units}`);
    }
    if (sn.special) senses.push(sn.special);
    d.senses = senses.join(", ");
    // Hit dice per die size (a multiclass character can have several)
    const hd = [];
    for (const c of Object.values(actor.classes ?? {})) {
      const den = c.system.hd?.denomination ?? c.system.hitDice;
      if (den) hd.push(`${c.system.levels}${String(den).startsWith("d") ? den : `d${den}`}`);
    }
    d.hitDice = hd.join(" + ");
    d.hitDiceBoxes = boxes(attr.hd?.max ?? d.level ?? 0);
    d.deathBoxes = boxes(3);
    d.inspirationLabel = modern ? t("Heroic Inspiration") : t("Inspiration");
    d.inspiration = !!attr.inspiration;
    d.exhaustion = attr.exhaustion || "";
    d.exhaustionMax = modern ? 10 : 6;
    d.spellDC = attr.spell?.dc ?? "";
    d.concentration = actor.statuses?.has?.("concentrating") ?? false;
  });

  // ---------- Proficiencies ----------
  safe("proficiencies", () => {
    const tr = sys.traits ?? {};
    d.armor = traitList(tr.armorProf, "armor").join(", ");
    d.weapons = traitList(tr.weaponProf, "weapon").join(", ");
    d.languages = traitList(tr.languages, "languages").join(", ");
    const tools = [];
    for (const [k, tool] of Object.entries(sys.tools ?? {})) {
      if (!(tool.value > 0)) continue;
      tools.push(`${traitLabel(k, "tool")} ${signed(tool.total ?? tool.mod ?? 0)}`);
    }
    d.tools = tools.join(", ");
    const dmgTxt = (k) => traitList(tr[k], k).join(", ");
    d.defenses = [[t("Resistances"), dmgTxt("dr")], [t("Immunities"), dmgTxt("di")], [t("Vulnerabilities"), dmgTxt("dv")], [t("Condition immunities"), traitList(tr.ci, "ci").join(", ")]]
      .filter(([, v]) => v).map(([label, value]) => ({ label, value }));
    // 2024: the weapons whose mastery the character can use
    const mastery = [...(tr.weaponProf?.mastery?.value ?? [])];
    d.masteries = mastery.map((k) => traitLabel(k, "weapon")).join(", ");
  });

  // ---------- Attacks: weapons first, then cantrips and features that attack or force a save ----------
  safe("attacks", () => {
    const known = new Set(sys.traits?.weaponProf?.mastery?.value ?? []);
    const rows = [];
    const weapons = actor.items.filter((i) => i.type === "weapon").sort((a, b) => (b.system.equipped ? 1 : 0) - (a.system.equipped ? 1 : 0));
    for (const w of weapons) {
      const { hit, dmg } = strikeOf(w, actor);
      const m = w.system.mastery;
      const masteryOk = m && (known.has(w.system.type?.baseItem) || known.has(w.system.type?.value));
      rows.push({
        name: w.name + (w.system.quantity > 1 ? ` (${w.system.quantity})` : ""), hit, dmg,
        notes: [rangeText(w), ...propertyLabels(w)].filter(Boolean).join(", "),
        mastery: masteryOk ? (loc(C().weaponMasteries?.[m]?.label) || m) : "", equipped: !!w.system.equipped
      });
    }
    for (const s of actor.items.filter((i) => i.type === "spell" && i.system.level === 0)) {
      const { hit, dmg } = strikeOf(s, actor);
      if (!hit && !dmg) continue;
      rows.push({ name: s.name, hit, dmg, notes: [t("Cantrip"), s.labels?.range].filter(Boolean).join(", "), mastery: "" });
    }
    for (const f of actor.items.filter((i) => i.type === "feat")) {
      const { hit, dmg } = strikeOf(f, actor);
      if (!hit || !dmg) continue;
      rows.push({ name: f.name, hit, dmg, notes: f.labels?.range ?? "", mastery: "" });
    }
    d.attacks = rows;
    d.showMastery = modern || rows.some((r) => r.mastery);
    d.attackBlanks = boxes(Math.max(0, 6 - rows.length));
  });

  // ---------- Features & traits, grouped by where they come from ----------
  await safeAsync("features", async () => {
    const groups = new Map();
    const order = ["class", "subclass", "race", "background", "feat", "supernatural", "other"];
    const groupLabel = {
      class: t("Class features"), subclass: t("Subclass features"), race: modern ? t("Species traits") : t("Racial traits"),
      background: t("Background"), feat: t("Feats"), supernatural: t("Supernatural gifts"), other: t("Other features")
    };
    const feats = actor.items.filter((i) => i.type === "feat").sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    for (const f of feats) {
      let g = f.system.type?.value || "other";
      if (!order.includes(g)) g = "other";
      if (g === "class" && f.system.requirements && Object.values(actor.subclasses ?? {}).some((s) => f.system.requirements.includes(s.name))) g = "subclass";
      const text = opt.features === "none" ? "" : await printableHTML(f.system.description?.value ?? "", f);
      const subtype = f.system.type?.subtype ? loc(C().featureTypes?.[g]?.subtypes?.[f.system.type.subtype]) : "";
      if (!groups.has(g)) groups.set(g, { label: groupLabel[g], items: [] });
      groups.get(g).items.push({
        name: f.name, source: f.system.requirements ?? "", subtype, uses: usesOf(f),
        activation: activitiesOf(f).map((a) => a.labels?.activation).find(Boolean) ?? "", text
      });
    }
    // The background's own feature (2014) lives in its description
    const bg = actor.items.find((i) => i.type === "background");
    d.backgroundText = bg && !modern && opt.features !== "none" ? await printableHTML(bg.system.description?.value ?? "", bg) : "";
    d.featureGroups = order.filter((g) => groups.has(g)).map((g) => groups.get(g));
    d.featureCount = feats.length;
  });

  // ---------- Equipment ----------
  safe("equipment", () => {
    const types = ["weapon", "equipment", "consumable", "tool", "loot", "container"];
    const items = actor.items.filter((i) => types.includes(i.type));
    const byContainer = new Map();
    for (const i of items) {
      const c = i.system.container ?? null;
      if (!byContainer.has(c)) byContainer.set(c, []);
      byContainer.get(c).push(i);
    }
    const rows = [];
    const add = (i, depth) => {
      const w = i.system.weight?.value ?? i.system.weight ?? 0;
      rows.push({
        name: i.name, qty: i.system.quantity ?? 1, weight: w ? Math.round(w * (i.system.quantity ?? 1) * 100) / 100 : "",
        equipped: !!i.system.equipped, attuned: !!i.system.attuned || i.system.attunement === "attuned",
        needsAttune: !!i.system.attunement && i.system.attunement !== "", depth, container: i.type === "container"
      });
      for (const c of byContainer.get(i.id) ?? []) add(c, depth + 1);
    };
    for (const i of byContainer.get(null) ?? []) add(i, 0);
    for (const [cid, list] of byContainer) if (cid && !items.some((i) => i.id === cid)) for (const i of list) add(i, 0);
    d.equipment = rows;
    d.equipmentBlanks = boxes(Math.max(0, 22 - rows.length));
    const cur = sys.currency ?? {};
    d.currency = ["pp", "gp", "ep", "sp", "cp"].map((k) => ({ key: k.toUpperCase(), value: cur[k] ?? 0 }));
    d.attunement = { value: attr.attunement?.value ?? 0, max: attr.attunement?.max ?? 3, boxes: boxes(attr.attunement?.max ?? 3) };
    const enc = attr.encumbrance ?? {};
    d.encumbrance = enc.max ? { value: Math.round((enc.value ?? 0) * 10) / 10, max: enc.max, units: enc.units ?? "lb" } : null;
  });

  // ---------- Personality and story ----------
  await safeAsync("story", async () => {
    const det = sys.details ?? {};
    d.personality = [[t("Personality traits"), det.trait], [t("Ideals"), det.ideal], [t("Bonds"), det.bond], [t("Flaws"), det.flaw]]
      .map(([label, v]) => ({ label, value: v ?? "" }));
    d.showPersonality = !modern || d.personality.some((p) => p.value);
    d.appearance = [[t("Age"), det.age], [t("Height"), det.height], [t("Weight"), det.weight], [t("Eyes"), det.eyes], [t("Hair"), det.hair], [t("Skin"), det.skin], [t("Gender"), det.gender], [t("Faith"), det.faith]]
      .filter(([, v]) => v).map(([label, value]) => ({ label, value }));
    d.backstory = await printableHTML(det.biography?.value ?? "", actor);
  });

  // ---------- Spellcasting ----------
  await safeAsync("spells", async () => {
    const spells = actor.items.filter((i) => i.type === "spell");
    if (!spells.length) { d.casting = null; return; }
    const casters = Object.values(actor.spellcastingClasses ?? {}).map((c) => {
      const sc = c.system.spellcasting ?? {};
      const abl = C().abilities?.[sc.ability];
      return {
        name: c.name, ability: loc(abl?.label) || sc.ability || "", dc: sc.save ?? attr.spell?.dc ?? "", attack: signed(sc.attack ?? attr.spell?.attack ?? 0),
        prepared: sc.preparation?.max ? `${sc.preparation.value ?? 0} / ${sc.preparation.max}` : ""
      };
    });
    if (!casters.length && attr.spellcasting) {
      const abl = C().abilities?.[attr.spellcasting];
      casters.push({ name: "", ability: loc(abl?.label) || attr.spellcasting, dc: attr.spell?.dc ?? "", attack: signed(attr.spell?.attack ?? 0), prepared: "" });
    }
    // Slots: the spell levels and the pact slots the actor has
    const slots = [];
    for (const [k, s] of Object.entries(sys.spells ?? {})) {
      const max = num(s?.max) ?? 0;
      if (!max) continue;
      const m = /^spell(\d)$/.exec(k);
      if (m) slots.push({ key: k, level: Number(m[1]), label: loc(C().spellLevels?.[m[1]]) || m[1], max, boxes: boxes(max) });
      else slots.push({ key: k, level: num(s.level) ?? 99, label: k === "pact" ? t("Pact slots (level {level})", { level: s.level ?? "?" }) : k, max, boxes: boxes(max), pact: k === "pact" });
    }
    slots.sort((a, b) => a.level - b.level);
    // Spells by level, with what a player needs at the table
    const methodLabel = (m) => loc(C().spellcasting?.[m]?.label) || m;
    const levels = new Map();
    const texts = [];
    const sorted = spells.sort((a, b) => (a.system.level - b.system.level) || a.name.localeCompare(b.name, game.i18n.lang));
    for (const s of sorted) {
      const L = s.system.level ?? 0;
      if (!levels.has(L)) levels.set(L, { level: L, label: L === 0 ? t("Cantrips") : (loc(C().spellLevels?.[L]) || String(L)), spells: [] });
      const props = s.system.properties ?? new Set();
      const { hit, dmg } = strikeOf(s, actor);
      const prepared = s.system.prepared ?? (s.system.preparation?.prepared ? 1 : 0);
      const method = s.system.method ?? s.system.preparation?.mode ?? "";
      const always = prepared === 2 || ["innate", "atwill", "always"].includes(method);
      const label = s.labels ?? {};
      const row = {
        name: s.name, time: label.activation ?? "", range: label.range ?? "", duration: label.duration ?? "",
        components: label.components?.vsm ?? "", materials: label.materials ?? "",
        conc: props.has?.("concentration") ?? false, ritual: props.has?.("ritual") ?? false,
        hit, dmg, school: label.school ?? "",
        prepared: L === 0 || always || prepared >= 1, always, mark: L === 0 ? "" : (always ? "★" : ""),
        method: ["spell", ""].includes(method) ? "" : methodLabel(method), uses: usesOf(s)
      };
      levels.get(L).spells.push(row);
      if (opt.spellText) texts.push({ ...row, levelLabel: L === 0 ? t("{school} cantrip", { school: row.school }) : t("Level {level} {school}", { level: L, school: row.school }), text: await printableHTML(s.system.description?.value ?? "", s) });
    }
    d.casting = {
      casters, slots, levels: [...levels.values()], texts,
      ritualNote: spells.some((s) => s.system.properties?.has?.("ritual")),
      blankRows: boxes(6)
    };
  });

  d.hasSpells = !!d.casting;
  // Lines for notes under the features list on page 1: fewer when the page is already full
  d.noteLines = boxes(Math.max(4, 26 - (d.attacks?.length ?? 0) - Math.ceil((d.featureCount ?? 0) / 2) - (d.casting ? 4 : 0) - (d.defenses?.length ?? 0)));
  return d;
}
