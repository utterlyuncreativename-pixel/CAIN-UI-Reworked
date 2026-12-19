/**
 * CAIN characters refer to agendas, tasks, abilities and so on by id, in fields under actor.system.
 * An id points at a personal copy embedded in the actor or, failing that, at a shared world item.
 */

const ORIGIN = "flags.cain.originWorldId";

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

/**
 * Whether an embedded item holds something that cannot simply be added again:
 * it was written on this character, or it differs from the world item it was copied from.
 */
export function isCustom(actor, id) {
  const item = actor.items.get(id);
  if (!item) return false;
  const origin = game.items.get(foundry.utils.getProperty(item, ORIGIN));
  return !origin || item.name !== origin.name || item.img !== origin.img
    || !foundry.utils.objectsEqual(item.toObject().system, origin.toObject().system);
}

/** What the templates need to show a list entry and its buttons. */
export function entry(actor, field, id) {
  const item = resolve(actor, id);
  return { id, field, name: item?.name ?? "Missing item", missing: !item, personal: isCustom(actor, id) };
}

export async function embed(actor, data, worldId) {
  const { _id, folder, ownership, sort, ...rest } = data;
  if (worldId) foundry.utils.setProperty(rest, ORIGIN, worldId);
  const [item] = await actor.createEmbeddedDocuments("Item", [rest]);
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
  item.sheet.render(true);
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
  item.sheet.render(true);
}

/** Delete those of the given ids that are personal copies. Call after the actor stops using them. */
export async function deleteCopies(actor, removed) {
  const copies = [...new Set(removed)].filter(id => actor.items.has(id));
  if (copies.length) await actor.deleteEmbeddedDocuments("Item", copies);
}

export async function confirm(title, text) {
  const escape = Handlebars.escapeExpression;
  return !!(await foundry.applications.api.DialogV2.confirm({
    window: { title }, content: `<p>${escape(text)}</p>`, rejectClose: false
  }));
}

/** Take an entry off a list. Only something customised is lost for good, so only that asks first. */
export async function removeFrom(actor, field, id) {
  const item = resolve(actor, id);
  if (isCustom(actor, id) && !(await confirm("Delete personal copy",
    `"${item.name}" belongs to this character only. Deleting it cannot be undone.`))) return;
  await actor.update({ [`system.${field}`]: ids(actor, field).filter(other => other !== id) });
  await deleteCopies(actor, [id]);
}

/** Types that carry their name twice: this sheet shows one, the vanilla sheet the other. */
const INNER_NAME = {
  agenda: "agendaName", agendaAbility: "abilityName", blasphemy: "blasphemyName", blasphemyPower: "powerName"
};

/** Keep both names of a character's own items equal, whichever one is edited. */
export function registerNameSync() {
  Hooks.on("preUpdateItem", (item, changes) => {
    const key = INNER_NAME[item.type];
    if (!key || item.parent?.type !== "character") return;
    const inner = foundry.utils.getProperty(changes, `system.${key}`);
    if (changes.name && changes.name !== item.name) foundry.utils.setProperty(changes, `system.${key}`, changes.name);
    else if (inner && inner !== item.system[key]) changes.name = inner;
  });
}
