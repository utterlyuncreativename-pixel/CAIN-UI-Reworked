import { ABILITIES, createAgendaItem } from "./agenda.mjs";
import { BLASPHEMIES, POWERS, catalogue, createBlasphemyItem, powerFacts, rowParts } from "./blasphemy.mjs";
import { gearByType, gearCosts, gearFacts, gearPicture } from "./gear.mjs";
import { holds, ids, originId, resolve } from "./links.mjs";
import { AFFLICTIONS, MARKS, MARK_ABILITIES, catalogue as markAbilities, createSinItem } from "./sin.mjs";
import { TYPE_MARK, ownPicture } from "./symbols.mjs";
import { plainText } from "./text.mjs";

/** What a source still has to offer. */
const more = (source, contents, held, title = `More from ${source.name}`) => ({
  title, from: originId(source), items: contents.map(id => game.items.get(id)).filter(item => item && !held(item))
});

/** Everything of a type that the character does not have. */
const others = (type, title, held) => ({
  title, items: game.items.filter(item => item.type === type && !held(item)).sort((a, b) => a.name.localeCompare(b.name))
});

const textRow = item => ({ star: TYPE_MARK[item.type], facts: [], sub: plainText(item) });
/** Shown with its own picture, or its type's symbol when it has none. */
const plainRow = (item, sub = "") => ({ star: ownPicture(item) ? undefined : TYPE_MARK[item.type], sub, facts: [] });

/** What the "+" on the Abilities tab offers: agendas, blasphemies, bonds and what belongs to them. */
export function abilitiesPicker(actor, add) {
  const agenda = () => resolve(actor, actor.system.currentAgenda);
  const has = {
    agenda: item => !!agenda() && originId(agenda()) === item.id,
    agendaAbility: item => holds(actor, ABILITIES, item.id),
    blasphemy: item => holds(actor, BLASPHEMIES, item.id),
    blasphemyPower: item => holds(actor, POWERS, item.id),
    bond: item => (actor.system.bonds ?? []).some(({ bondId }) => bondId === item.id)
  };
  const held = item => has[item.type](item);
  return {
    placeholder: "Search agendas, blasphemies, bonds, powers and abilities",
    types: {
      agenda: "Agendas", blasphemy: "Blasphemies", bond: "Bonds", blasphemyPower: "Powers", agendaAbility: "Agenda abilities"
    },
    held, add,
    // What these offer is the next thing to choose from.
    leadsOn: item => ["agenda", "blasphemy"].includes(item.type),
    groups: () => {
      const current = agenda(), agendas = others("agenda", "Agendas", held);
      return [
        ...(current ? [more(current, current.system.abilities ?? [], held,
          ids(actor, ABILITIES).length ? undefined : `Choose 1 ability from ${current.name}`)] : []),
        ...ids(actor, BLASPHEMIES).map(id => resolve(actor, id)).filter(Boolean).map(blasphemy => more(blasphemy, catalogue(blasphemy), held)),
        // There is only one agenda, so the others matter less once it is chosen.
        ...(current ? [] : [agendas]),
        others("bond", "Bonds", held), others("blasphemy", "Blasphemies", held),
        ...(current ? [agendas] : [])
      ];
    },
    row: item => {
      if (item.type === "agendaAbility") return textRow(item);
      if (item.type !== "blasphemyPower") return plainRow(item);
      const facts = powerFacts(item), { star, sub, range, duration } = rowParts(item, facts);
      return { star, facts, sub: [sub, range, duration].filter(Boolean).join(" / ") };
    },
    write: [
      { label: "Power", create: () => createBlasphemyItem(actor, "blasphemyPower") },
      { label: "Blasphemy", create: () => createBlasphemyItem(actor, "blasphemy") },
      { label: "Agenda", create: () => createAgendaItem(actor, "agenda") },
      { label: "Agenda ability", create: () => createAgendaItem(actor, "agendaAbility") },
      { label: "Task", create: () => createAgendaItem(actor, "agendaTask") }
    ]
  };
}

const UPGRADES = {
  ability: { types: { agendaAbility: "Agenda abilities" }, placeholder: "Search agenda abilities", write: ["Agenda ability"] },
  power: { types: { blasphemyPower: "Powers", blasphemy: "Blasphemies" }, placeholder: "Search powers and blasphemies", write: ["Power", "Blasphemy"] }
};

/** What an advance can buy: a part of what the Abilities tab offers. "buy" wraps whatever gains the item. */
export function advancePicker(actor, kind, buy, add) {
  const { types, placeholder, write } = UPGRADES[kind];
  const source = abilitiesPicker(actor, item => buy(item.name, () => add(item)));
  return {
    ...source, types, placeholder,
    groups: () => {
      const groups = source.groups().map(group => ({ ...group, items: group.items.filter(item => item.type in types) })).filter(group => group.items.length);
      return groups.length ? groups : Object.entries(types).map(([type, title]) => others(type, title, source.held));
    },
    write: source.write.filter(({ label }) => write.includes(label)).map(({ label, create }) => ({ label, create: () => buy(`a new ${label.toLowerCase()}`, create) }))
  };
}

/** What the "+" on the Sin tab offers. */
export function sinPicker(actor, add) {
  const held = item => holds(actor, item.type === "sinMark" ? MARKS : MARK_ABILITIES, item.id);
  return {
    placeholder: "Search sin marks and their abilities",
    types: { sinMark: "Sin marks", sinMarkAbility: "Abilities" },
    held, add,
    groups: () => [
      ...ids(actor, MARKS).map(id => resolve(actor, id)).filter(Boolean).map(mark => more(mark, markAbilities(mark), held)),
      others("sinMark", "Sin marks", held)
    ],
    row: item => item.type === "sinMark" ? plainRow(item) : textRow(item),
    write: [
      { label: "Sin mark", create: () => createSinItem(actor, "sinMark") },
      { label: "Ability", create: () => createSinItem(actor, "sinMarkAbility") }
    ]
  };
}

/** What the "+" on the Afflictions panel offers. */
export function afflictionPicker(actor, add, afflict) {
  const held = item => holds(actor, AFFLICTIONS, item.id);
  return {
    placeholder: "Search afflictions",
    types: { affliction: "Afflictions" },
    held, add,
    groups: () => [others("affliction", "Afflictions", held)],
    // Their pictures show the kind of sin they come from.
    row: item => plainRow(item, plainText(item)),
    write: [{ label: "Affliction", create: () => afflict(() => createSinItem(actor, "affliction")) }]
  };
}

/** What the "+" on the Equipment tab offers. An item can be added more than once. */
export const gearPicker = (add, create) => ({
  placeholder: "Search items",
  types: { item: "Items" },
  held: () => false, add,
  groups: () => gearByType(game.items.filter(item => item.type === "item")),
  row: item => ({
    star: gearPicture(item) ? undefined : TYPE_MARK.item, facts: gearFacts(item),
    sub: [gearCosts(item), plainText(item)].filter(Boolean).join(" / ")
  }),
  write: [{ label: "Item", create }]
});
