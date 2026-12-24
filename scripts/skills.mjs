import { arrow } from "./danger.mjs";
import { confirm, holds, originId, question, resolve } from "./links.mjs";
import { option, who } from "./roll-dialog.mjs";
import { MARK_ABILITIES } from "./sin.mjs";
import { rawText } from "./text.mjs";

const MODULE = "cain-castle";
// Which sin mark ability raised which skill, as { ability id: skill }. The rank stays locked while the character has the ability.
const RAISED = "sinSkills";
const HIGHEST = 4;

/** The skill a sin mark ability raises for good: "Gain +1D to Force. This could put you up to 4D." */
function raisedSkill(actor, item) {
  const text = rawText(item).replace(/<[^>]*>|&nbsp;/g, " ").replace(/\s+/g, " ");
  const name = /up to 4D/i.test(text) && /gain \+1D to (\w+)/i.exec(text)?.[1].toLowerCase();
  return name && actor.system.skills[name] ? name : null;
}

/** How many of a skill's ranks were given by sin mark abilities the character still has. They are always the last ones. */
export function sinRanks(actor, skill) {
  const raised = actor.getFlag(MODULE, RAISED) ?? {};
  return Object.entries(raised).filter(([id, key]) => key === skill && holds(actor, MARK_ABILITIES, id)).length;
}

/** Whether this marked rank cannot be taken away by hand. */
export const isSinRank = (actor, skill, n) => {
  const { value } = actor.system.skills[skill];
  return n <= value && n > value - sinRanks(actor, skill);
};

/** Set a skill from its ranks in edit mode. Ranks given by sin stay. */
export async function setSkill(actor, skill, n) {
  if (isSinRank(actor, skill, n)) return;
  const { value } = actor.system.skills[skill];
  await actor.update({ [`system.skills.${skill}.value`]: Math.max(sinRanks(actor, skill), n === value ? n - 1 : n) });
}

/** Offer the rank that comes with a sin mark ability the character just gained. */
export async function offerSkill(actor, id) {
  const item = resolve(actor, id), skill = raisedSkill(actor, item);
  if (!skill || actor.system.skills[skill].value >= HIGHEST) return;
  const origin = originId(item);
  // Edit mode is for corrections, so nothing asks there.
  const raise = !actor.sheet?._castleEdit && await askSkill(actor, item, skill);
  const { value } = actor.system.skills[skill];
  if (raise && value < HIGHEST) {
    await actor.update({ [`system.skills.${skill}.value`]: value + 1, [`flags.${MODULE}.${RAISED}.${origin}`]: skill });
  } else if (!raise && actor.getFlag(MODULE, RAISED)?.[origin]) {
    // The character had this ability before, and the rank it gave then is an ordinary one now.
    await actor.unsetFlag(MODULE, `${RAISED}.${origin}`);
  }
}

/** The abilities among these that raised a skill, as [ability id, skill]. */
const raisedBy = (actor, abilities) => {
  const raised = actor.getFlag(MODULE, RAISED) ?? {}, origins = abilities.map(id => originId(resolve(actor, id) ?? { id }));
  return Object.entries(raised).filter(([id, skill]) => origins.includes(id) && actor.system.skills[skill]);
};

/** Whether this ability gave a skill rank that is still remembered. */
export const raisesSkill = (actor, id) => !!resolve(actor, id) && raisedBy(actor, [id]).length > 0;

/** Skills after losing the ranks these entries gave, as [skill, before, after]. */
const lowered = (actor, entries) => [...new Set(entries.map(([, skill]) => skill))].map(skill => {
  const { value } = actor.system.skills[skill];
  return [skill, value, Math.max(0, value - entries.filter(entry => entry[1] === skill).length)];
});

/**
 * Ask before sin mark abilities are removed, and offer to take back the skill ranks they gave.
 * @param {string[]} removed The ids of everything that goes, abilities included.
 * @returns {Promise<object|null>} What to add to the update that removes them, or null when cancelled.
 */
export async function confirmLoss(actor, title, text, removed) {
  const entries = raisedBy(actor, removed);
  if (!entries.length) return await confirm(actor, title, text, { removed }) ? {} : null;
  const count = lowered(actor, entries).length;
  const choice = await foundry.applications.api.DialogV2.wait({
    classes: ["castle-roll-dialog"],
    window: { title },
    position: { width: 380 },
    content: `${question(actor, text, removed)}
      <div class="castle-roll-options is-named">${option("lower", count > 1 ? "Lower the skills they raised" : "Lower the skill it raised", [], false, true)}</div>
      <div class="castle-pool" aria-live="polite"></div>`,
    rejectClose: false,
    buttons: [
      { action: "remove", label: "Remove", class: "castle-paper", default: true, callback: (event, button) => ({ lower: button.form.elements.lower.checked }) },
      { action: "cancel", label: "Cancel", callback: () => null }
    ],
    // v13+ passes the dialog as the second argument; v12 passes its element.
    render: (event, target) => {
      const root = target.element ?? target;
      const form = root.querySelector("form") ?? root.closest("form");
      const refresh = () => {
        form.querySelector(".castle-pool").innerHTML = lowered(actor, entries).map(([skill, before, after]) => {
          const label = game.i18n.localize(`CAIN.Skill.${skill}.long`);
          return `<div>${form.elements.lower.checked ? arrow(label, before, after) : `${label} stays at ${before}`}</div>`;
        }).join("");
      };
      form.addEventListener("input", refresh);
      refresh();
    }
  });
  if (!choice || typeof choice !== "object") return null;
  return {
    ...(choice.lower ? Object.fromEntries(lowered(actor, entries).map(([skill, , after]) => [`system.skills.${skill}.value`, after])) : {}),
    // Forget them, so that gaining the ability again starts afresh.
    ...Object.fromEntries(entries.map(([id]) => [`flags.${MODULE}.${RAISED}.${id}`, null]))
  };
}

async function askSkill(actor, item, skill) {
  const id = `castle-skill-${actor.id}`;
  await foundry.applications.instances.get(id)?.close();
  const { value } = actor.system.skills[skill];
  const action = await foundry.applications.api.DialogV2.wait({
    id,
    classes: ["castle-roll-dialog"],
    window: { title: "Skill increase" },
    position: { width: 360 },
    content: `${who(actor)}<p class="castle-roll-description">${Handlebars.escapeExpression(rawText(item).replace(/<[^>]*>/g, ""))}</p>
      <p class="castle-pool">${arrow(game.i18n.localize(`CAIN.Skill.${skill}.long`), value, value + 1)}</p>`,
    rejectClose: false,
    buttons: [{ action: "raise", label: "Raise it", class: "castle-paper", default: true }, { action: "skip", label: "No" }]
  });
  return action === "raise";
}
