/** Base dice for a skill key, or for "psyche". */
function baseDice(actor, skill) {
  return Number(skill === "psyche" ? actor.system.psyche : actor.system.skills[skill]?.value) || 0;
}

/** Whose dialog it is. Not in the title: the display font draws a colon like a semicolon. */
export const who = actor => `<p class="castle-roll-who">${Handlebars.escapeExpression(actor.name)}</p>`;

/** A checkbox row, or one of several choices when "radio" holds its value. Facts are labels, or { label, star } for a burst cost, shown as chips. */
export function option(name, label, facts, disabled = false, checked = false, radio = "") {
  const chip = fact => fact.star ? `<span class="is-${fact.star}"><i class="castle-star"></i>${fact.label}</span>` : `<span>${fact}</span>`;
  return `<label class="castle-check ${disabled ? "is-disabled" : ""}"><input type="${radio ? "radio" : "checkbox"}" name="${name}" ${radio ? `value="${radio}"` : ""} ${disabled ? "disabled" : ""} ${checked ? "checked" : ""}>
    <span class="castle-check-box" aria-hidden="true"></span><span class="castle-check-label">${label}</span>
    ${facts.length ? `<span class="castle-facts">${facts.map(chip).join("")}</span>` : ""}</label>`;
}

/** A number with minus and plus buttons. Its label needs a "for", or clicking the label presses the first button. */
export const counter = (name, { id, value = 0, max, extra = "" }) => `<span class="castle-count">
  <button type="button" data-step="-1" aria-label="One less">&minus;</button><input type="number" name="${name}" id="${id}" value="${value}" min="0" max="${max}" step="1"><button type="button" data-step="1" aria-label="One more">+</button>${extra}</span>`;

/** Make the counters of a form work. They report changes as "input" events, like typing does. */
export function wireCounters(form) {
  for (const count of form.querySelectorAll(".castle-count")) {
    const input = count.querySelector("input"), steps = count.querySelectorAll("[data-step]");
    const refresh = () => {
      for (const button of steps) button.disabled = button.dataset.step > 0 ? Number(input.value) >= Number(input.max) : Number(input.value) <= 0;
    };
    for (const button of steps) button.addEventListener("click", () => {
      input.value = Math.min(Number(input.max), Math.max(0, (Math.trunc(Number(input.value)) || 0) + Number(button.dataset.step)));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // On the form, because other fields can change the number too.
    form.addEventListener("input", refresh);
    refresh();
  }
}

function readOptions(form) {
  const checked = name => form.elements[name].checked;
  const extra = Math.trunc(Number(form.elements.extra.value)) || 0;
  return {
    teamwork: checked("teamwork"), setup: checked("setup"), hard: checked("hard"),
    agony: checked("agony"), burst: checked("burst"), sinBurst: checked("sinBurst"), extra: Math.min(30, Math.max(0, extra))
  };
}

const MAX_DRAWN = 12;

/** The pool as dice: bone for the skill, red for what the options add. Without dice, two hollow ones of which the lowest counts. */
function drawDice(base, added) {
  const total = base + added;
  const dice = total > 0 ? Array.from({ length: Math.min(total, MAX_DRAWN) }, (_, i) => i < base ? "" : "is-added") : ["is-hollow", "is-hollow"];
  const more = total > MAX_DRAWN ? `<small>+ ${total - MAX_DRAWN} more</small>` : "";
  return `<div class="castle-dice" aria-hidden="true">${dice.map(kind => `<i class="${kind}"></i>`).join("")}${more}</div>`;
}

/** Mirrors the dice count in the system's _performRoll. */
function describePool(actor, skill, o) {
  const base = baseDice(actor, skill);
  const added = o.extra + (o.teamwork ? 1 : 0) + (o.setup ? 1 : 0) + (o.burst || o.sinBurst ? 1 : 0)
    + (o.agony ? Number(actor.system.divineAgony.value) || 0 : 0);
  const dice = base + added;
  const success = o.hard ? "success on 6" : "success on 4+";
  return `${drawDice(base, added)}<span>${dice > 0 ? `${dice}d6` : "2d6 keep lowest"}, ${success}</span>`;
}

/**
 * Ask for roll modifiers.
 * @returns {Promise<object|null>} The chosen options, or null when cancelled or closed.
 */
export async function askRollOptions(actor, skill) {
  const { DialogV2 } = foundry.applications.api;
  const id = `castle-roll-${actor.id}`;
  // One roll dialog per character: picking another skill replaces it.
  await foundry.applications.instances.get(id)?.close();

  const label = game.i18n.localize(`CAIN.Skill.${skill}.long`);
  const agony = Number(actor.system.divineAgony.value) || 0;
  const bursts = Number(actor.system.psycheBurst.value) || 0;
  const content = `${who(actor)}<p class="castle-roll-description">${game.i18n.localize(`CAIN.Skill.${skill}.description`)}</p>
    <div class="castle-roll-options is-named">
      ${option("teamwork", "Teamwork", ["+1 die"])}
      ${option("setup", "Setup", ["+1 die"])}
      ${option("agony", "Divine Agony", [`${agony} left`, ...(agony ? [`+${agony} ${agony === 1 ? "die" : "dice"}`] : [])], !agony)}
      ${option("burst", "Psyche Burst", [`${bursts} left`, ...(bursts ? [{ label: "+1 die", star: "one" }] : [])], !bursts)}
      ${option("sinBurst", "Burst for sin", ["1d3 sin", { label: "+1 die", star: "one" }])}
      ${option("hard", "Hard", ["6 only"])}
      <label class="castle-extra"><span class="castle-check-label">Extra dice</span><input type="number" name="extra" value="0" min="0" max="30" step="1"></label>
    </div>
    <div class="castle-pool" aria-live="polite">${describePool(actor, skill, { extra: 0 })}</div>`;

  const result = await DialogV2.wait({
    id,
    classes: ["castle-roll-dialog"],
    window: { title: `${label} roll` },
    position: { width: 360 },
    content,
    rejectClose: false,
    buttons: [
      { action: "roll", label: "Roll", class: "castle-paper", default: true, callback: (event, button) => readOptions(button.form) },
      { action: "cancel", label: "Cancel", callback: () => null }
    ],
    // v13+ passes the dialog as the second argument; v12 passes its element.
    render: (event, target) => {
      const root = target.element ?? target;
      const form = root.querySelector("form") ?? root.closest("form");
      const pool = form.querySelector(".castle-pool");
      // One burst either way, so choosing one drops the other.
      const either = [form.elements.burst, form.elements.sinBurst];
      form.addEventListener("input", ({ target }) => {
        if (either.includes(target) && target.checked) either.find(other => other !== target).checked = false;
      });
      form.addEventListener("input", () => { pool.innerHTML = describePool(actor, skill, readOptions(form)); });
    }
  });
  return result && typeof result === "object" ? result : null;
}
