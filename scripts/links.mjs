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

async function embed(actor, data, worldId) {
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

/** Take an entry off a list. Only a personal copy is lost for good, so only that asks first. */
export async function removeFrom(actor, field, id) {
  const item = resolve(actor, id);
  if (actor.items.has(id) && !(await confirm("Delete personal copy",
    `"${item.name}" belongs to this character only. Deleting it cannot be undone.`))) return;
  await actor.update({ [`system.${field}`]: ids(actor, field).filter(other => other !== id) });
  await deleteCopies(actor, [id]);
}
