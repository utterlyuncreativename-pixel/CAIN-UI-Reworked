import { confirm, createIn, deleteCopies, embed, entry, holds, ids, linkId, openItem, originId, resolve } from "./links.mjs";
import { describe } from "./text.mjs";

export const BLASPHEMIES = "currentBlasphemies";
export const POWERS = "currentBlasphemyPowers";
export const BLASPHEMY_TYPES = ["blasphemy", "blasphemyPower"];

// The system lists a blasphemy's powers by world id. Powers written on the character have none,
// so they remember their blasphemy here.
const PARENT = "flags.cain-castle.blasphemy";

const catalogue = blasphemy => blasphemy?.system.powers ?? [];

export function belongsTo(blasphemy, power) {
  return catalogue(blasphemy).includes(originId(power))
    || foundry.utils.getProperty(power, PARENT) === originId(blasphemy);
}

/** The bond that gives a power, if this character has it. */
const bondOf = (actor, power) => (actor.system.bonds ?? []).map(({ bondId }) => resolve(actor, bondId))
  .find(bond => bond?.system.highBlasphemy === originId(power));

const ownedPowers = actor => ids(actor, POWERS).map(id => ({ id, item: resolve(actor, id) }));

const paid = s => s.psycheBurstCost || s.psycheBurstMultCost;
const labelled = s => !!(paid(s) || s.psycheBurstNoCost);

// Some active powers carry no cost label although they cost bursts, so only unlabelled passives are left out.
const usable = s => labelled(s) || !s.isPassive;

/** Powers for the psyche burst dialog. */
export const burstPowers = actor => ownedPowers(actor).map(power => power.item).filter(item => item && usable(item.system));

/** The cost a power's labels suggest. Labels can be wrong or missing, so it is only a starting point. */
export const suggestedCost = ({ system: s }) => ({ bursts: paid(s) ? 1 : 0, listed: labelled(s) });

// CAIN keeps range and duration among the keywords. Whatever these do not know stays with the other keywords.
const RANGE = /\b(distance|area|range|touch|self|adjacent|melee|extreme)\b|^(short|close|long|far)$/i;
const DURATION = /\b(instant|permanent|\d*scenes?|rest|missions?|hunt|action)\b/i;
const columnOf = label => RANGE.test(label) ? "range" : DURATION.test(label) ? "duration" : undefined;

/** A keyword entry often holds several, such as "Transmute, Touch, 1 scene, 1/rest." */
const keywordFacts = s => (s.keywords ?? []).flatMap(entry => entry.split(","))
  .map(word => word.trim().replace(/\.$/, "")).filter(Boolean).map(label => ({ label, column: columnOf(label) }));

/** What a power costs, what kind it is, and its keywords. Costs have a star: "free", "one" or "many". */
export const powerFacts = ({ system: s }) => [
  s.psycheBurstNoCost && { label: paid(s) ? "Free mode" : "Free", star: "free" },
  s.psycheBurstCost && { label: "1 burst", star: "one" },
  s.psycheBurstMultCost && { label: "Multiple bursts", star: "many" },
  !s.isPassive && !labelled(s) && { label: "No cost listed" },
  // Most passives already say so in their keywords.
  s.isPassive && !(s.keywords ?? []).some(keyword => /passive/i.test(keyword)) && { label: "Passive" },
  s.isHighBlasphemy && { label: "High blasphemy" },
  ...keywordFacts(s)
].filter(Boolean);

/** Facts sorted into the parts of a list row. The mark is the dearest cost: a free mode does not make a power free. */
function rowParts(item, facts) {
  const labels = column => facts.filter(fact => !fact.star && fact.column === column).map(fact => fact.label).join(", ");
  const costs = facts.filter(fact => fact.star);
  const range = labels("range"), duration = labels("duration"), sub = labels(undefined);
  return {
    range, duration, sub,
    // For narrow windows, which have no columns.
    more: [sub && (range || duration) ? " " : "", range, duration].filter(Boolean).join(" / "),
    star: costs.at(-1)?.star ?? (item.system.isPassive ? "passive" : "unknown"),
    cost: costs.map(fact => fact.label).join(", ")
  };
}

export async function blasphemyContext(actor) {
  const powerEntry = async id => {
    const item = resolve(actor, id);
    const row = entry(actor, POWERS, id);
    if (!item) return row;
    const bond = bondOf(actor, item);
    const facts = [...powerFacts(item), ...(bond ? [{ label: `Bond: ${bond.name}` }] : [])];
    return {
      ...row, ...rowParts(item, facts), facts, passive: item.system.isPassive, usesBurst: usable(item.system),
      description: await describe(actor, item)
    };
  };
  const owned = ownedPowers(actor);
  const list = ids(actor, BLASPHEMIES).map(id => ({ id, item: resolve(actor, id) }));
  const entries = powers => Promise.all(powers.map(power => powerEntry(power.id)));

  const blasphemies = await Promise.all(list.map(async ({ id, item }) => {
    const mine = await entries(owned.filter(power => item && power.item && belongsTo(item, power.item)));
    return {
      ...entry(actor, BLASPHEMIES, id), img: item?.img,
      powers: [...mine.filter(power => power.passive), ...mine.filter(power => !power.passive)]
    };
  }));
  const other = owned.filter(power => !power.item || !list.some(({ item }) => item && belongsTo(item, power.item)));
  return { list: blasphemies, other: await entries(other) };
}

/** What the "+" on the Blasphemy tab offers. */
export function blasphemyPicker(actor, add) {
  const held = item => item.type === "bond" ? (actor.system.bonds ?? []).some(({ bondId }) => bondId === item.id)
    : holds(actor, item.type === "blasphemy" ? BLASPHEMIES : POWERS, item.id);
  const others = type => game.items.filter(item => item.type === type && !held(item)).sort((a, b) => a.name.localeCompare(b.name));
  return {
    placeholder: "Search all blasphemies, bonds and powers",
    types: { blasphemy: "Blasphemies", bond: "Bonds", blasphemyPower: "Powers" },
    held, add,
    groups: () => [
      ...ids(actor, BLASPHEMIES).map(id => resolve(actor, id)).filter(Boolean).map(blasphemy => ({
        title: `More from ${blasphemy.name}`,
        items: catalogue(blasphemy).map(id => game.items.get(id)).filter(power => power && !held(power))
      })),
      { title: "Bonds", items: others("bond") },
      { title: "Blasphemies", items: others("blasphemy") }
    ],
    row: item => {
      if (item.type !== "blasphemyPower") return { sub: "", facts: [] };
      const facts = powerFacts(item), { star, sub, range, duration } = rowParts(item, facts);
      return { star, facts, sub: [sub, range, duration].filter(Boolean).join(" / ") };
    },
    write: [
      { label: "Power", create: () => createBlasphemyItem(actor, "blasphemyPower") },
      { label: "Blasphemy", create: () => createBlasphemyItem(actor, "blasphemy") }
    ]
  };
}

const names = actor => ids(actor, BLASPHEMIES).map(id => resolve(actor, id)?.name).filter(Boolean).join(", ");

/** Keep the header text in step, unless someone typed their own. */
function headerUpdate(actor, before, after) {
  return ["", before].includes(actor.system.blasphemy) ? { "system.blasphemy": after } : {};
}

async function addBlasphemy(actor, data) {
  if (holds(actor, BLASPHEMIES, originId({ id: data._id, flags: data.flags }))) {
    ui.notifications.info(`${data.name} is already on this character.`);
    return null;
  }
  const before = names(actor);
  const powers = (data.system.powers ?? []).map(id => resolve(actor, id));
  if (powers.includes(null)) {
    ui.notifications.warn("Some powers of this blasphemy are not in this world. Import the Blasphemies compendium and keep document ids.");
  }
  const id = await linkId(actor, data);
  const passives = [];
  for (const power of powers) {
    if (power?.system.isPassive && !holds(actor, POWERS, power.id)) passives.push((await embed(actor, power.toObject(), power.id)).id);
  }
  const blasphemies = [...ids(actor, BLASPHEMIES), id];
  await actor.update({
    [`system.${BLASPHEMIES}`]: blasphemies,
    [`system.${POWERS}`]: [...ids(actor, POWERS), ...passives],
    // As on the vanilla sheet: each blasphemy after the first raises the XP track by one.
    ...(blasphemies.length > 1 ? { "system.xp.max": Math.min(10, actor.system.xp.max + 1) } : {}),
    ...headerUpdate(actor, before, [before, data.name].filter(Boolean).join(", "))
  });
  return id;
}

/** Powers are always this character's own copies, as on the vanilla sheet. */
async function addPower(actor, data) {
  const worldId = originId({ id: data._id, flags: data.flags });
  if (holds(actor, POWERS, worldId)) {
    ui.notifications.info(`${data.name} is already on this character.`);
    return;
  }
  const power = await embed(actor, data, worldId);
  await actor.update({ [`system.${POWERS}`]: [...ids(actor, POWERS), power.id] });
}

/** Attach dropped or picked item data of one of the blasphemy types. */
export async function attachBlasphemyItem(actor, data) {
  if (data.type === "blasphemy") await addBlasphemy(actor, data);
  else await addPower(actor, data);
}

export async function removeBlasphemy(actor, id) {
  const item = resolve(actor, id);
  if (!(await confirm("Remove blasphemy",
    `Remove ${item ? `"${item.name}"` : "this blasphemy"} and all its powers? Powers you wrote or edited are deleted for good.`))) return;
  const before = names(actor);
  const count = ids(actor, BLASPHEMIES).length;
  if (!ids(actor, BLASPHEMIES).includes(id)) return;
  const gone = ownedPowers(actor).filter(power => item && power.item && belongsTo(item, power.item)).map(power => power.id);
  const left = ids(actor, BLASPHEMIES).filter(other => other !== id);
  await actor.update({
    [`system.${BLASPHEMIES}`]: left,
    [`system.${POWERS}`]: ids(actor, POWERS).filter(power => !gone.includes(power)),
    ...(count > 1 ? { "system.xp.max": Math.max(4, actor.system.xp.max - 1) } : {}),
    ...headerUpdate(actor, before, left.map(other => resolve(actor, other)?.name).filter(Boolean).join(", "))
  });
  await deleteCopies(actor, [id, ...gone]);
}

/** @param {string} [parentId] The blasphemy entry a new power is written for. */
export async function createBlasphemyItem(actor, type, parentId) {
  if (type === "blasphemy") {
    const id = await addBlasphemy(actor, { type, name: "New blasphemy", system: { blasphemyName: "New blasphemy" } });
    if (actor.items.has(id)) await openItem(actor.items.get(id));
    return;
  }
  const data = { type, name: "New power", system: { powerName: "New power", powerDescription: "" } };
  const parent = parentId && resolve(actor, parentId);
  if (parent) foundry.utils.setProperty(data, PARENT, originId(parent));
  await createIn(actor, POWERS, data);
}
