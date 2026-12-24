import { along, createIn, deleteCopies, embed, entry, holds, ids, linkId, named, openItem, originId, removeFrom, resolve } from "./links.mjs";
import { arrow } from "./danger.mjs";
import { option, who } from "./roll-dialog.mjs";
import { confirmLoss, offerSkill, raisesSkill } from "./skills.mjs";
import { chatContent, describe, plainText, toChat } from "./text.mjs";
import { TYPE_MARK, ownPicture } from "./symbols.mjs";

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
  const id = await linkId(actor, data);
  const update = { [`system.${field}`]: [...ids(actor, field), id] };
  if (data.type === "sinMarkAbility") {
    // An ability comes with the mark it belongs to.
    const mark = worldMarks().find(item => catalogue(item).includes(worldId));
    if (mark && !holds(actor, MARKS, mark.id)) update[`system.${MARKS}`] = [...ids(actor, MARKS), mark.id];
  }
  await actor.update(update);
  if (data.type === "sinMarkAbility") await offerSkill(actor, id);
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

/** Remove one ability. Only one that raised a skill needs more than any other list entry. */
export async function removeAbility(actor, id) {
  if (!raisesSkill(actor, id)) return removeFrom(actor, MARK_ABILITIES, id);
  const loss = await confirmLoss(actor, "Remove ability", `Remove "${resolve(actor, id).name}"?`, [id]);
  if (!loss) return;
  await actor.update({ ...loss, [`system.${MARK_ABILITIES}`]: ids(actor, MARK_ABILITIES).filter(other => other !== id) });
  await deleteCopies(actor, [id]);
}

export async function removeMark(actor, id) {
  const mark = resolve(actor, id);
  const gone = ids(actor, MARK_ABILITIES).filter(ability => {
    const item = resolve(actor, ability);
    return mark && item && isAbilityOf(mark, item);
  });
  const loss = await confirmLoss(actor, "Remove sin mark",
    `Remove ${named(mark, "this sin mark")}${along(gone.length, "ability", "abilities")}?`, [id, ...gone]);
  if (!loss) return;
  await actor.update({
    ...loss,
    [`system.${MARKS}`]: ids(actor, MARKS).filter(other => other !== id),
    [`system.${MARK_ABILITIES}`]: ids(actor, MARK_ABILITIES).filter(ability => !gone.includes(ability))
  });
  await deleteCopies(actor, [id, ...gone]);
}

export async function clearMarks(actor) {
  const loss = await confirmLoss(actor, "Clear sin marks", "Remove all sin marks and their abilities?",
    [...ids(actor, MARKS), ...ids(actor, MARK_ABILITIES)]);
  if (!loss) return;
  const removed = [...ids(actor, MARKS), ...ids(actor, MARK_ABILITIES)];
  await actor.update({ ...loss, [`system.${MARKS}`]: [], [`system.${MARK_ABILITIES}`]: [] });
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

/**
 * Gain an ability, then offer the skill rank it may give. That window can stay open, so it must not hold up other rolls.
 * @param {Function} [pay] Called once something was really gained.
 */
async function gainOnce(actor, fn, pay) {
  let ability = null;
  await once(actor, async () => { ability = await fn(); });
  if (!ability) return;
  await pay?.();
  await offerSkill(actor, ability);
}

const isComplete = async (actor, mark, title, rolls) => {
  if (missingAbilities(actor, mark).length) return false;
  await rollCard(actor, rolls, `<h3>${escape(title)}</h3><p>No abilities of ${escape(mark.name)} are left to gain.</p>`);
  return true;
};

/** Give an ability of a mark, and the mark itself if it is new. Returns the ability's id. */
async function giveAbility(actor, mark, ability, title, rolls, how) {
  await actor.update({
    ...(holds(actor, MARKS, originId(mark)) ? {} : { [`system.${MARKS}`]: [...ids(actor, MARKS), mark.id] }),
    [`system.${MARK_ABILITIES}`]: [...ids(actor, MARK_ABILITIES), ability]
  });
  await rollCard(actor, rolls, `<p><strong>${escape(title)}</strong></p><p><em>${how}</em></p>${chatContent(actor, resolve(actor, ability))}`);
  return ability;
}

/** Give a random ability of a mark that the character lacks. */
async function gainAbility(actor, mark, title, rolls, how) {
  if (await isComplete(actor, mark, title, rolls)) return null;
  const pool = missingAbilities(actor, mark), pick = await roll(`1d${pool.length}`);
  return giveAbility(actor, mark, pool[pick.total - 1], title, [...rolls, pick], how);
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
export const rollMark = actor => gainOnce(actor, async () => {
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
  return gainAbility(actor, own ?? mark, `Sin mark: ${mark.name}`, rolls,
    isSix ? "Rolled a 6: chosen mark." : `Rolled a ${first.total}: random mark.`);
});

async function chooseAbility(actor, mark) {
  const choices = missingAbilities(actor, mark).map(id => resolve(actor, id));
  return foundry.applications.api.DialogV2.wait({
    classes: ["castle-roll-dialog"],
    window: { title: `${mark.name} evolves` },
    position: { width: 440 },
    content: `${who(actor)}<p class="castle-roll-description">You have the rolled ability already, so choose a new one.</p>
      <div class="castle-roll-options">${choices.map((item, i) =>
    option("ability", `<strong>${escape(item.name)}</strong><br>${escape(plainText(item))}`, [], false, !i, item.id)).join("")}</div>`,
    rejectClose: false,
    buttons: [{ action: "choose", label: "Choose", class: "castle-paper", default: true, callback: (event, button) => button.form.elements.ability.value }]
  });
}

// Marks that rolled a duplicate while the choice was put off. The next click asks again instead of rolling anew.
const duplicates = new Set();

/** The marks that still have abilities to gain. */
export const evolvable = actor => ids(actor, MARKS).map(id => ({ id, item: resolve(actor, id) }))
  .filter(({ item }) => item && missingAbilities(actor, item).length).map(({ id, item }) => ({ id, name: item.name }));

/** Roll one of the mark's abilities. On a duplicate the player chooses. */
export const evolveMark = (actor, id, pay) => gainOnce(actor, async () => {
  const mark = resolve(actor, id), title = `${mark?.name} evolves`;
  if (!mark || !ids(actor, MARKS).includes(id) || await isComplete(actor, mark, title, [])) return null;
  const all = catalogue(mark).filter(ability => resolve(actor, ability)), key = `${actor.uuid} ${originId(mark)}`;
  const waiting = duplicates.has(key), die = waiting ? null : await roll(`1d${all.length}`), rolls = die ? [die] : [];
  const rolled = die && all[die.total - 1];
  if (rolled && !holds(actor, MARK_ABILITIES, rolled)) return giveAbility(actor, mark, rolled, title, rolls, `Rolled a ${die.total}.`);

  const missing = missingAbilities(actor, mark);
  const ability = missing.length === 1 ? missing[0] : await chooseAbility(actor, mark);
  if (!missing.includes(ability)) {
    duplicates.add(key);
    if (die) await rollCard(actor, rolls, `<h3>${escape(title)}</h3><p><em>Rolled a ${die.total}, a duplicate. The ability is still to be chosen.</em></p>`);
    return null;
  }
  duplicates.delete(key);
  return giveAbility(actor, mark, ability, title, rolls, die ? `Rolled a ${die.total}, a duplicate: chosen ability.` : "Chosen after a duplicate.");
}, pay);

/** Set sin from the tracker. Filling it opens the overflow window. */
export async function setSin(actor, wanted, ask = true) {
  const { value, max } = actor.system.sinOverflow;
  await actor.update({ "system.sinOverflow.value": wanted });
  if (ask && wanted > value && wanted >= max) await sinOverflow(actor);
}

/**
 * Roll 1d3 sin for each die and add it.
 * @returns {Promise<{full: boolean}|null>} Null when nothing was gained, because another roll was still going on.
 */
export async function gainSin(actor, dice = 1, reason = "Sin gained") {
  let result = null;
  await once(actor, async () => {
    const gained = await roll(`${dice}d3`);
    const { value, max } = actor.system.sinOverflow;
    const total = Math.min(max, value + gained.total);
    await actor.update({ "system.sinOverflow.value": total });
    result = { full: total >= max };
    await gained.toMessage({
      speaker: ChatMessage.getSpeaker({ actor }), flavor: `${reason}: now ${total}/${max}${result.full ? ". Sin overflows!" : ""}`
    });
  });
  return result;
}

export async function rollSin(actor) {
  if ((await gainSin(actor))?.full) await sinOverflow(actor);
}

const RESIST = 6, LOST_BOXES = 2;

// Resist rolls that are not settled yet, with the state they were made in. As long as nothing changed the result stands,
// and the next click goes on from there instead of rolling anew.
const resistRolls = new Map();
const sinState = ({ system: { sinOverflow, sinMarks } }) => `${sinOverflow.value}/${sinOverflow.max}/${sinMarks.length}`;
const keptRoll = actor => {
  const kept = resistRolls.get(actor.uuid);
  return kept?.state === sinState(actor) ? kept : null;
};

/** One step of the overflow window. Returns the pressed button, or null when it was put off. */
async function askOverflow(actor, text, buttons) {
  const id = `castle-overflow-${actor.id}`;
  await foundry.applications.instances.get(id)?.close();
  const action = await foundry.applications.api.DialogV2.wait({
    id,
    classes: ["castle-roll-dialog"],
    window: { title: "Sin overflow" },
    position: { width: 400 },
    content: `${who(actor)}${text}`,
    rejectClose: false,
    buttons: [...buttons, { action: "later", label: "Not now" }]
  });
  return action === "later" ? null : action;
}

/** Overflowing sin leaves a choice: give up to it, or resist. It is settled at the end of the scene, so it can wait. */
export async function sinOverflow(actor) {
  if (keptRoll(actor)) return rollResist(actor);
  const count = ids(actor, MARKS).length;
  const action = await askOverflow(actor, `<p class="castle-roll-description">If you give up, your exorcist turns into an Imago and you lose the character.</p>
    <p class="castle-pool">Resist: 1d6${count ? ` + ${count}` : ""}, ${RESIST} or less</p>`, [
    { action: "resist", label: "Resist", class: "castle-paper", default: true },
    { action: "giveUp", label: "Give up" }
  ]);
  if (action === "resist") await rollResist(actor);
  else if (action === "giveUp") await giveUp(actor);
}

// From here the character is the Admin's, so nothing on the sheet changes.
const giveUp = actor => toChat(actor, `<h3>Sin overflow</h3><p>${escape(actor.name)} gives up to sin.</p>`);

/** 1d6 + sin marks: 6 or less resists, and a natural 1 always does. */
export async function rollResist(actor) {
  if (!keptRoll(actor)) await once(actor, async () => {
    const count = ids(actor, MARKS).length;
    const result = await roll(`1d6 + ${count}`);
    const natural = result.dice[0].total === 1, passed = natural || result.total <= RESIST;
    await result.toMessage({
      speaker: ChatMessage.getSpeaker({ actor }),
      flavor: `<p>Resist roll: 1d6 + ${count} sin mark${count === 1 ? "" : "s"}, ${RESIST} or less resists</p>
        <p><strong>${passed ? `Resisted${natural ? ", a natural 1 always does" : ""}.` : "Not resisted."}</strong></p>`
    });
    resistRolls.set(actor.uuid, { state: sinState(actor), passed, total: result.total });
  });
  const kept = keptRoll(actor);
  if (!kept) return;
  if (kept.passed) return settleOverflow(actor);
  const action = await askOverflow(actor, `<p class="castle-pool castle-warning">Rolled ${kept.total}: not resisted</p>`,
    [{ action: "giveUp", label: "Give up", class: "castle-paper", default: true }]);
  if (action === "giveUp") await giveUp(actor);
}

/** What a resisted overflow costs. Every part can be left out. */
async function settleOverflow(actor) {
  const { DialogV2 } = foundry.applications.api;
  const id = `castle-overflow-${actor.id}`;
  await foundry.applications.instances.get(id)?.close();
  const read = form => ({ clear: form.elements.clear.checked, boxes: form.elements.boxes.checked, mark: form.elements.mark.checked });
  const outcome = ({ clear, boxes }) => {
    const { value, max } = actor.system.sinOverflow;
    const after = boxes ? Math.max(1, max - LOST_BOXES) : max;
    return { value: clear ? 0 : Math.min(value, after), max: after };
  };
  const describeSin = after => {
    const { value, max } = actor.system.sinOverflow;
    return arrow("Sin", `${value}/${max}`, `${after.value}/${after.max}`);
  };
  const choice = await DialogV2.wait({
    id,
    classes: ["castle-roll-dialog"],
    window: { title: "Sin resisted" },
    position: { width: 380 },
    content: `${who(actor)}<p class="castle-roll-description">Resisting an overflow leaves its trace.</p>
      <div class="castle-roll-options is-named">
        ${option("clear", "Clear all sin", [], false, true)}
        ${option("boxes", `Lose ${LOST_BOXES} sin boxes for good`, [], false, true)}
        ${option("mark", "Roll a sin mark", [], false, true)}
      </div>
      <div class="castle-pool" aria-live="polite"></div>`,
    rejectClose: false,
    buttons: [
      { action: "apply", label: "Apply", class: "castle-paper", default: true, callback: (event, button) => read(button.form) },
      { action: "cancel", label: "Not now", callback: () => null }
    ],
    // v13+ passes the dialog as the second argument; v12 passes its element.
    render: (event, target) => {
      const root = target.element ?? target;
      const form = root.querySelector("form") ?? root.closest("form");
      const refresh = () => { form.querySelector(".castle-pool").textContent = describeSin(outcome(read(form))); };
      form.addEventListener("input", refresh);
      refresh();
    }
  });
  if (!choice || typeof choice !== "object") return;
  resistRolls.delete(actor.uuid);
  const after = outcome(choice), text = describeSin(after);
  if (choice.clear || choice.boxes) {
    await actor.update({ "system.sinOverflow.value": after.value, "system.sinOverflow.max": after.max });
    await toChat(actor, `<h3>Sin resisted</h3><p>${text}</p>`);
  }
  if (choice.mark) await rollMark(actor);
}
