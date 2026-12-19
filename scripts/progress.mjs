import { PLAIN, BOLD } from "./agenda.mjs";
import { ids, resolve } from "./links.mjs";
import { option } from "./roll-dialog.mjs";
import { once } from "./sin.mjs";
import { describe, toChat } from "./text.mjs";

const escape = text => Handlebars.escapeExpression(text);
const REST_DICE = 2;

/** XP and advances after gaining some XP, or null when the advances would not fit. */
function afterGain(actor, gained) {
  const { xp, advancements } = actor.system;
  const total = xp.value + gained;
  const value = total % xp.max, advances = advancements.value + Math.floor(total / xp.max);
  // The system's data holds at most this many unspent advances.
  return advances > advancements.max && advances > advancements.value ? null : { value, advances };
}

const FULL = "No room for another advance. Spend one first, then add the XP.";

async function gain(actor, amount) {
  const result = afterGain(actor, amount);
  if (!result) {
    ui.notifications.warn(FULL);
    return null;
  }
  await actor.update({ "system.xp.value": result.value, "system.advancements.value": result.advances });
  return result;
}

export const gainXp = actor => once(actor, () => gain(actor, 1));

async function taskQuestions(actor, field) {
  const tasks = ids(actor, field).map(id => resolve(actor, id)).filter(Boolean);
  return Promise.all(tasks.map(async task => {
    const text = document.createElement("template");
    text.innerHTML = await describe(actor, task);
    return text.content.textContent.trim() || task.name;
  }));
}

/** As on the vanilla sheet: at most 1 XP from plain tasks and 2 from bold ones. */
function readAnswers(form) {
  const count = name => form.querySelectorAll(`input[name^="${name}"]:checked`).length;
  const answers = [
    ["Survived", count("survival")], ["First agenda", Math.min(1, count("plain-"))],
    ["Bold agenda", Math.min(2, count("bold-"))], ["Injury or affliction", count("harm")]
  ].filter(([, xp]) => xp);
  return { answers, total: answers.reduce((sum, [, xp]) => sum + xp, 0) };
}

function describeGain(actor, total) {
  const result = afterGain(actor, total);
  if (!result) return FULL;
  const { xp, advancements } = actor.system;
  const advances = result.advances - advancements.value;
  return `+${total} XP: ${result.value}/${xp.max}${advances ? `, and ${advances} ${advances === 1 ? "advance" : "advances"}` : ""}`;
}

export const endSession = actor => once(actor, async () => {
  const { DialogV2 } = foundry.applications.api;
  const [plain, bold] = await Promise.all([PLAIN, BOLD].map(field => taskQuestions(actor, field)));
  const tasks = (list, name) => list.length
    ? list.map((text, index) => option(`${name}-${index}`, escape(text), [])).join("")
    : `<p class="castle-roll-description">No tasks here.</p>`;
  const content = `<div class="castle-roll-options">
      ${option("survival", "Did you survive?", ["1 XP"])}
      ${option("harm", "Did you take an injury or affliction?", ["1 XP"])}
      <h3>Did you follow your first agenda? <small>up to 1 XP</small></h3>${tasks(plain, "plain")}
      <h3>Did you follow your bold agendas? <small>up to 2 XP</small></h3>${tasks(bold, "bold")}
    </div>
    <p class="castle-pool" aria-live="polite"></p>`;
  const result = await DialogV2.wait({
    classes: ["castle-roll-dialog"],
    window: { title: `End of session: ${actor.name}`, icon: "fas fa-flag-checkered" },
    position: { width: 420 },
    content,
    rejectClose: false,
    buttons: [
      { action: "award", label: "Add XP", icon: "fas fa-check", default: true, callback: (event, button) => readAnswers(button.form) },
      { action: "cancel", label: "Cancel", icon: "fas fa-times", callback: () => null }
    ],
    // v13+ passes the dialog as the second argument; v12 passes its element.
    render: (event, target) => {
      const root = target.element ?? target;
      const form = root.querySelector("form") ?? root.closest("form");
      const refresh = () => {
        const { total } = readAnswers(form);
        form.querySelector(".castle-pool").textContent = describeGain(actor, total);
        form.querySelector("[data-action=award]").disabled = !total || !afterGain(actor, total);
      };
      form.addEventListener("input", refresh);
      refresh();
    }
  });
  if (!result?.total) return;
  const summary = describeGain(actor, result.total);
  if (!(await gain(actor, result.total))) return;
  const { xp, advancements } = actor.system;
  await toChat(actor, `<h3>End of session</h3><ul>${result.answers.map(([label, amount]) => `<li>${label}: ${amount} XP</li>`).join("")}</ul>
    <p><strong>${summary}</strong></p><p>XP ${xp.value}/${xp.max}, advances ${advancements.value}/${advancements.max}</p>`);
});

export const restDice = actor => REST_DICE + (actor.system.restDiceModifier || 0);

export const rollRest = actor => once(actor, async () => {
  const dice = restDice(actor);
  if (dice < 1) {
    ui.notifications.warn(`${actor.name} has no rest dice: the modifier is ${actor.system.restDiceModifier}.`);
    return;
  }
  const roll = await new Roll(`${dice}d3`).evaluate();
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `<h3>Rest: ${roll.dice[0].results.map(die => die.result).join(", ")}</h3>
      <p>Exorcists rest as a group, and pressure rises by 1. Assign each die to one of these. The same one may be picked twice.</p>
      <ul><li>Regain that many psyche bursts</li><li>Recover that much stress</li><li>Erase that many slashes on a hook</li></ul>
      <p>Resting also ends or resets some powers and abilities.</p>`
  });
});
