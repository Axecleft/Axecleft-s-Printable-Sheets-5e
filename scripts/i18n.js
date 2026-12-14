// Axecleft's Printable Sheets 5e: translation. The texts are written in English; lang/<code>.json holds
// "English text": "translation" (template.json lists every text). The file for the world's language is read at setup.
export const MODULE_ID = "axeclefts-printable-sheets-5e";
let table = {};
const fill = (text, data) => String(text ?? "").replace(/\{(\w+)\}/g, (m, k) => (data && data[k] !== undefined && data[k] !== null ? String(data[k]) : m));
/** "English text {name}" → the text in the world's language, else the English. */
export function t(text, data) {
  const tr = table[text];
  return fill(typeof tr === "string" && tr ? tr : text, data);
}
/** Read lang/<world language>.json if this module has one. */
export async function loadLanguage() {
  const lang = game.i18n.lang;
  if (!lang || lang === "en") return;
  const known = game.modules.get(MODULE_ID)?.flags?.[MODULE_ID]?.languages ?? [];
  if (!known.includes(lang)) return;
  try {
    const r = await fetch(`modules/${MODULE_ID}/lang/${lang}.json`);
    if (r.ok) table = await r.json();
  } catch (e) { console.warn(`${MODULE_ID} | language file`, e); }
}
