import { ABILITIES } from "./agenda.mjs";
import { BLASPHEMIES, POWERS } from "./blasphemy.mjs";
import { ids } from "./links.mjs";
import { advancePicker } from "./pickers.mjs";
import { option, who } from "./roll-dialog.mjs";
import { evolvable, evolveMark } from "./sin.mjs";
import { sinRanks } from "./skills.mjs";
import { toChat } from "./text.mjs";

/*
 * Spending an advance on one of the upgrades CAIN lists. Nothing is spent until the upgrade is really gained.
 */

const MODULE = "cain-castle", INCREASES = "skillIncreases";
export const MAX_INCREASES = 6;
const HIGHEST = 3, MAX_AT_HIGHEST = 2, SCRIP = 3, MAX_SCRIP = 1000;

const escape = text => Handlebars.escapeExpression(text);
const step = (from, to) => `${from} \u2192 ${to}`;
const skillName = key => game.i18n.localize(`CAIN.Skill.${key}.long`);

/** Skill increases bought with advances. The system does not count them. */
export const skillIncreases = actor => Number(actor.getFlag(MODULE, INCREASES)) || 0;
export const setSkillIncreases = (actor, count) =>
  actor.setFlag(MODULE, INCREASES, Math.min(MAX_INCREASES, Math.max(0, Math.trunc(Number(count)) || 0)));

/**
 * Every skill, and whether an advance cannot raise it: up to 3, and only two of them that far.
 * Ranks given by sin marks come on top and do not count.
 */
function allSkills(actor) {
  const skills = Object.entries(actor.system.skills).map(([key, { value }]) => ({ key, value, own: value - sinRanks(actor, key) }));
  const full = skills.filter(skill => skill.own >= HIGHEST).length >= MAX_AT_HIGHEST;
  return skills.map(skill => ({ ...skill, blocked: skill.own >= HIGHEST || (full && skill.own === HIGHEST - 1) }));
}

const raisable = actor => skillIncreases(actor) >= MAX_INCREASES ? [] : allSkills(actor).filter(skill => !skill.blocked);

/** Take the advance and say what it bought. */
async function pay(actor, text, update = {}) {
  await actor.update({ ...update, "system.advancements.value": Math.max(0, actor.system.advancements.value - 1) });
  await toChat(actor, `<h3>Advance spent</h3><p>${text}</p>`);
}

async function askUpgrade(actor) {
  const { value } = actor.system.advancements;
  const canRaise = raisable(actor).length > 0, marks = evolvable(actor), used = skillIncreases(actor);
  const choices = [
    ["skill", "Improve a skill", [`${used}/${MAX_INCREASES} used`], !canRaise],
    ["ability", "New agenda ability", []],
    ["power", "New power or blasphemy", []],
    ["evolve", marks.length ? `<span class="castle-succumb">Evolve a sin mark</span>` : "Evolve a sin mark", marks.length ? [] : ["None to evolve"], !marks.length],
    ["scrip", "Gain scrip", [`+${SCRIP}`]]
  ];
  const first = choices.find(([, , , disabled]) => !disabled)[0];
  const select = (name, label, options) => `<label data-for="${name}" hidden><span>${label}</span><select name="${name}">${options.map(([key, text, blocked]) =>
    `<option value="${key}" ${blocked ? "disabled" : ""}>${escape(text)}</option>`).join("")}</select></label>`;
  return foundry.applications.api.DialogV2.wait({
    classes: ["castle-roll-dialog"],
    window: { title: "Spend advance" },
    position: { width: 380 },
    content: `${who(actor)}<p class="castle-roll-description">One advance buys one upgrade.</p>
      <div class="castle-roll-options is-named">${choices.map(([key, label, facts, disabled = false]) =>
    option("upgrade", label, facts, disabled, key === first, key)).join("")}</div>
      <div class="castle-fields castle-upgrade">
        ${select("skill", "Skill", allSkills(actor).map(({ key, value, blocked }) =>
    [key, `${skillName(key)}: ${blocked ? value : step(value, value + 1)}`, blocked]))}
        ${select("evolve", "Sin mark", marks.map(({ id, name }) => [id, name]))}
      </div>
      <p class="castle-pool">Advances: ${step(value, value - 1)}</p>`,
    rejectClose: false,
    buttons: [
      {
        action: "spend", label: "Spend", class: "castle-paper", default: true,
        callback: (event, button) => {
          const upgrade = button.form.elements.upgrade.value;
          return { upgrade, pick: button.form.elements[upgrade]?.value };
        }
      },
      { action: "cancel", label: "Cancel", callback: () => null }
    ],
    // v13+ passes the dialog as the second argument; v12 passes its element.
    render: (event, target) => {
      const root = target.element ?? target;
      const form = root.querySelector("form") ?? root.closest("form");
      // A list whose first option is disabled would start out empty or on that one.
      form.elements.skill.value = form.elements.skill.querySelector("option:not(:disabled)")?.value ?? "";
      const refresh = () => {
        for (const label of form.querySelectorAll("[data-for]")) label.hidden = label.dataset.for !== form.elements.upgrade.value;
      };
      form.addEventListener("input", refresh);
      refresh();
    }
  });
}

/** Let the player pick an item in the "+" window. The first one gained is what the advance buys. */
function pickItem(sheet, kind) {
  const { actor } = sheet;
  const count = () => [ABILITIES, POWERS, BLASPHEMIES].reduce((sum, field) => sum + ids(actor, field).length, 0);
  let busy = false;
  const buy = async (name, fn) => {
    if (busy) return;
    busy = true;
    try {
      const before = count();
      await fn();
      if (count() <= before) return;
      sheet._castleLists.closePicker();
      await pay(actor, `Gained ${escape(name)}`);
    } finally { busy = false; }
  };
  sheet._castleLists.openPicker(sheet.element[0].querySelector("[data-advance]"), advancePicker(actor, kind, buy, item => sheet._onDropItemCreate(item.toObject())));
}

export async function spendAdvance(sheet) {
  const { actor } = sheet;
  if (actor.system.advancements.value < 1) return;
  const choice = await askUpgrade(actor);
  // The character may have changed while the window was open.
  if (!choice || typeof choice !== "object" || actor.system.advancements.value < 1) return;
  const { upgrade, pick } = choice;
  if (upgrade === "skill") {
    const skill = raisable(actor).find(({ key }) => key === pick);
    if (skill) await pay(actor, `${skillName(pick)}: ${step(skill.value, skill.value + 1)}`, {
      [`system.skills.${pick}.value`]: skill.value + 1, [`flags.${MODULE}.${INCREASES}`]: skillIncreases(actor) + 1
    });
  } else if (upgrade === "scrip") {
    const { scrip } = actor.system, total = Math.min(MAX_SCRIP, scrip + SCRIP);
    await pay(actor, `Scrip: ${step(scrip, total)}`, { "system.scrip": total });
  } else if (upgrade === "evolve") {
    const mark = evolvable(actor).find(({ id }) => id === pick);
    if (mark) await evolveMark(actor, pick, () => pay(actor, `Evolved ${escape(mark.name)}`));
  } else pickItem(sheet, upgrade);
}
