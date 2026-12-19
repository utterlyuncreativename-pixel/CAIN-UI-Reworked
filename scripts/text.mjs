/** The field that holds each item type's rules text. */
const TEXT_FIELD = {
  agendaAbility: "abilityDescription", agendaTask: "task", blasphemyPower: "powerDescription", item: "description"
};

const rawText = item => item ? item.system[TEXT_FIELD[item.type]] ?? "" : "";

/** CAIN text with CAT values filled in. The system's formatter escapes all HTML except bold and italic. */
const format = (actor, item) => window.formatCatText(rawText(item), actor.system.CATLEVEL.value);

/** An item's rules text for the sheet, with inline rolls and links. */
export async function describe(actor, item) {
  const TextEditor = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  return TextEditor.enrichHTML(format(actor, item), { rollData: actor.getRollData(), relativeTo: actor });
}

/** An item as a chat message. Foundry adds the inline rolls when it shows the message. */
export function chatContent(actor, item) {
  if (item.type === "agendaTask") return `<h3>Agenda task</h3><p>${item.system.isBold ? `<b>${format(actor, item)}</b>` : format(actor, item)}</p>`;
  const body = item.type === "item" ? rawText(item) : `<p>${format(actor, item)}</p>`;
  return `<h3>${Handlebars.escapeExpression(item.name)}</h3>${body}`;
}

export function toChat(actor, content) {
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content });
}
