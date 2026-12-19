import { confirm } from "./links.mjs";

const MAX_MARKS = 13;
const FIRST_IMAGE = "systems/cain/assets/Talismans/Talisman-A-0.png";

const clamp = (value, max) => Math.min(max, Math.max(0, Math.trunc(Number(value)) || 0));

export const talismanContext = actor => (actor.system.talismans ?? []).map((talisman, index) => ({
  index, name: talisman.name, image: talisman.imagePath, value: talisman.currMarkAmount, max: talisman.maxMarkAmount,
  segments: Array.from({ length: talisman.maxMarkAmount }, (_, i) => ({ n: i + 1, on: i < talisman.currMarkAmount }))
}));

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

export const markTalisman = (actor, index, n) => change(actor, index, talisman =>
  setMarks(talisman, clamp(talisman.currMarkAmount === n ? n - 1 : n, talisman.maxMarkAmount)));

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
