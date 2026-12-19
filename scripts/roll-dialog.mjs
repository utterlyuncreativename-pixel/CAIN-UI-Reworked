/** Base dice for a skill key, or for "psyche". */
function baseDice(actor, skill) {
  return Number(skill === "psyche" ? actor.system.psyche : actor.system.skills[skill]?.value) || 0;
}

export function option(name, label, chips, disabled = false) {
  return `<label class="castle-check ${disabled ? "is-disabled" : ""}"><input type="checkbox" name="${name}" ${disabled ? "disabled" : ""}>
    <span class="castle-check-box" aria-hidden="true"></span><span>${label}</span>
    <span class="castle-chips">${chips.map(chip => `<span class="castle-chip">${chip}</span>`).join("")}</span></label>`;
}

function readOptions(form) {
  const checked = name => form.elements[name].checked;
  const extra = Math.trunc(Number(form.elements.extra.value)) || 0;
  return {
    teamwork: checked("teamwork"), setup: checked("setup"), hard: checked("hard"),
    agony: checked("agony"), burst: checked("burst"), extra: Math.min(30, Math.max(0, extra))
  };
}

/** Mirrors the dice count in the system's _performRoll. */
function describePool(actor, skill, o) {
  const dice = baseDice(actor, skill) + o.extra + (o.teamwork ? 1 : 0) + (o.setup ? 1 : 0) + (o.burst ? 1 : 0)
    + (o.agony ? Number(actor.system.divineAgony.value) || 0 : 0);
  const success = o.hard ? "success on 6" : "success on 4+";
  return dice > 0 ? `${dice}d6, ${success}` : `2d6 keep lowest, ${success}`;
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
  const content = `<p class="castle-roll-description">${game.i18n.localize(`CAIN.Skill.${skill}.description`)}</p>
    <div class="castle-roll-options">
      ${option("teamwork", "Teamwork", ["+1 die"])}
      ${option("setup", "Setup", ["+1 die"])}
      ${option("agony", "Divine Agony", agony ? [`+${agony} ${agony === 1 ? "die" : "dice"}`] : ["none marked"], !agony)}
      ${option("burst", "Psyche Burst", bursts ? ["+1 die", `${bursts} left`] : ["none left"], !bursts)}
      ${option("hard", "Hard", [])}
      <label class="castle-extra"><span>Extra dice</span><input type="number" name="extra" value="0" min="0" max="30" step="1"></label>
    </div>
    <p class="castle-pool" aria-live="polite">${describePool(actor, skill, { extra: 0 })}</p>`;

  const result = await DialogV2.wait({
    id,
    classes: ["castle-roll-dialog"],
    window: { title: `${label} roll: ${actor.name}`, icon: "fas fa-dice" },
    position: { width: 360 },
    content,
    rejectClose: false,
    buttons: [
      { action: "roll", label: "Roll", icon: "fas fa-dice", default: true, callback: (event, button) => readOptions(button.form) },
      { action: "cancel", label: "Cancel", icon: "fas fa-times", callback: () => null }
    ],
    // v13+ passes the dialog as the second argument; v12 passes its element.
    render: (event, target) => {
      const root = target.element ?? target;
      const form = root.querySelector("form") ?? root.closest("form");
      const pool = form.querySelector(".castle-pool");
      form.addEventListener("input", () => { pool.textContent = describePool(actor, skill, readOptions(form)); });
    }
  });
  return result && typeof result === "object" ? result : null;
}
