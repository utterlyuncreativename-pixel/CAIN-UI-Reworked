import { option, who } from "./roll-dialog.mjs";
import { once } from "./sin.mjs";
import { toChat } from "./text.mjs";

const BURSTS = 3;

/** What the start of a mission sets, as vanilla's "Reset Mission" does. Only what is not there yet. */
function startChanges({ system: { stress, psycheBurst, kitPoints } }) {
  return [
    { key: "stress", option: "Clear stress", label: "Stress", from: stress.value, to: 0 },
    { key: "psycheBurst", option: "Ready psyche bursts", label: "Burst", from: psycheBurst.value, to: Math.min(BURSTS, psycheBurst.max) },
    { key: "kitPoints", option: "Refill kit points", label: "Kit points", from: kitPoints.value, to: kitPoints.max }
  ].filter(change => change.from !== change.to);
}

const step = change => `${change.from} \u2192 ${change.to}`;

export const startMission = actor => once(actor, async () => {
  const list = startChanges(actor);
  if (!list.length) {
    ui.notifications.info(`${actor.name} is ready for a mission.`);
    return;
  }
  const chosen = await foundry.applications.api.DialogV2.wait({
    classes: ["castle-roll-dialog"],
    window: { title: "Start mission" },
    position: { width: 380 },
    content: `${who(actor)}<div class="castle-roll-options is-named">
      ${list.map(change => option(change.key, change.option, [step(change)], false, true)).join("")}</div>`,
    rejectClose: false,
    buttons: [
      {
        action: "start", label: "Start", class: "castle-paper", default: true,
        callback: (event, button) => list.filter(change => button.form.elements[change.key].checked).map(change => change.key)
      },
      { action: "cancel", label: "Cancel", callback: () => null }
    ]
  });
  if (!Array.isArray(chosen)) return;
  // The character may have changed while the window was open.
  const changes = startChanges(actor).filter(change => chosen.includes(change.key));
  if (!changes.length) return;
  await actor.update(Object.fromEntries(changes.map(change => [`system.${change.key}.value`, change.to])));
  await toChat(actor, `<h3>Mission start</h3><ul>${changes.map(change => `<li>${change.label}: ${step(change)}</li>`).join("")}</ul>`);
});
