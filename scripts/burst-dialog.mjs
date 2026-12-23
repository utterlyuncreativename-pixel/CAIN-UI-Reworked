import { burstPowers, suggestedCost } from "./blasphemy.mjs";
import { who } from "./roll-dialog.mjs";
import { chatContent, toChat } from "./text.mjs";

// Word for word the vanilla sheet's "Common Psyche Uses".
const COMMON_USES = [
  "Add +1 advantage die to roll", "Produce faint light or aura", "Produce minor force at distance",
  "Make electrical lights flicker", "Warm or cool body surface", "Blast"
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
  // Common uses and the player's own ideas cost one burst.
  const costOf = value => {
    const power = powers.find(power => power.id === value);
    return power ? suggestedCost(power) : { bursts: 1, listed: true };
  };
  const left = () => Number(actor.system.psycheBurst.value) || 0;
  const options = powers.map(power =>
    `<option value="${power.id}" ${power.id === powerId ? "selected" : ""}>${escape(power.name)}</option>`).join("");
  const content = `${who(actor)}<div class="castle-fields">
      <label><span>Use</span><select name="use">
        ${options ? `<optgroup label="Powers">${options}</optgroup>` : ""}
        <optgroup label="Common uses">${COMMON_USES.map((use, i) => `<option value="common-${i}">${escape(use)}</option>`).join("")}</optgroup>
        <option value="${CUSTOM}">Something else</option>
      </select></label>
      <label class="castle-custom-use" hidden><span>Describe</span><input type="text" name="custom"></label>
      <label for="${id}-count"><span>Bursts</span><span class="castle-burst-count"><button type="button" data-burst-step="-1" aria-label="One burst less">&minus;</button><input type="number" name="count" id="${id}-count" min="0" max="${left()}" step="1"><button type="button" data-burst-step="1" aria-label="One burst more">+</button><button type="button" data-all-bursts>All</button></span></label>
    </div>
    <p class="castle-pool" aria-live="polite"></p>`;

  const read = form => ({
    use: form.elements.use.value, custom: form.elements.custom.value.trim(),
    count: Math.max(0, Math.trunc(Number(form.elements.count.value)) || 0)
  });

  const choice = await DialogV2.wait({
    id,
    classes: ["castle-roll-dialog"],
    window: { title: "Psyche burst" },
    position: { width: 380 },
    content,
    rejectClose: false,
    buttons: [
      { action: "use", label: "Use", class: "castle-paper", default: true, callback: (event, button) => read(button.form) },
      { action: "cancel", label: "Cancel", callback: () => null }
    ],
    // v13+ passes the dialog as the second argument; v12 passes its element.
    render: (event, target) => {
      const root = target.element ?? target;
      const form = root.querySelector("form") ?? root.closest("form");
      const steps = form.querySelectorAll("[data-burst-step]");
      const refresh = () => {
        const { use, count } = read(form);
        for (const button of steps) button.disabled = button.dataset.burstStep > 0 ? count >= left() : count <= 0;
        form.querySelector(".castle-custom-use").hidden = use !== CUSTOM;
        form.querySelector(".castle-pool").textContent = count > left() ? `Not enough bursts: ${left()} left`
          : count ? `${left()} left, ${left() - count} after this` : costOf(use).listed ? "No burst spent" : "No cost listed, check the power's text";
      };
      const suggest = () => { form.elements.count.value = costOf(form.elements.use.value).bursts; };
      form.addEventListener("input", event => {
        if (event.target === form.elements.use) suggest();
        refresh();
      });
      for (const button of steps) button.addEventListener("click", () => {
        form.elements.count.value = Math.min(left(), Math.max(0, read(form).count + Number(button.dataset.burstStep)));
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
  const common = COMMON_USES[Number(choice.use.replace("common-", ""))];
  if (choice.use === CUSTOM && !choice.custom) {
    ui.notifications.warn("Describe what the burst is used for. Nothing was used.");
    return;
  }
  if (!power && !common && choice.use !== CUSTOM) {
    ui.notifications.warn("That power is no longer on this character. Nothing was used.");
    return;
  }
  if (choice.count) await actor.update({ "system.psycheBurst.value": bursts - choice.count });
  const spent = choice.count ? `Spent ${choice.count} psyche burst${choice.count > 1 ? "s" : ""}, ${bursts - choice.count} left.` : "Used without spending a burst.";
  const body = power ? chatContent(actor, power) : `<h3>${escape(common ?? choice.custom)}</h3>`;
  await toChat(actor, `${body}<p><em>${spent}</em></p>`);
}
