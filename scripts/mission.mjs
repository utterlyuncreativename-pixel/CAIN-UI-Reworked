import { activeBond, surviveMission } from "./bonds.mjs";
import { allHealed } from "./danger.mjs";
import { removeHooks, readHooks } from "./hooks.mjs";
import { confirm, deleteCopies, ids, question, resolve } from "./links.mjs";
import { afterGain } from "./progress.mjs";
import { counter, option, who, wireCounters } from "./roll-dialog.mjs";
import { AFFLICTIONS, once } from "./sin.mjs";
import { toChat } from "./text.mjs";

const MODULE = "cain-castle", MISSIONS = "missions", ACTIVE = "onMission";
const BURSTS = 3, MAX_MISSIONS = 999;
const CATS = ["0", "I", "II", "III", "IV", "V", "VI", "VII"];

// The recovery rules of a mission's end. A table that plays without one can switch it off.
const RULES = {
  halveSin: ["halve sin", "Offer to halve sin, rounded up."],
  healInjuries: ["heal injuries", "Offer to heal all injuries and give back the maximum stress they took."],
  clearAfflictions: ["clear afflictions", "Offer to remove afflictions."],
  resetHooks: ["reset hooks", "Offer to remove hooks."],
  payScrip: ["pay scrip", "Ask how the hunt went and pay scrip for it, plus 1 XP and 1 scrip for each dead exorcist recovered."]
};
const setting = rule => `endMission.${rule}`;
const follows = rule => game.settings.get(MODULE, setting(rule));

export function registerMissionSettings() {
  for (const [rule, [name, hint]] of Object.entries(RULES)) {
    game.settings.register(MODULE, setting(rule), { name: `End mission: ${name}`, hint, scope: "world", config: true, type: Boolean, default: true });
  }
}

/** What the start of a mission sets, as vanilla's "Reset Mission" does. Only what is not there yet. */
function startChanges(actor) {
  const { stress, psycheBurst, kitPoints, injuries } = actor.system, hooks = readHooks(actor);
  return [
    { key: "stress", option: "Clear stress", label: "Stress", from: stress.value, to: 0 },
    // Left over from before, or kept on purpose at the end of the last mission.
    ...(follows("healInjuries") ? [{ key: "injuries", option: "Heal injuries", label: "Injuries", from: injuries.value, to: 0, update: allHealed(actor).update }] : []),
    ...(follows("resetHooks") ? [{ key: "hooks", option: "Remove hooks", label: "Hooks", from: hooks.length, to: 0, update: removeHooks(actor, hooks.map(hook => hook.id)) }] : []),
    { key: "psycheBurst", option: "Ready psyche bursts", label: "Burst", from: psycheBurst.value, to: Math.min(BURSTS, psycheBurst.max) },
    { key: "kitPoints", option: "Refill kit points", label: "Kit points", from: kitPoints.value, to: kitPoints.max }
  ].filter(change => change.from !== change.to);
}

const step = change => `${change.from} \u2192 ${change.to}`;

/** Whether this character is on a mission. The sheet offers to start one or to end it, never both. */
export const onMission = actor => !!actor.getFlag(MODULE, ACTIVE);

export const startMission = actor => once(actor, async () => {
  const list = startChanges(actor);
  const without = ["stress", ...(follows("healInjuries") ? ["injuries"] : []), ...(follows("resetHooks") ? ["hooks"] : [])]
    .join(", ").replace(/, (\w+)$/, " or $1");
  const chosen = await foundry.applications.api.DialogV2.wait({
    classes: ["castle-roll-dialog"],
    window: { title: "Start mission" },
    position: { width: 380 },
    content: `${who(actor)}<p class="castle-roll-description">A new hunt begins. An exorcist starts it with no ${without}, ${BURSTS} psyche bursts and full kit points.</p>${list.length ? `<div class="castle-roll-options is-named">
      ${list.map(change => option(change.key, change.option, [step(change)], false, true)).join("")}</div>` : ""}`,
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
  await actor.update({
    [`flags.${MODULE}.${ACTIVE}`]: true, ...Object.assign({}, ...changes.map(change => change.update ?? { [`system.${change.key}.value`]: change.to }))
  });
  const lines = changes.map(change => `<li>${change.label}: ${step(change)}</li>`).join("");
  await toChat(actor, `<h3>Mission start</h3>${lines ? `<ul>${lines}</ul>` : ""}`);
});

/** Leave a mission without ending it, for one that was started by mistake. */
export async function cancelMission(actor) {
  if (await confirm(actor, "Cancel mission", "Cancel this mission? Nothing recovers and it does not count as survived.",
    { button: "Cancel mission", cancel: "Keep it" })) await actor.setFlag(MODULE, ACTIVE, false);
}

const escape = text => Handlebars.escapeExpression(text);

/** Missions needed for each CAT, from the system. The highest ones have no number: surviving does not reach them. */
const catMissions = actor => (actor.sheet?.sheetConstants?.CATSessionNumbers ?? []).map(Number);
const catOf = actor => Number(actor.system.CATLEVEL.value) || 0;

/** Whether an exorcist of this CAT can have survived this many missions. */
function fits(needed, cat, missions) {
  const next = needed[cat + 1];
  return missions >= leastFor(needed, cat) && (!Number.isFinite(next) || missions < next || next === needed[cat]);
}
const leastFor = (needed, cat) => needed.slice(0, cat + 1).findLast(Number.isFinite) ?? 0;

/**
 * Missions survived. The system has no field for them, so they are a flag of ours, tied to CAT in both directions. A count that
 * does not fit, because CAT was changed here or on the vanilla sheet, reads as the least that CAT takes.
 */
export function missionsSurvived(actor) {
  const needed = catMissions(actor), cat = catOf(actor), count = Number(actor.getFlag(MODULE, MISSIONS)) || 0;
  return fits(needed, cat, count) ? count : leastFor(needed, cat);
}

/** The CAT that goes with a number of missions: the current one while it fits. */
function catFor(actor, missions) {
  const needed = catMissions(actor), cat = catOf(actor);
  return !needed.length || fits(needed, cat, missions) ? cat : needed.findLastIndex(count => count <= missions);
}

const missionUpdate = (actor, missions) => ({ [`flags.${MODULE}.${MISSIONS}`]: missions, "system.CATLEVEL.value": catFor(actor, missions) });

/** Correct the count by hand. CAT follows. */
export const setMissions = (actor, missions) =>
  actor.update(missionUpdate(actor, Math.min(MAX_MISSIONS, Math.max(0, Math.trunc(Number(missions)) || 0))));

/** What surviving this mission does to the count and to CAT. */
function countMission(actor) {
  const from = missionsSurvived(actor), to = from + 1, cat = catOf(actor), after = catFor(actor, to);
  return { missions: { from, to }, cat: after === cat ? null : { from: CATS[cat], to: CATS[after] } };
}

/** How a hunt can end for those who survive it, and what CAIN pays. */
const OUTCOMES = {
  executed: ["Sin executed", 5], spared: ["Sin spared", 3], gone: ["No sin left, hazard pay", 3], failed: ["Execution failed", -1]
};
const MAX_RECOVERED = 9, MAX_SCRIP = 1000;

/** Scrip and XP for the way the hunt ended. XP is null when there is no room for the advance it would give. */
function payment(actor, { outcome, recovered }) {
  const { scrip, xp } = actor.system;
  const total = Math.min(MAX_SCRIP, Math.max(0, scrip + (OUTCOMES[outcome]?.[1] ?? 0) + recovered));
  return { scrip: { from: scrip, to: total }, xp: recovered ? afterGain(actor, recovered) : { value: xp.value, advances: actor.system.advancements.value } };
}

function describePayment(actor, answers) {
  const { scrip, xp } = payment(actor, answers);
  return [
    `Scrip: ${step(scrip)}`,
    ...(answers.recovered ? [xp ? `XP: +${answers.recovered}${xp.advances > actor.system.advancements.value ? ", and an advance" : ""}` : "No room for more XP: spend an advance first"] : [])
  ];
}

/** Everything the end of a mission can change, by the rules this world follows. */
function endChanges(actor) {
  const { sinOverflow, injuries } = actor.system;
  const sin = Math.ceil(sinOverflow.value / 2), healed = allHealed(actor), bond = activeBond(actor);
  const rows = (rule, prefix, list) => follows(rule) ? list.map(({ id, name }) => ({ key: `${prefix}-${id}`, id, name })) : [];
  return {
    sin: follows("halveSin") && sin !== sinOverflow.value ? { from: sinOverflow.value, to: sin } : null,
    injuries: follows("healInjuries") && injuries.value ? { from: injuries.value, to: 0, ...healed } : null,
    bond, ...countMission(actor),
    afflictions: rows("clearAfflictions", "affliction",
      [...new Set(ids(actor, AFFLICTIONS))].map(id => ({ id, name: resolve(actor, id)?.name ?? "Missing item" }))),
    hooks: rows("resetHooks", "hook", readHooks(actor).map(({ id, name }) => ({ id, name: name || "Untitled" })))
  };
}

/** After a hunt the exorcist survived: recover, and count it towards the next CAT. */
export async function endMission(actor) {
  let bond = null;
  await once(actor, async () => { bond = await settleMission(actor); });
  if (bond) await surviveMission(actor, bond);
}

/** Returns the bond to raise, if any. */
async function settleMission(actor) {
  const offer = endChanges(actor), id = `castle-mission-${actor.id}`;
  const list = (title, rows) => rows.length ? `<h3>${title}</h3>${rows.map(row => option(row.key, escape(row.name), [], false, true)).join("")}` : "";
  const maxStress = offer.injuries && offer.injuries.maxStress !== actor.system.stress.max
    ? [`Max stress ${step({ from: actor.system.stress.max, to: offer.injuries.maxStress })}`] : [];
  const pays = follows("payScrip");
  const read = form => ({
    ticked: [...form.querySelectorAll("input[type=checkbox]:checked")].map(input => input.name),
    ...(pays ? {
      outcome: form.elements.outcome.value,
      recovered: Math.min(MAX_RECOVERED, Math.max(0, Math.trunc(Number(form.elements.recovered.value)) || 0))
    } : {})
  });
  const answers = await foundry.applications.api.DialogV2.wait({
    id,
    classes: ["castle-roll-dialog"],
    window: { title: "End mission" },
    position: { width: 400 },
    content: `${question(actor, "The hunt is over and your exorcist survived.", offer.afflictions.map(row => row.id))}
      ${offer.injuries || offer.afflictions.length
    ? `<p class="castle-roll-description">End the session first if you still need its XP: it asks about injuries and afflictions.</p>` : ""}
      ${pays ? `<div class="castle-fields castle-outcome">
        <label><span>Outcome</span><select name="outcome">${Object.entries(OUTCOMES).map(([key, [label, scrip]]) =>
    `<option value="${key}">${label} (${scrip > 0 ? "+" : "\u2212"}${Math.abs(scrip)} scrip)</option>`).join("")}</select></label>
        <label for="${id}-recovered"><span>Dead recovered</span>${counter("recovered", { id: `${id}-recovered`, max: MAX_RECOVERED })}</label></div>` : ""}
      <div class="castle-roll-options is-named">
        ${offer.sin ? option("sin", "Halve sin", [step(offer.sin)], false, true) : ""}
        ${offer.injuries ? option("injuries", "Heal injuries", [step(offer.injuries), ...maxStress], false, true) : ""}
        ${offer.bond ? option("bond", "Raise bond", [`${escape(offer.bond.name)} ${step(offer.bond)}`], false, true) : ""}
        ${list("Afflictions to clear", offer.afflictions)}${list("Hooks to remove", offer.hooks)}
      </div>
      <div class="castle-pool" aria-live="polite"><div class="castle-payment"></div><div>Missions survived: ${step(offer.missions)}</div>
        ${offer.cat ? `<div>CAT ${offer.cat.from} \u2192 CAT ${offer.cat.to}</div>` : ""}</div>`,
    rejectClose: false,
    buttons: [
      {
        action: "end", label: "End mission", class: "castle-paper", default: true,
        callback: (event, button) => read(button.form)
      },
      { action: "cancel", label: "Cancel", callback: () => null }
    ],
    // v13+ passes the dialog as the second argument; v12 passes its element.
    render: (event, target) => {
      if (!pays) return;
      const root = target.element ?? target;
      const form = root.querySelector("form") ?? root.closest("form");
      wireCounters(form);
      const refresh = () => {
        form.querySelector(".castle-payment").innerHTML = describePayment(actor, read(form)).map(line => `<div>${line}</div>`).join("");
      };
      form.addEventListener("input", refresh);
      refresh();
    }
  });
  if (!answers || typeof answers !== "object") return null;

  // The character may have changed while the window was open.
  const now = endChanges(actor), has = key => answers.ticked.includes(key);
  const afflictions = now.afflictions.filter(row => has(row.key)), hooks = now.hooks.filter(row => has(row.key));
  const gone = afflictions.map(row => row.id);
  const update = { ...missionUpdate(actor, now.missions.to), [`flags.${MODULE}.${ACTIVE}`]: false }, lines = [];
  if (pays) {
    const { scrip, xp } = payment(actor, answers);
    update["system.scrip"] = scrip.to;
    if (xp && answers.recovered) Object.assign(update, { "system.xp.value": xp.value, "system.advancements.value": xp.advances });
    lines.push(OUTCOMES[answers.outcome][0], ...describePayment(actor, answers));
    if (answers.recovered) lines.push(`Dead exorcists recovered: ${answers.recovered}`);
  }
  if (now.sin && has("sin")) {
    update["system.sinOverflow.value"] = now.sin.to;
    lines.push(`Sin: ${step(now.sin)}`);
  }
  if (now.injuries && has("injuries")) {
    Object.assign(update, now.injuries.update);
    lines.push(`Injuries: ${step(now.injuries)}`);
  }
  if (gone.length) {
    update[`system.${AFFLICTIONS}`] = ids(actor, AFFLICTIONS).filter(other => !gone.includes(other));
    lines.push(`Afflictions cleared: ${afflictions.map(row => escape(row.name)).join(", ")}`);
  }
  if (hooks.length) {
    Object.assign(update, removeHooks(actor, hooks.map(row => row.id)));
    lines.push(`Hooks removed: ${hooks.map(row => escape(row.name)).join(", ")}`);
  }
  lines.push(`Missions survived: ${now.missions.to}`);
  if (now.cat) lines.push(`CAT: ${step(now.cat)}`);
  await actor.update(update);
  await deleteCopies(actor, gone);
  await toChat(actor, `<h3>Mission survived</h3><ul>${lines.map(line => `<li>${line}</li>`).join("")}</ul>`);
  return now.bond && has("bond") ? now.bond.id : null;
}
