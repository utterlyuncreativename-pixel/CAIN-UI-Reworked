import { confirm, createIn, deleteCopies, entry, holds, ids, isCustom, linkId, openItem, originId, resolve } from "./links.mjs";
import { ownPicture } from "./item-search.mjs";
import { describe, plainText } from "./text.mjs";

const NONE = "INVALID";
export const PLAIN = "currentUnboldedAgendaTasks";
export const BOLD = "currentBoldedAgendaTasks";
export const ABILITIES = "currentAgendaAbilities";

export const AGENDA_TYPES = ["agenda", "agendaTask", "agendaAbility"];

export async function agendaContext(actor) {
  const currentId = actor.system.currentAgenda;
  const agenda = currentId === NONE ? null : resolve(actor, currentId);
  const task = async (field, id, bold) => ({
    ...entry(actor, field, id), bold, text: resolve(actor, id) ? await describe(actor, resolve(actor, id)) : "Missing task"
  });
  const ability = async id => ({
    ...entry(actor, ABILITIES, id), mark: "agenda", summary: plainText(resolve(actor, id)), description: await describe(actor, resolve(actor, id))
  });
  const missing = currentId !== NONE && !agenda;
  const tasks = await Promise.all([...ids(actor, PLAIN).map(id => task(PLAIN, id, false)), ...ids(actor, BOLD).map(id => task(BOLD, id, true))]);
  const abilities = await Promise.all(ids(actor, ABILITIES).map(ability));
  return {
    current: agenda ? { id: currentId, name: agenda.name, img: ownPicture(agenda), personal: isCustom(actor, currentId) } : null,
    // Tasks and abilities can be there without an agenda.
    missing, any: !!agenda || missing || tasks.length + abilities.length > 0, tasks, abilities
  };
}

/** As on the vanilla sheet: plain tasks are replaced, bold tasks are added to, abilities stay. */
async function setAgenda(actor, data) {
  const old = actor.system.currentAgenda;
  if (old === data._id) return;
  if (old !== NONE && !(await confirm("Change agenda",
    `Change to "${data.name}"? Its tasks replace the current plain tasks, including any you wrote or edited. Bold tasks and abilities stay.`))) return;
  const known = id => {
    if (resolve(actor, id)) return true;
    ui.notifications.warn("Some tasks of this agenda are not in this world. Import the Agendas compendium and keep document ids.");
    return false;
  };
  const replaced = ids(actor, PLAIN);
  const id = await linkId(actor, data);
  const bold = (data.system.boldedTasks ?? []).filter(known).filter(task => !holds(actor, BOLD, task));
  await actor.update({
    "system.currentAgenda": id,
    "system.agenda": data.system.agendaName || data.name,
    [`system.${PLAIN}`]: (data.system.unboldedTasks ?? []).filter(known),
    [`system.${BOLD}`]: [...ids(actor, BOLD), ...bold]
  });
  await deleteCopies(actor, [old, ...replaced]);
}

async function addTo(actor, field, data) {
  if (holds(actor, field, originId({ id: data._id, flags: data.flags }))) {
    ui.notifications.info(`${data.name} is already on this character.`);
    return;
  }
  const id = await linkId(actor, data);
  await actor.update({ [`system.${field}`]: [...ids(actor, field), id] });
}

/** Attach dropped or picked item data of one of the agenda types. */
export async function attachAgendaItem(actor, data) {
  if (data.type === "agenda") return setAgenda(actor, data);
  if (data.type === "agendaAbility") return addTo(actor, ABILITIES, data);
  return addTo(actor, data.system.isBold ? BOLD : PLAIN, data);
}

export async function removeAgenda(actor) {
  const id = actor.system.currentAgenda;
  const agenda = resolve(actor, id);
  if (!(await confirm("Remove agenda",
    `Remove ${agenda ? `"${agenda.name}"` : "the agenda"} with all its tasks and abilities? Tasks and abilities you wrote or edited are deleted for good.`))) return;
  const removed = [id, ...ids(actor, PLAIN), ...ids(actor, BOLD), ...ids(actor, ABILITIES)];
  const update = { "system.currentAgenda": NONE, [`system.${PLAIN}`]: [], [`system.${BOLD}`]: [], [`system.${ABILITIES}`]: [] };
  if (agenda && [agenda.name, agenda.system.agendaName].includes(actor.system.agenda)) update["system.agenda"] = "";
  await actor.update(update);
  await deleteCopies(actor, removed);
}

export async function createAgendaItem(actor, type) {
  if (type === "agendaTask") return createIn(actor, PLAIN, { type, name: "New task", system: { task: "New task" } });
  if (type === "agendaAbility") {
    return createIn(actor, ABILITIES, { type, name: "New ability", system: { abilityName: "New ability", abilityDescription: "" } });
  }
  const before = new Set(actor.items.keys());
  await setAgenda(actor, { type, name: "New agenda", system: { agendaName: "New agenda" } });
  if (!before.has(actor.system.currentAgenda)) await openItem(actor.items.get(actor.system.currentAgenda));
}

/** Keep the two task lists right however a personal copy is edited. */
export function registerAgendaHooks() {
  // Bold and plain tasks live in separate lists.
  Hooks.on("updateItem", async (item, changes, options, userId) => {
    const isBold = foundry.utils.getProperty(changes, "system.isBold");
    if (userId !== game.user.id || isBold === undefined || item.type !== "agendaTask" || item.parent?.type !== "character") return;
    const actor = item.parent;
    const [from, to] = isBold ? [PLAIN, BOLD] : [BOLD, PLAIN];
    if (!ids(actor, from).includes(item.id)) return;
    await actor.update({
      [`system.${from}`]: ids(actor, from).filter(id => id !== item.id),
      [`system.${to}`]: [...ids(actor, to), item.id]
    });
  });
}
