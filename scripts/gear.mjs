import { ownPicture } from "./symbols.mjs";
import { describe, plainText } from "./text.mjs";

/** The recreation passes come with wide photos, which are only a smudge in a row. */
export const gearPicture = item => item.img?.includes("/assets/Recreation/") ? "" : ownPicture(item);

const costs = ({ scripValue, kitPoint }) => [scripValue && `${scripValue} scrip`, kitPoint && `${kitPoint} KP`].filter(Boolean);

export const gearFacts = ({ system: s }) => [s.type, s.quantity > 1 && `x${s.quantity}`, ...costs(s)]
  .filter(Boolean).map(label => ({ label }));

/** What a gear item costs, on one line. */
export const gearCosts = item => costs(item.system).join(" / ");

export const gearContext = actor => Promise.all(actor.items.filter(item => item.type === "item").sort((a, b) => a.sort - b.sort)
  .map(async item => ({
    id: item.id, name: item.name, picture: gearPicture(item), quantity: item.system.quantity > 1 ? item.system.quantity : null,
    scrip: item.system.scripValue, kit: item.system.kitPoint,
    summary: [item.system.type, plainText(item)].filter(Boolean).join(" / "),
    // For narrow windows, which have no columns.
    more: gearCosts(item), description: await describe(actor, item)
  })));

// The world's types are typed by hand: "Consumable" and "Consumables", "Possession" and "Possesion".
const typeKey = type => (type ?? "").toLowerCase().trim().replace(/(.)\1+/g, "$1").replace(/s$/, "");

/** World items under the most common spelling of their type. */
export function gearByType(items) {
  const groups = new Map();
  for (const item of items) {
    const key = typeKey(item.system.type);
    if (!groups.has(key)) groups.set(key, { spellings: {}, items: [] });
    const group = groups.get(key), spelling = item.system.type?.trim() || "Other";
    group.spellings[spelling] = (group.spellings[spelling] ?? 0) + 1;
    group.items.push(item);
  }
  return [...groups.values()].map(({ spellings, items }) => ({
    title: Object.entries(spellings).sort((a, b) => b[1] - a[1])[0][0],
    items: items.sort((a, b) => a.name.localeCompare(b.name))
  })).sort((a, b) => a.title.localeCompare(b.title));
}
