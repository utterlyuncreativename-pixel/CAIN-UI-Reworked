import { ABILITIES, createAgendaItem } from "./agenda.mjs";
import { BLASPHEMIES, POWERS, catalogue, createBlasphemyItem, powerFacts, rowParts } from "./blasphemy.mjs";
import { holds, ids, originId, resolve } from "./links.mjs";
import { plainText } from "./text.mjs";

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
  const more = (source, contents) => ({
    title: `More from ${source.name}`, items: contents.map(id => game.items.get(id)).filter(item => item && !held(item))
  });
  const others = (type, title) => ({
    title, items: game.items.filter(item => item.type === type && !held(item)).sort((a, b) => a.name.localeCompare(b.name))
  });
  return {
    placeholder: "Search agendas, blasphemies, bonds, powers and abilities",
    types: {
      agenda: "Agendas", blasphemy: "Blasphemies", bond: "Bonds", blasphemyPower: "Powers", agendaAbility: "Agenda abilities"
    },
    held, add,
    groups: () => {
      const current = agenda(), agendas = others("agenda", "Agendas");
      return [
        ...(current ? [more(current, current.system.abilities ?? [])] : []),
        ...ids(actor, BLASPHEMIES).map(id => resolve(actor, id)).filter(Boolean).map(blasphemy => more(blasphemy, catalogue(blasphemy))),
        // There is only one agenda, so the others matter less once it is chosen.
        ...(current ? [] : [agendas]),
        others("bond", "Bonds"), others("blasphemy", "Blasphemies"),
        ...(current ? [agendas] : [])
      ];
    },
    row: item => {
      if (item.type === "agendaAbility") return { star: "passive", facts: [], sub: plainText(item) };
      if (item.type !== "blasphemyPower") return { sub: "", facts: [] };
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
