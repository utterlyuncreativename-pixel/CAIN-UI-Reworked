import { counter, option, wireCounters, who } from "./roll-dialog.mjs";
import { toChat } from "./text.mjs";

/*
 * What happens when an exorcist gets hurt. Some abilities break these rules on purpose, so the sheet always asks,
 * and every part can be left out.
 */

const MODULE = "cain-castle";
// How much maximum stress the current injuries took away, so that healing gives back no more than that.
const TAKEN = "injuryStress";
const MAX_LEFTOVER = 30, MIN_STRESS = 1;

const taken = actor => Number(actor.getFlag(MODULE, TAKEN)) || 0;
export const arrow = (label, from, to) => `${label}: ${from} \u2192 ${to}`;

/** Nobody dies by a click: the sheet only says so. */
const atTheBrink = ({ system: { injuries } }) => injuries.value >= injuries.max;

/**
 * An injury clears stress and lowers its maximum while it lasts, and the stress left over starts filling the track again.
 * The last injury carries nothing over.
 */
function injure({ system: s }, { leftover, lowerMax, agony }) {
  let injuries = s.injuries.value, max = s.stress.max, rest = leftover, gained = 0;
  do {
    rest = gained ? rest - max : rest;
    injuries++;
    gained++;
    if (lowerMax) max = Math.max(MIN_STRESS, max - 1);
  } while (injuries < s.injuries.max && rest >= max);
  const last = injuries >= s.injuries.max;
  return {
    gained, injuries, max, last, stress: last ? 0 : rest, lost: last ? rest : 0,
    agony: agony ? Math.max(s.divineAgony.value, Math.min(s.divineAgony.max, s.divineAgony.value + gained)) : s.divineAgony.value
  };
}

function describe({ system: s }, result) {
  return [
    arrow("Injuries", s.injuries.value, result.injuries),
    arrow("Stress", `${s.stress.value}/${s.stress.max}`, `${result.stress}/${result.max}`),
    ...(result.agony !== s.divineAgony.value ? [arrow("Divine Agony", s.divineAgony.value, result.agony)] : [])
  ];
}

const BRINK = "On the brink of death: any further stress means instant death.";

/** Ask before an injury is marked, and show what it does. */
export async function takeInjury(actor, { full = false } = {}) {
  const { DialogV2 } = foundry.applications.api;
  const id = `castle-injury-${actor.id}`;
  await foundry.applications.instances.get(id)?.close();
  const read = form => ({
    leftover: Math.min(MAX_LEFTOVER, Math.max(0, Math.trunc(Number(form.elements.leftover.value)) || 0)),
    lowerMax: form.elements.lowerMax.checked, agony: form.elements.agony.checked
  });
  const { divineAgony } = actor.system, agonyFull = divineAgony.value >= divineAgony.max;
  const choice = await DialogV2.wait({
    id,
    classes: ["castle-roll-dialog"],
    window: { title: full ? "Stress is full" : "Injury" },
    position: { width: 380 },
    content: `${who(actor)}<p class="castle-roll-description">An injury clears your stress. Stress beyond the maximum carries over.</p>
      <div class="castle-fields"><label for="${id}-leftover"><span>Excess</span>${counter("leftover", { id: `${id}-leftover`, max: MAX_LEFTOVER })}</label></div>
      <div class="castle-roll-options is-named">
        ${option("lowerMax", "Lower maximum stress", [], false, true)}
        ${option("agony", "Gain Divine Agony", [], agonyFull, !agonyFull)}
      </div>
      <div class="castle-pool" aria-live="polite"></div>`,
    rejectClose: false,
    buttons: [
      { action: "injure", label: "Take injury", class: "castle-paper", default: true, callback: (event, button) => read(button.form) },
      { action: "cancel", label: "Not now", callback: () => null }
    ],
    // v13+ passes the dialog as the second argument; v12 passes its element.
    render: (event, target) => {
      const root = target.element ?? target;
      const form = root.querySelector("form") ?? root.closest("form");
      wireCounters(form);
      const refresh = () => {
        const result = injure(actor, read(form));
        const lines = [...describe(actor, result), ...(result.lost ? [`${result.lost} stress is not carried over`] : [])];
        form.querySelector(".castle-pool").innerHTML = lines.map(line => `<div>${line}</div>`).join("")
          + (result.last ? `<div class="castle-warning">${BRINK}</div>` : "");
      };
      form.addEventListener("input", refresh);
      refresh();
    }
  });
  if (!choice || typeof choice !== "object") return;
  // The character may have changed while the window was open.
  if (atTheBrink(actor)) return warnBrink(actor);

  const result = injure(actor, choice), lines = describe(actor, result);
  await actor.update({
    "system.injuries.value": result.injuries, "system.divineAgony.value": result.agony,
    "system.stress": { value: result.stress, max: result.max },
    [`flags.${MODULE}.${TAKEN}`]: taken(actor) + actor.system.stress.max - result.max
  });
  await toChat(actor, `<h3>${result.gained > 1 ? `${result.gained} injuries` : "Injury"}</h3><ul>${lines.map(line => `<li>${line}</li>`).join("")}</ul>
    ${result.last ? `<p><strong>${BRINK}</strong></p>` : ""}`);
}

const warnBrink = actor => ui.notifications.warn(`${actor.name} was on the brink of death. By the rules, this stress means instant death.`);

/** Set stress from a tracker. Filling it, or adding to a full one, offers an injury. */
export async function setStress(actor, wanted, ask = true) {
  const { value, max } = actor.system.stress;
  const next = Math.min(max, Math.max(0, wanted));
  if (next !== value) await actor.update({ "system.stress.value": next });
  if (!ask || wanted <= value) return;
  if (atTheBrink(actor)) warnBrink(actor);
  else if (next >= max) await takeInjury(actor, { full: true });
}

/** Set injuries from the tracker. One more asks what it does, one less offers the maximum stress back. */
export async function setInjuries(actor, wanted, ask = true) {
  const { value } = actor.system.injuries;
  if (ask && wanted > value) return takeInjury(actor);
  const back = Math.min(taken(actor), value - wanted);
  if (!ask || back < 1) return actor.update({ "system.injuries.value": wanted });

  const { stress } = actor.system;
  const choice = await foundry.applications.api.DialogV2.wait({
    classes: ["castle-roll-dialog"],
    window: { title: "Heal injury" },
    position: { width: 360 },
    content: `${who(actor)}<div class="castle-roll-options is-named">${option("raiseMax", "Restore maximum stress", [`+${back}`], false, true)}</div>
      <div class="castle-pool"><div>${arrow("Injuries", value, wanted)}</div></div>`,
    rejectClose: false,
    buttons: [
      { action: "heal", label: "Heal", class: "castle-paper", default: true, callback: (event, button) => ({ raiseMax: button.form.elements.raiseMax.checked }) },
      { action: "cancel", label: "Cancel", callback: () => null }
    ]
  });
  if (!choice || typeof choice !== "object") return;
  await actor.update({
    "system.injuries.value": wanted,
    ...(choice.raiseMax ? { "system.stress.max": stress.max + back } : {}),
    // Kept lowered on purpose: then it is no longer the injury's doing.
    [`flags.${MODULE}.${TAKEN}`]: taken(actor) - back
  });
}

/** What healing every injury does. It gives back the maximum stress they took. */
export function allHealed(actor) {
  const maxStress = actor.system.stress.max + taken(actor);
  return { maxStress, update: { "system.injuries.value": 0, "system.stress.max": maxStress, [`flags.${MODULE}.${TAKEN}`]: 0 } };
}

/** Offer the Divine Agony that comes with something bad. Asks nothing when it is full already. */
export async function offerAgony(actor, reason) {
  const { DialogV2 } = foundry.applications.api;
  const { value, max } = actor.system.divineAgony;
  if (value >= max) return;
  const id = `castle-agony-${actor.id}`;
  await foundry.applications.instances.get(id)?.close();
  const action = await DialogV2.wait({
    id,
    classes: ["castle-roll-dialog"],
    window: { title: "Divine Agony" },
    position: { width: 340 },
    content: `${who(actor)}<p class="castle-roll-description">${Handlebars.escapeExpression(reason)}</p>
      <p class="castle-pool">${arrow("Divine Agony", value, value + 1)}</p>`,
    rejectClose: false,
    buttons: [{ action: "gain", label: "Gain it", class: "castle-paper", default: true }, { action: "skip", label: "No" }]
  });
  if (action !== "gain") return;
  // It may have changed while the window was open.
  const now = actor.system.divineAgony;
  await actor.update({ "system.divineAgony.value": Math.min(now.max, now.value + 1) });
}
