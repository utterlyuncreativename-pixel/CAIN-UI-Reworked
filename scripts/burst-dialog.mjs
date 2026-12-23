import { burstPowers, suggestedCost } from "./blasphemy.mjs";
import { counter, wireCounters, who } from "./roll-dialog.mjs";
import { gainSin, sinOverflow } from "./sin.mjs";
import { chatContent, toChat } from "./text.mjs";

// Word for word the vanilla sheet's "Common Psyche Uses".
const COMMON_USES = [
  "Add +1 advantage die to roll", "Produce faint light or aura", "Produce minor force at distance",
  "Make electrical lights flicker", "Warm or cool body surface", "Blast"
];
const CUSTOM = "custom";
// Each burst can be paid with 1d3 sin instead. Nobody has that many, so the limit only catches typing errors.
const MAX_SIN_DICE = 10;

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
      <label><span>Pay with</span><select name="pay">
        <option value="burst" ${left() ? "" : "disabled"}>Bursts (${left()} left)</option>
        <option value="sin" ${left() ? "" : "selected"}>Sin (1d3 each)</option>
      </select></label>
      <label for="${id}-count"><span>Bursts</span>${counter("count", { id: `${id}-count`, max: left(), extra: "<button type=\"button\" data-all-bursts>All</button>" })}</label>
    </div>
    <p class="castle-pool" aria-live="polite"></p>`;

  const read = form => ({
    use: form.elements.use.value, sin: form.elements.pay.value === "sin", custom: form.elements.custom.value.trim(),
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
      const refresh = () => {
        const { use, sin, count } = read(form), { value, max } = actor.system.sinOverflow;
        form.querySelector(".castle-custom-use").hidden = use !== CUSTOM;
        form.querySelector("[data-all-bursts]").hidden = sin;
        form.querySelector(".castle-pool").textContent = !count ? costOf(use).listed ? "No burst spent" : "No cost listed, check the power's text"
          : sin ? `Gain ${count}d3 sin, now ${value}/${max}`
          : count > left() ? `Not enough bursts: ${left()} left` : `${left()} left, ${left() - count} after this`;
      };
      const setLimit = () => {
        const { count } = form.elements;
        count.max = read(form).sin ? MAX_SIN_DICE : left();
        count.value = Math.min(Number(count.value) || 0, Number(count.max));
      };
      const suggest = () => { form.elements.count.value = costOf(form.elements.use.value).bursts; };
      form.addEventListener("input", event => {
        if (event.target === form.elements.use) suggest();
        if (event.target === form.elements.pay) setLimit();
        refresh();
      });
      form.querySelector("[data-all-bursts]").addEventListener("click", () => {
        form.elements.count.value = left();
        form.elements.count.dispatchEvent(new Event("input", { bubbles: true }));
      });
      suggest();
      setLimit();
      refresh();
      wireCounters(form);
    }
  });
  if (!choice || typeof choice !== "object") return;

  // Read everything again: the character may have changed while the dialog was open.
  const bursts = left();
  if (!choice.sin && choice.count > bursts) {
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
  const some = `${choice.count} psyche burst${choice.count > 1 ? "s" : ""}`;
  let spent = "Used without spending a burst.", paid = null;
  if (choice.count && choice.sin) {
    const dice = Math.min(MAX_SIN_DICE, choice.count);
    paid = await gainSin(actor, dice, `Sin for ${dice} psyche burst${dice > 1 ? "s" : ""}`);
    if (!paid) return;
    spent = `Paid for ${some} with sin.`;
  } else if (choice.count) {
    await actor.update({ "system.psycheBurst.value": bursts - choice.count });
    spent = `Spent ${some}, ${bursts - choice.count} left.`;
  }
  const body = power ? chatContent(actor, power) : `<h3>${escape(common ?? choice.custom)}</h3>`;
  await toChat(actor, `${body}<p><em>${spent}</em></p>`);
  if (paid?.full) await sinOverflow(actor);
}
