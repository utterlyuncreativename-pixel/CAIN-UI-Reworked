/** The field that holds each item type's rules text. */
export const TEXT_FIELD = {
  agendaAbility: "abilityDescription", agendaTask: "task", blasphemyPower: "powerDescription", item: "description",
  affliction: "afflictionDescription", sinMarkAbility: "abilityDescription", bondAbility: "abilityDescription"
};

/** Types whose text the system already stores and shows as HTML. */
const HTML_TYPES = ["item"];

/*
 * CAIN stores rules text as plain text: line breaks, <b>, <i>, and codes such as {<CAT> people 0}.
 * The rich editor needs HTML, where an unescaped <CAT> would be taken for a tag and deleted.
 * So text is converted on the way in, and on the way out it goes back to CAIN's format whenever
 * that loses nothing. Only text with lists, headings, links and so on is stored as HTML.
 */
const RICH = /<(p|div|h[1-6]|ul|ol|li|table|blockquote|pre|hr|img|a|span|section|details|figure|u|s|code|sup|sub)\b/i;
const RAW_CODE = /\{<(CAT(?:[/*+-]\d+)?)>([^<>{}]*)\}/g;
const ESCAPED_CODE = /\{&lt;(CAT(?:[/*+-]\d+)?)&gt;([^<>{}]*)\}/g;

export const rawText = item => item ? item.system[TEXT_FIELD[item.type]] ?? "" : "";
const escapeCodes = html => html.replace(RAW_CODE, "{&lt;$1&gt;$2}");

/** Stored text as HTML, with CAT codes left in as visible text. */
export function toHtml(text) {
  if (!text?.trim()) return "";
  if (RICH.test(text)) return escapeCodes(text);
  const inline = Handlebars.escapeExpression(text.replace(/\r\n?/g, "\n").trim()).replace(/&lt;(\/?[bi])&gt;/g, "<$1>");
  return inline.split(/\n{2,}/).map(paragraph => `<p>${paragraph.replace(/\n/g, "<br>")}</p>`).join("");
}

/** Whether text holds real HTML tags, unlike "<3" or "<CAT>". */
const hasTags = text => [...text.matchAll(/<\/?([a-z][a-z0-9-]*)(?:\s[^<>]*)?\/?>/gi)]
  .some(([, tag]) => !(document.createElement(tag) instanceof HTMLUnknownElement));

/**
 * A biography as HTML. Before 0.2.0 the sheet edited it as plain text, often below CAIN's HTML questionnaire,
 * so line breaks typed there have to be turned into HTML or they disappear.
 */
export function biographyHtml(text) {
  if (!text?.includes("\n")) return !text || hasTags(text) ? text ?? "" : toHtml(text);
  if (!hasTags(text)) return toHtml(text);
  const template = document.createElement("template");
  template.innerHTML = text.replace(/\r\n?/g, "\n");
  const isEdge = node => !node || (node.nodeType === Node.ELEMENT_NODE && RICH.test(`<${node.localName}>`) && !/^(a|span|u|s|code|sup|sub|img)$/.test(node.localName));
  for (const node of [...template.content.childNodes]) {
    if (node.nodeType !== Node.TEXT_NODE || !node.data.includes("\n")) continue;
    let line = node.data;
    if (isEdge(node.previousSibling)) line = line.trimStart();
    if (isEdge(node.nextSibling)) line = line.trimEnd();
    node.replaceWith(...line.split("\n").flatMap((part, i) => i ? [document.createElement("br"), part] : [part]));
  }
  return template.innerHTML;
}

/** Editor HTML as plain text when it is one unformatted paragraph, otherwise unchanged. */
export function simplest(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const [block, ...more] = template.content.childNodes;
  if (!block) return "";
  if (more.length || block.nodeName !== "P" || block.attributes.length) return html;
  const text = plainInline(block);
  return text === null || text.includes("\n") || hasTags(text) ? html : text.trim();
}

const PLAIN_TAGS = { B: "b", STRONG: "b", I: "i", EM: "i" };

/** A node in CAIN's plain format, or null when that format cannot express it. */
function plainInline(node) {
  let out = "";
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      if (/<\/?[bi]>/i.test(child.data)) return null;
      out += child.data.replace(/\u00a0/g, " ");
    } else if (child.nodeName === "BR") out += child.classList.contains("ProseMirror-trailingBreak") ? "" : "\n";
    else {
      const tag = PLAIN_TAGS[child.nodeName];
      const inner = tag && !child.attributes.length ? plainInline(child) : null;
      if (inner === null) return null;
      out += `<${tag}>${inner}</${tag}>`;
    }
  }
  return out;
}

/** Stored text as one line of plain text. */
export function plain(text) {
  const element = new DOMParser().parseFromString(toHtml(text).replace(/<(br|\/p|\/li)>/g, " $&"), "text/html").body;
  return element.textContent.replace(/\s+/g, " ").trim();
}

/** An item's rules text on one line, for a list. */
export const plainText = item => plain(rawText(item));

/** An item's text as HTML for the editor. */
export const editorHtml = item => HTML_TYPES.includes(item?.type) ? escapeCodes(rawText(item)) : toHtml(rawText(item));

/** Editor HTML as it should be stored for an item type. */
export function toStored(html, type) {
  if (HTML_TYPES.includes(type)) return html === "<p></p>" ? "" : html;
  const template = document.createElement("template");
  template.innerHTML = html;
  const blocks = [...template.content.childNodes];
  const plain = blocks.map(block => block.nodeName === "P" && !block.attributes.length ? plainInline(block) : null);
  if (!plain.includes(null)) {
    const text = plain.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
    if (!RICH.test(text)) return text;
  }
  return html.replace(ESCAPED_CODE, "{<$1>$2}");
}

/** Rules text as HTML, with CAT codes replaced by the system's values. */
function format(actor, item) {
  let html = editorHtml(item);
  // Players write this text and others see it.
  html = foundry.utils.cleanHTML?.(html) ?? html;
  return html.replace(ESCAPED_CODE, (code, cat, rest) =>
    window.formatCatText(`{<${cat}>${rest.replace(/&nbsp;/g, " ")}}`, actor?.system.CATLEVEL?.value));
}

/** An item's rules text for a sheet, with inline rolls and links. */
export async function describe(actor, item) {
  const TextEditor = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  return TextEditor.enrichHTML(format(actor, item), { rollData: actor?.getRollData() ?? {}, relativeTo: actor ?? item });
}

/** An item as a chat message. Foundry adds the inline rolls when it shows the message. */
export function chatContent(actor, item) {
  const body = format(actor, item);
  if (item.type !== "agendaTask") return `<h3>${Handlebars.escapeExpression(item.name)}</h3>${body}`;
  return `<h3>Agenda task</h3>${item.system.isBold ? `<div style="font-weight:bold">${body}</div>` : body}`;
}

export function toChat(actor, content) {
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content });
}
