import { toChat } from "./text.mjs";

const REST_DICE = 2;
const HOOKS = "flags.cain-castle.hooks";
const UNUSED = "none";

const escape = text => Handlebars.escapeExpression(text);

export const restDice = actor => REST_DICE + (actor.system.restDiceModifier || 0);

/** Everything a rest die can go to right now. Bursts go up; stress and hooks go down. */
function targets(actor) {
  const { psycheBurst, stress } = actor.system;
  const hooks = foundry.utils.getProperty(actor, HOOKS);
  return [
    { key: "burst", option: "Regain psyche bursts", label: "Burst", value: psycheBurst.value, room: psycheBurst.max - psycheBurst.value, step: 1 },
    { key: "stress", option: "Recover stress", label: "Execution", value: stress.value, room: stress.value, step: -1 },
    ...(Array.isArray(hooks) ? hooks : []).map(hook => ({
      key: `hook-${hook.id}`, hook: hook.id, option: `Hook: ${hook.name || "Untitled"}`, label: hook.name || "Untitled hook",
      value: hook.value || 0, room: hook.value || 0, step: -1
    }))
  ].filter(target => target.room > 0);
}

/** A starting choice: each die goes where the most of it is used. */
function suggest(list, dice) {
  const room = new Map(list.map(target => [target.key, target.room]));
  return dice.map(die => {
    let best = UNUSED, used = 0;
    for (const [key, left] of room) if (Math.min(left, die) > used) [best, used] = [key, Math.min(left, die)];
    if (used) room.set(best, room.get(best) - used);
    return best;
  });
}

/** What the choices change. Nothing goes past its limit, so part of a die can be wasted. */
function outcome(list, dice, choices) {
  return list.map(target => {
    const total = dice.reduce((sum, die, i) => sum + (choices[i] === target.key ? die : 0), 0);
    const used = Math.min(total, target.room);
    return { ...target, total, after: target.value + target.step * used, wasted: total - used };
  }).filter(target => target.total);
}

const describeChange = change =>
  `${change.label}: ${change.value} \u2192 ${change.after}${change.wasted ? ` (${change.wasted} wasted)` : ""}`;

async function assignDice(actor, id, dice) {
  const list = targets(actor);
  if (!list.length) {
    ui.notifications.info(`${actor.name} has nothing to recover.`);
    return null;
  }
  const first = suggest(list, dice);
  const options = chosen => [...list.map(target => [target.key, target.option]), [UNUSED, "Don't use"]].map(([key, text]) =>
    `<option value="${escape(key)}" ${key === chosen ? "selected" : ""}>${escape(text)}</option>`).join("");
  const content = `<div class="castle-fields">${dice.map((die, i) =>
    `<label><span>Die ${i + 1}: <strong>${die}</strong></span><select name="die-${i}">${options(first[i])}</select></label>`).join("")}</div>
    <div class="castle-pool" aria-live="polite"></div>`;
  const read = form => dice.map((_, i) => form.elements[`die-${i}`].value);

  return foundry.applications.api.DialogV2.wait({
    id,
    classes: ["castle-roll-dialog"],
    window: { title: `Rest: ${actor.name}`, icon: "fas fa-bed" },
    position: { width: 380 },
    content,
    rejectClose: false,
    buttons: [
      { action: "apply", label: "Apply", icon: "fas fa-check", default: true, callback: (event, button) => read(button.form) },
      { action: "cancel", label: "Cancel", icon: "fas fa-times", callback: () => null }
    ],
    // v13+ passes the dialog as the second argument; v12 passes its element.
    render: (event, target) => {
      const root = target.element ?? target;
      const form = root.querySelector("form") ?? root.closest("form");
      const refresh = () => {
        const lines = outcome(targets(actor), dice, read(form)).map(describeChange);
        form.querySelector(".castle-pool").innerHTML = (lines.length ? lines : ["Nothing recovered"]).map(line => `<div>${escape(line)}</div>`).join("");
      };
      form.addEventListener("input", refresh);
      refresh();
    }
  });
}

async function applyRest(actor, dice, choices) {
  // Read everything again: the character may have changed while the window was open.
  const changes = outcome(targets(actor), dice, choices);
  if (!changes.length) return;
  const update = {};
  for (const change of changes) {
    if (change.key === "burst") update["system.psycheBurst.value"] = change.after;
    else if (change.key === "stress") update["system.stress.value"] = change.after;
    else {
      update[HOOKS] ??= foundry.utils.deepClone(foundry.utils.getProperty(actor, HOOKS));
      update[HOOKS].find(hook => hook.id === change.hook).value = change.after;
    }
  }
  await actor.update(update);
  await toChat(actor, `<h3>Rested</h3><ul>${changes.map(change => `<li>${escape(describeChange(change))}</li>`).join("")}</ul>`);
}

const resting = new Set();

/** Roll the rest dice, then let the player assign them. Cancelling leaves the roll in chat. */
export async function rollRest(actor) {
  const id = `castle-rest-${actor.id}`;
  if (resting.has(actor.uuid)) {
    foundry.applications.instances.get(id)?.bringToFront();
    return;
  }
  const count = restDice(actor);
  if (count < 1) {
    ui.notifications.warn(`${actor.name} has no rest dice: the modifier is ${actor.system.restDiceModifier}.`);
    return;
  }
  resting.add(actor.uuid);
  try {
    const roll = await new Roll(`${count}d3`).evaluate();
    const dice = roll.dice[0].results.map(die => die.result);
    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor }),
      flavor: `<h3>Rest: ${dice.join(", ")}</h3>
        <p>Exorcists rest as a group, and pressure rises by 1. Assign each die to one of these. The same one may be picked twice.</p>
        <ul><li>Regain that many psyche bursts</li><li>Recover that much stress</li><li>Erase that many slashes on a hook</li></ul>
        <p>Resting also ends or resets some powers and abilities.</p>`
    });
    const choices = await assignDice(actor, id, dice);
    if (Array.isArray(choices)) await applyRest(actor, dice, choices);
  } finally {
    resting.delete(actor.uuid);
  }
}
