import { burstPowers, suggestedCost } from "./blasphemy.mjs";
import { chatContent, toChat } from "./text.mjs";

const MINOR_USES = [
  "+1 die to a roll, mine or an ally's", "Produce faint light or aura", "Produce minor force at a distance",
  "Make electrical lights flicker", "Warm or cool a body's surface", "Blast"
];
const CUSTOM = "custom";

const escape = text => Handlebars.escapeExpression(text);

/**
 * Ask what to spend psyche bursts on, spend them and tell the chat.
 * @param {string} [powerId] The power to preselect.
 */
export async function usePsycheBurst(actor, powerId) {
  const { DialogV2 } = foundry.applications.api;
  const id = `castle-burst-${actor.id}`;
  await foundry.applications.instances.get(id)?.close();

  const powers = burstPowers(actor);
  // Minor uses and the player's own ideas cost one burst.
  const costOf = value => {
    const power = powers.find(power => power.id === value);
    return power ? suggestedCost(power) : { bursts: 1, listed: true };
  };
  const left = () => Number(actor.system.psycheBurst.value) || 0;
  const options = powers.map(power =>
    `<option value="${power.id}" ${power.id === powerId ? "selected" : ""}>${escape(power.name)}</option>`).join("");
  const content = `<div class="castle-fields">
      <label><span>Use</span><select name="use">
        ${options ? `<optgroup label="Powers">${options}</optgroup>` : ""}
        <optgroup label="Minor uses">${MINOR_USES.map((use, i) => `<option value="minor-${i}">${escape(use)}</option>`).join("")}</optgroup>
        <option value="${CUSTOM}">Something else</option>
      </select></label>
      <label class="castle-custom-use" hidden><span>Describe</span><input type="text" name="custom"></label>
      <label><span>Bursts</span><span class="castle-burst-count"><input type="number" name="count" min="0" max="${left()}" step="1"><button type="button" data-all-bursts>All</button></span></label>
    </div>
    <p class="castle-pool" aria-live="polite"></p>`;

  const read = form => ({
    use: form.elements.use.value, custom: form.elements.custom.value.trim(),
    count: Math.max(0, Math.trunc(Number(form.elements.count.value)) || 0)
  });

  const choice = await DialogV2.wait({
    id,
    classes: ["castle-roll-dialog"],
    window: { title: `Psyche burst: ${actor.name}`, icon: "fas fa-bolt" },
    position: { width: 380 },
    content,
    rejectClose: false,
    buttons: [
      { action: "use", label: "Use", icon: "fas fa-bolt", default: true, callback: (event, button) => read(button.form) },
      { action: "cancel", label: "Cancel", icon: "fas fa-times", callback: () => null }
    ],
    // v13+ passes the dialog as the second argument; v12 passes its element.
    render: (event, target) => {
      const root = target.element ?? target;
      const form = root.querySelector("form") ?? root.closest("form");
      const refresh = () => {
        const { use, count } = read(form);
        form.querySelector(".castle-custom-use").hidden = use !== CUSTOM;
        form.querySelector(".castle-pool").textContent = count > left() ? `Not enough bursts: ${left()} left`
          : count ? `${left()} left, ${left() - count} after this` : costOf(use).listed ? "No burst spent" : "No cost listed, check the power's text";
      };
      const suggest = () => { form.elements.count.value = costOf(form.elements.use.value).bursts; };
      form.addEventListener("input", event => {
        if (event.target === form.elements.use) suggest();
        refresh();
      });
      form.querySelector("[data-all-bursts]").addEventListener("click", () => {
        form.elements.count.value = left();
        refresh();
      });
      suggest();
      refresh();
    }
  });
  if (!choice || typeof choice !== "object") return;

  // Read everything again: the character may have changed while the dialog was open.
  const bursts = left();
  if (choice.count > bursts) {
    ui.notifications.warn(`Not enough psyche bursts: ${bursts} left. Nothing was used.`);
    return;
  }
  const power = burstPowers(actor).find(item => item.id === choice.use);
  const minor = MINOR_USES[Number(choice.use.replace("minor-", ""))];
  if (choice.use === CUSTOM && !choice.custom) {
    ui.notifications.warn("Describe what the burst is used for. Nothing was used.");
    return;
  }
  if (!power && !minor && choice.use !== CUSTOM) {
    ui.notifications.warn("That power is no longer on this character. Nothing was used.");
    return;
  }
  if (choice.count) await actor.update({ "system.psycheBurst.value": bursts - choice.count });
  const spent = choice.count ? `Spent ${choice.count} psyche burst${choice.count > 1 ? "s" : ""}, ${bursts - choice.count} left.` : "Used without spending a burst.";
  const body = power ? chatContent(actor, power) : `<h3>${escape(minor ?? choice.custom)}</h3>`;
  await toChat(actor, `${body}<p><em>${spent}</em></p>`);
}
