import { belongsTo, powerFacts, rowParts } from "./blasphemy.mjs";
import { gearFacts, gearPicture } from "./gear.mjs";
import { RICH_TYPES, SHEET_ID, isCustom, originId } from "./links.mjs";
import { isAbilityOf } from "./sin.mjs";
import { TYPE_MARK, ownPicture } from "./symbols.mjs";
import { TEXT_FIELD, describe, editorHtml, plain, toStored } from "./text.mjs";

const MODULE = "cain-castle";
// Key, label and smallest allowed value.
const GEAR_NUMBERS = [["quantity", "Quantity", 1], ["scripValue", "Scrip", 0], ["kitPoint", "Kit points", 0]];
const BURST = [["psycheBurstNoCost", "Free mode"], ["psycheBurstCost", "1 burst"], ["psycheBurstMultCost", "Multiple bursts"]];

/** "Pet a dog" from the stored text of a task, for places that only show an item's name. */
const plainName = text => plain(text).slice(0, 100) || "New task";

/** The symbol that stands for an item in the lists, or nothing where they show its picture. */
function symbolOf(item, editable) {
  const mark = item.type === "blasphemyPower" ? rowParts(item, powerFacts(item)).star : TYPE_MARK[item.type];
  // A window for editing shows the picture, because it can be changed there.
  if (editable) return ownPicture(item) ? undefined : mark;
  if (["blasphemyPower", "agendaAbility", "sinMarkAbility"].includes(item.type)) return mark;
  return (item.type === "item" ? gearPicture(item) : ownPicture(item)) ? undefined : mark;
}

/**
 * Everything an agenda, blasphemy, sin mark or bond offers, as the vanilla windows list it.
 * Where the character has its own version of an entry, that version is shown.
 */
async function contents(item, actor) {
  const find = id => actor?.items.find(own => originId(own) === id) ?? game.items.get(id);
  const row = async (entry, extra = {}) => ({
    name: entry.name, text: await describe(actor, entry), personal: !!actor && isCustom(actor, entry.id), ...extra
  });
  const rows = (ids, extra) => Promise.all((ids ?? []).map(find).filter(Boolean).map(entry => row(entry, extra?.(entry))));
  const s = item.system;
  let sections = [];
  if (item.type === "agenda") {
    const task = bold => ({ isTask: true, bold });
    sections = [
      { title: "Tasks", rows: [...await rows(s.unboldedTasks, () => task(false)), ...await rows(s.boldedTasks, () => task(true))] },
      { title: "Abilities", rows: await rows(s.abilities) }
    ];
  } else if (item.type === "blasphemy") {
    const written = actor?.items.filter(own => own.type === "blasphemyPower" && !s.powers.includes(originId(own)) && belongsTo(item, own)) ?? [];
    const all = await rows([...s.powers, ...written.map(own => own.id)], power => ({
      passive: power.system.isPassive, facts: powerFacts(power)
    }));
    sections = [
      { title: "Passives", rows: all.filter(power => power.passive) },
      { title: "Powers", rows: all.filter(power => !power.passive) }
    ];
  } else if (item.type === "sinMark") {
    const written = actor?.items.filter(own => own.type === "sinMarkAbility" && !s.abilities.includes(originId(own)) && isAbilityOf(item, own)) ?? [];
    sections = [{ title: "Abilities", rows: await rows([...s.abilities, ...written.map(own => own.id)]) }];
  } else if (item.type === "bond") {
    sections = [
      { title: "Strictures", rows: s.strictures.map(text => ({ isTask: true, text: Handlebars.escapeExpression(text) })) },
      { title: "Abilities", rows: await rows(s.abilities, ability => ({ facts: [{ label: `Level ${ability.system.bondLevel}` }] })) },
      { title: "High blasphemy", rows: await rows([s.highBlasphemy], power => ({ facts: powerFacts(power) })) }
    ];
  }
  return sections.filter(section => section.rows.length);
}

let DetailsSheet;

/** Show what an agenda or blasphemy offers, without giving the character a copy of it. */
export function showDetails(actor, item) {
  const sheet = Object.values(ui.windows).find(app => app instanceof DetailsSheet && app.item === item && app.castleActor === actor)
    ?? new DetailsSheet(item);
  sheet.castleActor = actor;
  sheet.render(true, { focus: true });
}

export function registerItemWindow() {
  const Base = foundry.appv1?.sheets?.ItemSheet ?? globalThis.ItemSheet;

  class CastleItemSheet extends Base {
    static get defaultOptions() {
      return foundry.utils.mergeObject(super.defaultOptions, {
        classes: ["cain-castle", "sheet", "item"], template: `modules/${MODULE}/templates/item.hbs`,
        width: 700, height: 640, resizable: true,
        // Saving re-renders the window, which would interrupt typing. So save when it closes.
        submitOnChange: false, submitOnClose: true
      });
    }

    /** The character whose versions and CAT values to show. */
    castleActor = this.item.actor;

    get castleTarget() { return `system.${TEXT_FIELD[this.item.type]}`; }

    async getData() {
      const { system } = this.item;
      const isPower = this.item.type === "blasphemyPower";
      const sections = await contents(this.item, this.castleActor);
      return {
        ...(await super.getData()), item: this.item, system, editable: this.isEditable, isPower, sections,
        mark: symbolOf(this.item, this.isEditable), isBondAbility: this.item.type === "bondAbility",
        hasText: this.item.type in TEXT_FIELD, readOnlyName: !this.isEditable,
        // Agendas, blasphemies and sin marks are for reading; a new name or image is saved on closing.
        showSave: this.isEditable && this.item.type in TEXT_FIELD,
        isTask: this.item.type === "agendaTask", isGear: this.item.type === "item",
        numbers: GEAR_NUMBERS.map(([key, label, min]) => ({ key, label, min, value: system[key] })), target: this.castleTarget,
        facts: isPower ? powerFacts(this.item) : this.item.type === "item" ? gearFacts(this.item) : [],
        burst: isPower ? BURST.map(([key, label]) => ({ key, label, on: system[key] })) : [],
        keywords: isPower ? system.keywords.join(", ") : "",
        description: await describe(this.castleActor, this.item)
      };
    }

    activateListeners(html) {
      super.activateListeners(html);
      html.on("click", "[data-save-close]", () => this.close());
    }

    #editorHtml(name) {
      const doc = this.editors[name]?.instance?.view?.state?.doc;
      return doc && (foundry.prosemirror ?? globalThis.ProseMirror).dom.serializeString(doc.content);
    }

    async activateEditor(name, options = {}, initialContent = "") {
      this.castleUnedited = undefined;
      const editor = await super.activateEditor(name, options, editorHtml(this.item));
      // To tell real edits from the editor's own tidying up.
      this.castleUnedited = this.#editorHtml(name);
      return editor;
    }

    async _updateObject(event, formData) {
      const data = { ...formData };
      const name = this.castleTarget;
      if (name in data) {
        const html = this.#editorHtml(name);
        if (this.castleUnedited === undefined || html === undefined || html === this.castleUnedited) delete data[name];
        else data[name] = toStored(html, this.item.type);
      }
      if ("system.keywords" in data) {
        // Catalogue keywords can hold commas of their own, so leave them alone unless edited.
        if (data["system.keywords"] === this.item.system.keywords.join(", ")) delete data["system.keywords"];
        else data["system.keywords"] = data["system.keywords"].split(",").map(word => word.trim()).filter(Boolean);
      }
      // An emptied or negative number would be refused, and the whole save with it.
      for (const [key, , min] of GEAR_NUMBERS) {
        const field = `system.${key}`;
        if (!(field in data)) continue;
        const value = data[field] === null || data[field] === "" ? NaN : Number(data[field]);
        data[field] = Number.isFinite(value) ? Math.max(min, key === "quantity" ? Math.trunc(value) : value) : this.item.system[key];
      }
      if (this.item.type === "agendaTask" && name in data) data.name = plainName(data[name]);
      return this.item.update(data);
    }
  }

  DetailsSheet = class CastleDetailsSheet extends CastleItemSheet {
    static get defaultOptions() {
      // Players have no permission on world items, but may read what their own character is linked to.
      return foundry.utils.mergeObject(super.defaultOptions, { viewPermission: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE });
    }
    get id() { return `castle-details-${this.castleActor?.id}-${this.item.id}`; }
    get isEditable() { return false; }
    _getHeaderButtons() { return super._getHeaderButtons().filter(button => button.class === "close"); }
  };

  const registry = foundry.documents?.collections?.Items ?? globalThis.Items;
  registry.registerSheet(MODULE, CastleItemSheet, { types: RICH_TYPES, makeDefault: false, label: "CAIN: CASTLE" });
  if (SHEET_ID !== `${MODULE}.${CastleItemSheet.name}`) console.error(`${MODULE} | SHEET_ID does not match the registered item sheet`);
}
