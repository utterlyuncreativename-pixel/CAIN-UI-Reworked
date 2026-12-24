import { setStress } from "./danger.mjs";
import { confirm } from "./links.mjs";

const MAX_MARKS = 13;
const FIRST_IMAGE = "systems/cain/assets/Talismans/Talisman-A-0.png";

const clamp = (value, max) => Math.min(max, Math.max(0, Math.trunc(Number(value)) || 0));

/**
 * An exorcist's execution talisman is their stress ("fill up your execution talisman ... go to 1 stress under maximum").
 * The system gives every character both, without linking them. Talismans have no ids, so it is known by the system's name.
 */
const isExecution = talisman => talisman?.name?.trim().toLowerCase() === "execution";
const executionIndex = talismans => talismans?.findIndex(isExecution) ?? -1;
const isLinked = (actor, index) => executionIndex(actor.system.talismans) === index;

/** As the system creates it, but already showing the character's stress. It comes first, as on a new character. */
const withExecution = (talismans, { value, max }) => {
  const talisman = { name: "Execution", imagePath: FIRST_IMAGE, currMarkAmount: 0, minMarkAmount: 0, maxMarkAmount: max };
  setMarks(talisman, clamp(value, max));
  return [talisman, ...talismans];
};

/** Give a character its Execution talisman back when it has none, for example from before it was protected. */
export async function ensureExecution(actor) {
  const { talismans, stress } = actor._source.system;
  if (executionIndex(talismans) < 0) await actor.update({ "system.talismans": withExecution(foundry.utils.deepClone(talismans ?? []), stress) });
}

const TILTS = [-6, 4, -3, 7, -8, 3, 6];

/**
 * The system has a picture for every number of marks, with the cuts crowded at the top. We show the unmarked
 * picture and draw the cuts ourselves, spread over the whole strip.
 */
export const talismanContext = actor => (actor.system.talismans ?? []).map((talisman, index) => {
  const { name, imagePath } = talisman;
  const linked = isLinked(actor, index), { stress } = actor.system;
  const max = linked ? stress.max : talisman.maxMarkAmount;
  const value = linked ? Math.min(stress.value, max) : talisman.currMarkAmount;
  return {
    index, name, value, max, linked, full: max > 0 && value >= max, image: imagePath?.replace(/-\d+\.png$/, "-0.png"),
    segments: Array.from({ length: max }, (_, i) => ({
      n: i + 1, on: i < value, top: Math.round(14 + (i + 0.5) / max * 72), tilt: TILTS[(i + index * 2) % TILTS.length]
    }))
  };
});

/** Change one talisman. The system stores them as a list without ids, so the whole list is saved. */
async function change(actor, index, fn, options) {
  const talismans = foundry.utils.deepClone(actor._source.system.talismans);
  if (!talismans[index]) return;
  fn(talismans[index]);
  await actor.update({ "system.talismans": talismans }, options);
}

/** The picture shows the marks: its file name ends in their number. */
function setMarks(talisman, marks) {
  talisman.currMarkAmount = marks;
  talisman.imagePath = talisman.imagePath?.replace(/-\d+\.png$/, `-${marks}.png`);
}

export function markTalisman(actor, index, step) {
  const { stress } = actor.system;
  if (isLinked(actor, index)) return setStress(actor, stress.value + step);
  return change(actor, index, talisman => setMarks(talisman, clamp(talisman.currMarkAmount + step, talisman.maxMarkAmount)));
}

/**
 * Keep the stored Execution talisman equal to stress, whoever changes either of them. Runs before an actor is saved
 * and adds to that same save. Stress wins, unless only the talisman was changed. A list without the talisman gets it back.
 */
export function syncExecution(actor, changes) {
  const old = actor._source.system, list = changes.system?.talismans, stress = changes.system?.stress;
  if (!list && !stress) return;
  let talismans = foundry.utils.deepClone(list ?? old.talismans);
  if (!Array.isArray(talismans)) return;
  if (executionIndex(talismans) < 0) talismans = withExecution(talismans, old.stress);
  const talisman = talismans[executionIndex(talismans)], before = old.talismans?.find(isExecution);
  let value = stress?.value ?? old.stress.value, max = stress?.max ?? old.stress.max;
  if (!stress && before && (talisman.currMarkAmount !== before.currMarkAmount || talisman.maxMarkAmount !== before.maxMarkAmount)) {
    max = talisman.maxMarkAmount;
    value = Math.min(talisman.currMarkAmount, max);
    foundry.utils.setProperty(changes, "system.stress", { value, max });
  }
  talisman.maxMarkAmount = max;
  setMarks(talisman, clamp(value, max));
  foundry.utils.setProperty(changes, "system.talismans", talismans);
}

// Rendering here would take the focus from the field the user moves to next.
export function renameTalisman(actor, index, name) {
  if (isLinked(actor, index)) return;
  if (isExecution({ name })) {
    ui.notifications.warn("Only the talisman that shows your stress can be called Execution.");
    return actor.sheet.render();
  }
  return change(actor, index, talisman => { talisman.name = name; }, { render: false });
}

export function resizeTalisman(actor, index, value) {
  if (isLinked(actor, index)) {
    const max = Math.max(1, clamp(value, MAX_MARKS));
    return actor.update({ "system.stress.max": max, "system.stress.value": Math.min(actor.system.stress.value, max) });
  }
  return change(actor, index, talisman => {
    talisman.maxMarkAmount = clamp(value, MAX_MARKS);
    if (talisman.currMarkAmount > talisman.maxMarkAmount) setMarks(talisman, talisman.maxMarkAmount);
  });
}

export const addTalisman = actor => actor.update({ "system.talismans": [
  ...foundry.utils.deepClone(actor._source.system.talismans),
  { name: "New talisman", imagePath: FIRST_IMAGE, currMarkAmount: 0, minMarkAmount: 0, maxMarkAmount: MAX_MARKS }
] });

export async function removeTalisman(actor, index) {
  if (isLinked(actor, index)) return;
  const name = actor.system.talismans[index]?.name;
  if (name === undefined || !(await confirm(actor, "Remove talisman", `Remove "${name || "Untitled talisman"}"? This cannot be undone.`))) return;
  await actor.update({ "system.talismans": actor._source.system.talismans.filter((_, i) => i !== index) });
}
