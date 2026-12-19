import { confirm, createIn, deleteCopies, holds, ids, linkId, originId, resolve } from "./links.mjs";

const NONE = "INVALID";
export const PLAIN = "currentUnboldedAgendaTasks";
export const BOLD = "currentBoldedAgendaTasks";
export const ABILITIES = "currentAgendaAbilities";

export const AGENDA_TYPES = ["agenda", "agendaTask", "agendaAbility"];

/** CAIN text as HTML: CAT values filled in by the system, then inline rolls and links. */
async function describe(actor, text) {
  const TextEditor = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  const html = window.formatCatText(text ?? "", actor.system.CATLEVEL.value);
  return TextEditor.enrichHTML(html, { rollData: actor.getRollData(), relativeTo: actor });
}

export async function agendaContext(actor, collapsed) {
  const currentId = actor.system.currentAgenda;
  const agenda = currentId === NONE ? null : resolve(actor, currentId);
  const entry = (field, id) => {
    const item = resolve(actor, id);
    return { id, field, name: item?.name ?? "Missing item", missing: !item, personal: actor.items.has(id) };
  };
  const task = (field, bold) => ids(actor, field).map(id => ({
    ...entry(field, id), bold, text: resolve(actor, id)?.system.task ?? "Missing task"
  }));
  const ability = async (id, owned) => ({
    ...entry(ABILITIES, id), open: owned && !collapsed.has(id),
    description: await describe(actor, resolve(actor, id)?.system.abilityDescription)
  });
  const available = (agenda?.system.abilities ?? []).filter(id => resolve(actor, id) && !holds(actor, ABILITIES, id));
  return {
    current: agenda ? { id: currentId, name: agenda.name, img: agenda.img } : null,
    missing: currentId !== NONE && !agenda,
    tasks: [...task(PLAIN, false), ...task(BOLD, true)],
    abilities: await Promise.all(ids(actor, ABILITIES).map(id => ability(id, true))),
    available: await Promise.all(available.map(id => ability(id, false)))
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
  if (!before.has(actor.system.currentAgenda)) actor.items.get(actor.system.currentAgenda)?.sheet.render(true);
}

/** Chat text for a task or an ability. Foundry enriches inline rolls when it shows the message. */
export function agendaChatContent(actor, item) {
  const text = item.type === "agendaTask" ? item.system.task : item.system.abilityDescription;
  const body = window.formatCatText(text, actor.system.CATLEVEL.value);
  if (item.type === "agendaTask") return `<h3>Agenda task</h3><p>${item.system.isBold ? `<b>${body}</b>` : body}</p>`;
  return `<h3>${Handlebars.escapeExpression(item.name)}</h3><p>${body}</p>`;
}

const isPersonal = (item, type) => item.type === type && item.parent?.type === "character";

/** Keep personal copies consistent however they are edited. */
export function registerAgendaHooks() {
  // Abilities carry two names; this sheet shows one and the vanilla sheet the other.
  Hooks.on("preUpdateItem", (item, changes) => {
    if (!isPersonal(item, "agendaAbility")) return;
    const inner = foundry.utils.getProperty(changes, "system.abilityName");
    if (changes.name && changes.name !== item.name) foundry.utils.setProperty(changes, "system.abilityName", changes.name);
    else if (inner && inner !== item.system.abilityName) changes.name = inner;
  });
  // Bold and plain tasks live in separate lists.
  Hooks.on("updateItem", async (item, changes, options, userId) => {
    const isBold = foundry.utils.getProperty(changes, "system.isBold");
    if (userId !== game.user.id || isBold === undefined || !isPersonal(item, "agendaTask")) return;
    const actor = item.parent;
    const [from, to] = isBold ? [PLAIN, BOLD] : [BOLD, PLAIN];
    if (!ids(actor, from).includes(item.id)) return;
    await actor.update({
      [`system.${from}`]: ids(actor, from).filter(id => id !== item.id),
      [`system.${to}`]: [...ids(actor, to), item.id]
    });
  });
}
