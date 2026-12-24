import { POWERS } from "./blasphemy.mjs";
import { confirm, deleteCopies, embed, holds, ids, isCustom, named, originId, resolve } from "./links.mjs";
import { once, roll } from "./sin.mjs";
import { chatContent, describe, plainText, toChat } from "./text.mjs";

export const BOND_TYPES = ["bond"];
const MAX_LEVEL = 3;
// The system does not track which virtue an exorcist is bonding with this mission.
const MODULE = "cain-castle", ACTIVE = "activeBond";

// A plain copy: the system stores { bondId, currentLevel } with world ids.
const bondList = actor => (actor.system.bonds ?? []).map(({ bondId, currentLevel }) => ({ bondId, currentLevel }));
const find = (actor, id) => bondList(actor).find(bond => bond.bondId === id);
// The fallback is the vanilla sheet's.
const powerLevel = bond => bond.system.highBlasphemyLevel || 2;
const abilitiesOf = bond => (bond?.system.abilities ?? []).map(id => game.items.get(id)).filter(Boolean)
  .sort((a, b) => a.system.bondLevel - b.system.bondLevel);
const isActive = (actor, id) => actor.getFlag(MODULE, ACTIVE) === id;

/** The character's copies of the high blasphemy power a bond gives. */
const bondPowers = (actor, bond) => bond?.system.highBlasphemy
  ? ids(actor, POWERS).filter(id => {
    const item = resolve(actor, id);
    return item && originId(item) === bond.system.highBlasphemy;
  }) : [];

function costLabel({ system: s }) {
  if (!s.requiresPsycheBurst) return "";
  return s.psycheBurstCost ? `${s.psycheBurstCost} burst${s.psycheBurstCost > 1 ? "s" : ""}` : "All bursts, min 1";
}

const costFacts = ability => {
  const label = costLabel(ability);
  return label ? [{ label, star: ability.system.psycheBurstCost === 1 ? "one" : "many" }] : [];
};

export async function bondContext(actor) {
  const row = async ability => ({
    id: ability.id, name: ability.name, level: ability.system.bondLevel, cost: costLabel(ability), facts: [...costFacts(ability), { label: `Bond level ${ability.system.bondLevel}` }],
    description: await describe(actor, ability), summary: plainText(ability)
  });
  return {
    list: await Promise.all(bondList(actor).map(async ({ bondId, currentLevel }) => {
      const bond = resolve(actor, bondId);
      const unlocked = abilitiesOf(bond).filter(ability => ability.system.bondLevel <= currentLevel);
      return {
        id: bondId, name: bond?.name ?? "Missing bond", missing: !bond, img: bond?.img, virtue: bond?.system.virtueName,
        level: currentLevel, isMax: currentLevel >= MAX_LEVEL, active: isActive(actor, bondId),
        pips: Array.from({ length: MAX_LEVEL }, (_, i) => ({ n: i + 1, on: i < currentLevel })),
        strictures: bond?.system.strictures ?? [],
        // The locked ones are in the bond's details window.
        unlocked: await Promise.all(unlocked.map(row))
      };
    }))
  };
}

/** Attach dropped or picked bond data. The system looks bonds up among world items only. */
export async function attachBond(actor, data) {
  if (game.items.get(data._id)?.type !== "bond") {
    ui.notifications.warn(`${data.name} is not in this world. Import the Virtues compendium and keep document ids.`);
    return;
  }
  if (find(actor, data._id)) {
    ui.notifications.info(`${data.name} is already on this character.`);
    return;
  }
  await actor.update({ "system.bonds": [...bondList(actor), { bondId: data._id, currentLevel: 0 }] });
}

/** Ask before an edited high blasphemy power is deleted. */
async function mayLose(actor, powers) {
  const edited = powers.find(id => isCustom(actor, id));
  return !edited || confirm(actor, "Lower bond",
    `This takes away "${resolve(actor, edited).name}".`, { removed: powers, button: "Lower" });
}

/** As on the vanilla sheet, reaching the bond's power level gives its high blasphemy and dropping below takes it away. */
export async function setBondLevel(actor, id, wanted) {
  const entry = find(actor, id), bond = resolve(actor, id);
  if (!entry) return false;
  const level = Math.min(MAX_LEVEL, Math.max(0, wanted)), old = entry.currentLevel;
  const update = {};
  let lost = [];
  if (bond?.system.highBlasphemy) {
    const needed = powerLevel(bond), powerId = bond.system.highBlasphemy;
    if (level >= needed && old < needed && !holds(actor, POWERS, powerId)) {
      const power = game.items.get(powerId);
      if (power) update[`system.${POWERS}`] = [...ids(actor, POWERS), (await embed(actor, power.toObject(), powerId)).id];
      else ui.notifications.warn("This bond's high blasphemy is not in this world. Import the Virtues compendium and keep document ids.");
    } else if (level < needed && old >= needed) {
      lost = bondPowers(actor, bond);
      if (!(await mayLose(actor, lost))) return false;
      update[`system.${POWERS}`] = ids(actor, POWERS).filter(power => !lost.includes(power));
    }
  }
  update["system.bonds"] = bondList(actor).map(other => other.bondId === id ? { ...other, currentLevel: level } : other);
  await actor.update(update);
  await deleteCopies(actor, lost);
  return true;
}

export async function removeBond(actor, id) {
  const entry = find(actor, id), bond = resolve(actor, id);
  if (!entry) return;
  const powers = bond && entry.currentLevel >= powerLevel(bond) ? bondPowers(actor, bond) : [];
  const power = powers.length ? ` Its high blasphemy "${resolve(actor, powers[0]).name}" goes with it.` : "";
  if (!(await confirm(actor, "Remove bond", `Remove ${named(bond, "this bond")} and its level?${power}`, { removed: powers }))) return;
  await actor.update({
    "system.bonds": bondList(actor).filter(other => other.bondId !== id),
    [`system.${POWERS}`]: ids(actor, POWERS).filter(other => !powers.includes(other))
  });
  await deleteCopies(actor, powers);
  if (isActive(actor, id)) await actor.unsetFlag(MODULE, ACTIVE);
}

/** One virtue at a time, or none. */
export const toggleActiveBond = (actor, id) =>
  isActive(actor, id) ? actor.unsetFlag(MODULE, ACTIVE) : actor.setFlag(MODULE, ACTIVE, id);

/** The bond that surviving this mission would raise, with its level before and after, or null. */
export function activeBond(actor) {
  const entry = find(actor, actor.getFlag(MODULE, ACTIVE)), bond = entry && resolve(actor, entry.bondId);
  if (!bond || entry.currentLevel >= MAX_LEVEL) return null;
  return { id: entry.bondId, name: bond.name, from: entry.currentLevel, to: entry.currentLevel + 1 };
}

/** Surviving a mission while bonding raises the bond by one and ends the bonding. */
export const surviveMission = (actor, id) => once(actor, async () => {
  const entry = find(actor, id), bond = resolve(actor, id);
  if (!entry || !bond || !isActive(actor, id) || entry.currentLevel >= MAX_LEVEL) return;
  const level = entry.currentLevel + 1;
  if (!(await setBondLevel(actor, id, level))) return;
  await actor.unsetFlag(MODULE, ACTIVE);
  const gained = abilitiesOf(bond).filter(ability => ability.system.bondLevel === level);
  await toChat(actor, `<p><strong>${Handlebars.escapeExpression(bond.name)}: bond level ${level}</strong></p>${gained.map(ability => chatContent(actor, ability)).join("")}`);
});

/** Ignoring a stricture for an action roll costs 1d3 stress. */
export const breakStricture = actor => once(actor, async () => {
  const cost = await roll("1d3");
  const { value, max } = actor.system.stress;
  const total = Math.min(max, value + cost.total);
  await actor.update({ "system.stress.value": total });
  await cost.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `Stricture ignored: Stress now ${total}/${max}. This stress cannot be reduced or cause an injury.`
  });
});

const bondAbility = id => {
  const item = game.items.get(id);
  return item?.type === "bondAbility" ? item : null;
};

export async function bondAbilityToChat(actor, id) {
  const ability = bondAbility(id);
  if (ability) await toChat(actor, chatContent(actor, ability));
}

/** Spend an ability's bursts and show it. A cost of 0 means all that are left, at least one. */
export const useBondAbility = (actor, id) => once(actor, async () => {
  const ability = bondAbility(id);
  if (!ability?.system.requiresPsycheBurst) return;
  const left = Number(actor.system.psycheBurst.value) || 0;
  const cost = ability.system.psycheBurstCost || Math.max(1, left);
  if (cost > left) {
    ui.notifications.warn(`Not enough psyche bursts: ${left} left, ${cost} needed. Nothing was used.`);
    return;
  }
  await actor.update({ "system.psycheBurst.value": left - cost });
  await toChat(actor, `${chatContent(actor, ability)}<p><em>Spent ${cost} psyche burst${cost > 1 ? "s" : ""}, ${left - cost} left.</em></p>`);
});
