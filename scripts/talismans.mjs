import { confirm } from "./links.mjs";

const MAX_MARKS = 13;
const FIRST_IMAGE = "systems/cain/assets/Talismans/Talisman-A-0.png";

const clamp = (value, max) => Math.min(max, Math.max(0, Math.trunc(Number(value)) || 0));

const TILTS = [-6, 4, -3, 7, -8, 3, 6];

/**
 * The system has a picture for every number of marks, with the cuts crowded at the top. We show the unmarked
 * picture and draw the cuts ourselves, spread over the whole strip.
 */
export const talismanContext = actor => (actor.system.talismans ?? []).map((talisman, index) => {
  const { name, imagePath, currMarkAmount: value, maxMarkAmount: max } = talisman;
  return {
    index, name, value, max, full: max > 0 && value >= max, image: imagePath?.replace(/-\d+\.png$/, "-0.png"),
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

export const markTalisman = (actor, index, step) => change(actor, index, talisman =>
  setMarks(talisman, clamp(talisman.currMarkAmount + step, talisman.maxMarkAmount)));

// Rendering here would take the focus from the field the user moves to next.
export const renameTalisman = (actor, index, name) => change(actor, index, talisman => { talisman.name = name; }, { render: false });

export const resizeTalisman = (actor, index, value) => change(actor, index, talisman => {
  talisman.maxMarkAmount = clamp(value, MAX_MARKS);
  if (talisman.currMarkAmount > talisman.maxMarkAmount) setMarks(talisman, talisman.maxMarkAmount);
});

export const addTalisman = actor => actor.update({ "system.talismans": [
  ...foundry.utils.deepClone(actor._source.system.talismans),
  { name: "New talisman", imagePath: FIRST_IMAGE, currMarkAmount: 0, minMarkAmount: 0, maxMarkAmount: MAX_MARKS }
] });

export async function removeTalisman(actor, index) {
  const name = actor.system.talismans[index]?.name;
  if (name === undefined || !(await confirm("Delete talisman", `Delete "${name || "Untitled talisman"}"? This cannot be undone.`))) return;
  await actor.update({ "system.talismans": actor._source.system.talismans.filter((_, i) => i !== index) });
}
