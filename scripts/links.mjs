import { who } from "./roll-dialog.mjs";

/**
 * CAIN characters refer to agendas, tasks, abilities and so on by id, in fields under actor.system.
 * An id points at a personal copy embedded in the actor or, failing that, at a shared world item.
 */

const ORIGIN = "flags.cain.originWorldId";

/** Types that open in our own window, with a rich text editor, when they belong to a character. */
export const RICH_TYPES = ["item", "agenda", "agendaAbility", "agendaTask", "blasphemy", "blasphemyPower",
  "affliction", "sinMark", "sinMarkAbility"];
export const SHEET_ID = "cain-castle.CastleItemSheet";
const SHEET_FLAG = "flags.core.sheetClass";

/** Make new item data open in our window. */
export function withOurWindow(data) {
  if (!RICH_TYPES.includes(data.type)) return data;
  const copy = foundry.utils.deepClone(data);
  foundry.utils.setProperty(copy, SHEET_FLAG, SHEET_ID);
  return copy;
}

/** Open an embedded item. Copies made before this window existed are switched over first. */
export async function openItem(item) {
  if (item.isOwner && RICH_TYPES.includes(item.type) && !foundry.utils.getProperty(item, SHEET_FLAG)) await item.update({ [SHEET_FLAG]: SHEET_ID });
  item.sheet.render(true);
}

export const resolve = (actor, id) => actor.items.get(id) ?? game.items.get(id) ?? null;

/** The world item an item stands for: itself, or the one a personal copy was made from. */
export const originId = item => foundry.utils.getProperty(item, ORIGIN) ?? item.id;

export const ids = (actor, field) => [...(actor.system[field] ?? [])];

/** Whether a list already holds this world item or a personal copy of it. */
export function holds(actor, field, worldId) {
  return ids(actor, field).some(id => {
    const item = resolve(actor, id);
    return id === worldId || (item && originId(item) === worldId);
  });
}

// Renamed in v14.
const sameData = (a, b) => (foundry.utils.equals ?? foundry.utils.objectsEqual)(a, b);

/**
 * Whether an embedded item holds something that cannot simply be added again:
 * it was written on this character, or it differs from the world item it was copied from.
 */
export function isCustom(actor, id) {
  const item = actor.items.get(id);
  if (!item) return false;
  const origin = game.items.get(foundry.utils.getProperty(item, ORIGIN));
  return !origin || item.name !== origin.name || item.img !== origin.img
    || !sameData(item.toObject().system, origin.toObject().system);
}

/** What the templates need to show a list entry and its buttons. */
export function entry(actor, field, id) {
  const item = resolve(actor, id);
  return { id, field, name: item?.name ?? "Missing item", missing: !item, personal: isCustom(actor, id) };
}

export async function embed(actor, data, worldId) {
  const { _id, folder, ownership, sort, ...rest } = data;
  if (worldId) foundry.utils.setProperty(rest, ORIGIN, worldId);
  const [item] = await actor.createEmbeddedDocuments("Item", [withOurWindow(rest)]);
  return item;
}

/** The id to store for dropped or picked item data: the world item when there is one, else a new copy. */
export async function linkId(actor, data) {
  if (game.items.get(data._id)?.type === data.type) return data._id;
  return (await embed(actor, data)).id;
}

/** Store a new embedded item in a list, then open it. */
export async function createIn(actor, field, data) {
  const item = await embed(actor, data);
  await actor.update({ [`system.${field}`]: [...ids(actor, field), item.id] });
  await openItem(item);
}

function replaceId(value, from, to) {
  return value instanceof Array ? value.map(id => id === from ? to : id) : to;
}

/** Open an item for editing. A shared world item is first swapped for this character's own copy. */
export async function edit(actor, field, id) {
  let item = resolve(actor, id);
  if (!item) return;
  if (!actor.items.has(id)) {
    item = await embed(actor, item.toObject(), id);
    await actor.update({ [`system.${field}`]: replaceId(actor.system[field], id, item.id) });
  }
  await openItem(item);
}

/** Delete those of the given ids that are personal copies. Call after the actor stops using them. */
export async function deleteCopies(actor, removed) {
  const copies = [...new Set(removed)].filter(id => actor.items.has(id));
  if (copies.length) await actor.deleteEmbeddedDocuments("Item", copies);
}

/** A name for a question: quoted, or a stand-in when the item is missing. */
export const named = (item, fallback) => item ? `"${item.name}"` : fallback;

/** What goes along with something: " and its 3 abilities", or nothing. */
export const along = (count, one, many) => count ? ` and its ${count === 1 ? one : `${count} ${many}`}` : "";

/** The top of every question about removing something. It warns only about what really cannot be added again. */
export function question(actor, text, removed = []) {
  const escape = Handlebars.escapeExpression;
  const lost = removed.filter(id => isCustom(actor, id)).map(id => `"${actor.items.get(id).name}"`);
  return `${who(actor)}<p class="castle-question">${escape(text)}</p>${lost.length
    ? `<p class="castle-roll-description">Written or changed on this character, so it cannot be restored: ${escape(lost.join(", "))}.</p>` : ""}`;
}

/** Ask before something is removed. "removed" holds the ids of the items that go. */
export async function confirm(actor, title, text, { removed = [], button = "Remove", cancel = "Cancel" } = {}) {
  return await foundry.applications.api.DialogV2.wait({
    classes: ["castle-roll-dialog"],
    window: { title },
    position: { width: 380 },
    content: question(actor, text, removed),
    rejectClose: false,
    buttons: [{ action: "yes", label: button, class: "castle-paper", default: true }, { action: "cancel", label: cancel }]
  }) === "yes";
}

/** Take an entry off a list. Only something customised is lost for good, so only that asks first. */
export async function removeFrom(actor, field, id) {
  const item = resolve(actor, id);
  if (isCustom(actor, id) && !(await confirm(actor, "Remove", `Remove "${item.name}"?`, { removed: [id] }))) return;
  await actor.update({ [`system.${field}`]: ids(actor, field).filter(other => other !== id) });
  await deleteCopies(actor, [id]);
}

/** Types that carry their name twice: this sheet shows one, the vanilla sheet the other. */
const INNER_NAME = {
  agenda: "agendaName", agendaAbility: "abilityName", blasphemy: "blasphemyName", blasphemyPower: "powerName",
  affliction: "afflictionName", sinMarkAbility: "abilityName"
};

/** The header text that names these types, and the field that lists them. */
const HEADER = { agenda: ["agenda", "currentAgenda"], blasphemy: ["blasphemy", "currentBlasphemies"] };

/** Keep names in step when a character's own items are renamed: both names of the item, and the header. */
export function registerNameSync() {
  Hooks.on("preUpdateItem", (item, changes, options) => {
    const key = INNER_NAME[item.type];
    if (!key || item.parent?.type !== "character") return;
    const inner = foundry.utils.getProperty(changes, `system.${key}`);
    if (changes.name && changes.name !== item.name) foundry.utils.setProperty(changes, `system.${key}`, changes.name);
    else if (inner && inner !== item.system[key]) changes.name = inner;
    if (changes.name) options.castleOldName = item.name;
  });
  Hooks.on("updateItem", async (item, changes, options, userId) => {
    const [header, field] = HEADER[item.type] ?? [];
    const actor = item.parent;
    if (!header || !options.castleOldName || userId !== game.user.id || actor?.type !== "character") return;
    const list = [].concat(actor.system[field]);
    if (!list.includes(item.id)) return;
    const text = name => list.map(id => id === item.id ? name : resolve(actor, id)?.name).filter(Boolean).join(", ");
    // Leave it alone if someone typed their own.
    if (actor.system[header] === text(options.castleOldName)) await actor.update({ [`system.${header}`]: text(item.name) });
  });
}
