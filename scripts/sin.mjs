import { confirm, createIn, deleteCopies, embed, entry, holds, ids, linkId, openItem, originId, resolve } from "./links.mjs";
import { who } from "./roll-dialog.mjs";
import { chatContent, describe, plainText } from "./text.mjs";
import { TYPE_MARK, ownPicture } from "./item-search.mjs";

export const AFFLICTIONS = "afflictions";
export const MARKS = "sinMarks";
export const MARK_ABILITIES = "sinMarkAbilities";
export const SIN_TYPES = ["affliction", "sinMark", "sinMarkAbility"];

const FIELD = { affliction: AFFLICTIONS, sinMark: MARKS, sinMarkAbility: MARK_ABILITIES };

// A mark lists its abilities by world id. Abilities written on the character have none, so they
// remember their mark here.
const PARENT = "flags.cain-castle.sinMark";

const escape = text => Handlebars.escapeExpression(text);
export const catalogue = mark => mark?.system.abilities ?? [];
const worldMarks = () => game.items.filter(item => item.type === "sinMark").sort((a, b) => a.name.localeCompare(b.name));
const worldIdOf = data => originId({ id: data._id, flags: data.flags });

/** Whether a sin mark ability is one of this mark's. */
export function isAbilityOf(mark, ability) {
  return catalogue(mark).includes(originId(ability)) || foundry.utils.getProperty(ability, PARENT) === originId(mark);
}

/** The abilities of a mark that this character could still gain. */
const missingAbilities = (actor, mark) => catalogue(mark).filter(id => resolve(actor, id) && !holds(actor, MARK_ABILITIES, id));

export async function sinContext(actor) {
  const row = async (field, id) => {
    const item = resolve(actor, id);
    return {
      ...entry(actor, field, id), summary: plainText(item), description: await describe(actor, item),
      // An affliction's picture shows the kind of sin it comes from. Abilities only repeat their mark's.
      mark: item && TYPE_MARK[item.type], picture: item && field === AFFLICTIONS ? ownPicture(item) : ""
    };
  };
  const rows = (field, list) => Promise.all(list.map(id => row(field, id)));
  const marks = ids(actor, MARKS).map(id => ({ id, item: resolve(actor, id) }));
  const abilities = ids(actor, MARK_ABILITIES).map(id => ({ id, item: resolve(actor, id) }));
  const of = mark => abilities.filter(({ item }) => mark && item && isAbilityOf(mark, item)).map(ability => ability.id);
  const homeless = abilities.filter(({ item }) => !item || !marks.some(mark => mark.item && isAbilityOf(mark.item, item)));
  return {
    // The GM tools can add the same affliction twice.
    afflictions: await rows(AFFLICTIONS, [...new Set(ids(actor, AFFLICTIONS))]),
    marks: await Promise.all(marks.map(async ({ id, item }) => ({
      ...entry(actor, MARKS, id), img: item && ownPicture(item),
      abilities: await rows(MARK_ABILITIES, of(item)), canEvolve: missingAbilities(actor, item).length > 0
    }))),
    other: await rows(MARK_ABILITIES, homeless.map(ability => ability.id))
  };
}

/** Attach dropped or picked item data of one of the sin types. */
export async function attachSinItem(actor, data) {
  const field = FIELD[data.type], worldId = worldIdOf(data);
  if (holds(actor, field, worldId)) {
    ui.notifications.info(`${data.name} is already on this character.`);
    return;
  }
  const update = { [`system.${field}`]: [...ids(actor, field), await linkId(actor, data)] };
  if (data.type === "sinMarkAbility") {
    // An ability comes with the mark it belongs to.
    const mark = worldMarks().find(item => catalogue(item).includes(worldId));
    if (mark && !holds(actor, MARKS, mark.id)) update[`system.${MARKS}`] = [...ids(actor, MARKS), mark.id];
  }
  await actor.update(update);
}

/** @param {string} [parentId] The sin mark entry a new ability is written for. */
export async function createSinItem(actor, type, parentId) {
  if (type === "affliction") {
    return createIn(actor, AFFLICTIONS, { type, name: "New affliction", system: { afflictionName: "New affliction", afflictionDescription: "" } });
  }
  if (type === "sinMark") {
    // A mark has no text to edit, only a name and an image.
    const item = await embed(actor, { type, name: "New sin mark", system: { bodyPartName: "New sin mark" } });
    await actor.update({ [`system.${MARKS}`]: [...ids(actor, MARKS), item.id] });
    return openItem(item);
  }
  const data = { type, name: "New ability", system: { abilityName: "New ability", abilityDescription: "" } };
  const parent = parentId && resolve(actor, parentId);
  if (parent) {
    data.system.bodyPartName = parent.name;
    foundry.utils.setProperty(data, PARENT, originId(parent));
  }
  return createIn(actor, MARK_ABILITIES, data);
}

export async function removeMark(actor, id) {
  const mark = resolve(actor, id);
  if (!(await confirm("Remove sin mark",
    `Remove ${mark ? `"${mark.name}"` : "this sin mark"} and all its abilities? Abilities you wrote or edited are deleted for good.`))) return;
  const gone = ids(actor, MARK_ABILITIES).filter(ability => {
    const item = resolve(actor, ability);
    return mark && item && isAbilityOf(mark, item);
  });
  await actor.update({
    [`system.${MARKS}`]: ids(actor, MARKS).filter(other => other !== id),
    [`system.${MARK_ABILITIES}`]: ids(actor, MARK_ABILITIES).filter(ability => !gone.includes(ability))
  });
  await deleteCopies(actor, [id, ...gone]);
}

export async function clearMarks(actor) {
  if (!(await confirm("Clear sin marks",
    "Remove all sin marks and their abilities? Anything you wrote or edited is deleted for good."))) return;
  const removed = [...ids(actor, MARKS), ...ids(actor, MARK_ABILITIES)];
  await actor.update({ [`system.${MARKS}`]: [], [`system.${MARK_ABILITIES}`]: [] });
  await deleteCopies(actor, removed);
}

export const roll = async formula => {
  const result = new Roll(formula);
  await result.evaluate();
  return result;
};

/** A chat card that also carries its dice, so they sound and show like any other roll. */
const rollCard = (actor, rolls, content) =>
  ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), rolls, sound: CONFIG.sounds.dice, content });

// A second click while dice are being rolled could hand out the same ability twice.
const rolling = new Set();
export async function once(actor, fn) {
  if (rolling.has(actor.uuid)) return;
  rolling.add(actor.uuid);
  try { await fn(); } finally { rolling.delete(actor.uuid); }
}

/** Give a random ability of a mark that the character lacks, and the mark itself if it is new. */
async function gainAbility(actor, mark, title, rolls, how) {
  const note = how ? `<p><em>${how}</em></p>` : "";
  const pool = missingAbilities(actor, mark);
  if (!pool.length) {
    await rollCard(actor, rolls, `<h3>${escape(title)}</h3>${note}<p>No abilities of ${escape(mark.name)} are left to gain.</p>`);
    return;
  }
  const pick = await roll(`1d${pool.length}`);
  const ability = pool[pick.total - 1];
  const isNew = !holds(actor, MARKS, originId(mark));
  await actor.update({
    ...(isNew ? { [`system.${MARKS}`]: [...ids(actor, MARKS), mark.id] } : {}),
    [`system.${MARK_ABILITIES}`]: [...ids(actor, MARK_ABILITIES), ability]
  });
  await rollCard(actor, [...rolls, pick], `<p><strong>${escape(title)}</strong></p>${note}${chatContent(actor, resolve(actor, ability))}`);
}

async function chooseMark(actor, marks) {
  const options = marks.map(mark =>
    `<option value="${mark.id}">${escape(mark.name)}${holds(actor, MARKS, mark.id) ? " (owned)" : ""}</option>`).join("");
  const id = await foundry.applications.api.DialogV2.wait({
    classes: ["castle-roll-dialog"],
    window: { title: "Rolled a 6" },
    position: { width: 340 },
    content: `${who(actor)}<div class="castle-fields"><label><span>Sin mark</span><select name="mark">${options}</select></label></div>`,
    rejectClose: false,
    buttons: [{ action: "choose", label: "Choose", class: "castle-paper", default: true, callback: (event, button) => button.form.elements.mark.value }]
  });
  return marks.find(mark => mark.id === id);
}

// Characters that rolled a 6 and closed the dialog without choosing. The 6 stays theirs, so the next click asks again.
const choosing = new Set();

/** As on the vanilla sheet: on a 6 the player picks the mark, otherwise it is random. */
export const rollMark = actor => once(actor, async () => {
  const marks = worldMarks().filter(mark => catalogue(mark).length);
  if (!marks.length) {
    ui.notifications.warn("There are no sin marks in this world. Import the Sin Marks compendium and keep document ids.");
    return;
  }
  const waiting = choosing.has(actor.uuid);
  const first = waiting ? null : await roll("1d6");
  // The dice of an earlier 6 are in the chat already.
  const rolls = first ? [first] : [];
  const isSix = waiting || first.total === 6;
  let mark;
  if (isSix) {
    mark = await chooseMark(actor, marks);
    if (!mark) {
      choosing.add(actor.uuid);
      if (!waiting) await rollCard(actor, rolls, "<h3>Sin mark</h3><p><em>Rolled a 6. The mark is still to be chosen.</em></p>");
      return;
    }
    choosing.delete(actor.uuid);
  } else {
    const pick = await roll(`1d${marks.length}`);
    rolls.push(pick);
    mark = marks[pick.total - 1];
  }
  // The character may have its own version of this mark.
  const own = ids(actor, MARKS).map(id => resolve(actor, id)).find(item => item && originId(item) === mark.id);
  await gainAbility(actor, own ?? mark, `Sin mark: ${mark.name}`, rolls,
    isSix ? "Rolled a 6: chosen mark." : `Rolled a ${first.total}: random mark.`);
});

export const evolveMark = (actor, id) => once(actor, async () => {
  const mark = resolve(actor, id);
  if (mark && ids(actor, MARKS).includes(id)) await gainAbility(actor, mark, `${mark.name} evolves`, [], "");
});

export const rollSin = actor => once(actor, async () => {
  const gained = await roll("1d3");
  const { value, max } = actor.system.sinOverflow;
  const total = Math.min(max, value + gained.total);
  await actor.update({ "system.sinOverflow.value": total });
  const full = total >= max;
  await gained.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }), flavor: `Sin gained: now ${total}/${max}${full ? ". At risk of sin overflow!" : ""}`
  });
  if (full) ui.notifications.warn(`${actor.name} is at risk of sin overflow: ${total}/${max}.`);
});

export async function rollResist(actor) {
  const count = ids(actor, MARKS).length;
  const result = await roll(`1d6 + ${count}`);
  await result.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }), flavor: `Resist roll: 1d6 + ${count} sin mark${count === 1 ? "" : "s"}`
  });
}
