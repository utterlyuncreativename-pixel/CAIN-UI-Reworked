import { confirm } from "./links.mjs";
import { who } from "./roll-dialog.mjs";
import { toChat } from "./text.mjs";

/*
 * Hooks: trouble for one exorcist, slashed until it takes effect. CAIN has no field or item type for them,
 * so they are a list in a flag of ours.
 */

const MODULE = "cain-castle", FLAG = "hooks";
// The usual size is not in the system, so the default is ours.
const DEFAULT_SLASHES = 3, MAX_SLASHES = 60;
const UNTITLED = "Untitled";

const escape = text => Handlebars.escapeExpression(text ?? "");

const read = actor => {
  const list = actor.getFlag(MODULE, FLAG);
  return Array.isArray(list) ? foundry.utils.deepClone(list) : [];
};
const find = (actor, id) => read(actor).find(hook => hook.id === id);

/** Write a new hook, or change one. */
export async function editHook(actor, id) {
  const { DialogV2 } = foundry.applications.api;
  const hook = id ? find(actor, id) : { name: "", description: "", max: DEFAULT_SLASHES };
  if (!hook) return;
  const dialogId = `castle-hook-${actor.id}`;
  await foundry.applications.instances.get(dialogId)?.close();
  const result = await DialogV2.wait({
    id: dialogId,
    classes: ["castle-roll-dialog"],
    window: { title: id ? "Edit hook" : "New hook" },
    position: { width: 420 },
    content: `${who(actor)}<div class="castle-fields">
      <label><span>Name</span><input type="text" name="name" value="${escape(hook.name)}" autofocus></label>
      <label><span>Text</span><textarea name="description" rows="5" placeholder="What happens when it fills">${escape(hook.description)}</textarea></label>
      <label><span>Slashes</span><input type="number" name="max" value="${hook.max}" min="1" max="${MAX_SLASHES}" step="1"></label>
    </div>`,
    rejectClose: false,
    buttons: [
      { action: "save", label: "Save", class: "castle-paper", default: true, callback: (event, button) => {
        const { name, description, max } = button.form.elements;
        return { name: name.value.trim(), description: description.value.trim(), max: Math.trunc(Number(max.value)) || hook.max };
      } },
      { action: "cancel", label: "Cancel", callback: () => null }
    ]
  });
  if (!result || typeof result !== "object") return;
  result.max = Math.min(MAX_SLASHES, Math.max(1, result.max));

  // Read it again: it may have been slashed or removed while the dialog was open.
  const list = read(actor);
  if (id) {
    const current = list.find(other => other.id === id);
    if (!current) {
      ui.notifications.warn("That hook is no longer on this character. Nothing was saved.");
      return;
    }
    Object.assign(current, result, { value: Math.min(current.value, result.max) });
  } else list.push({ id: foundry.utils.randomID(), value: 0, ...result });
  await actor.setFlag(MODULE, FLAG, list);
}

export const readHooks = read;

/** The update that takes these hooks off. */
export const removeHooks = (actor, gone) => ({ [`flags.${MODULE}.${FLAG}`]: read(actor).filter(hook => !gone.includes(hook.id)) });

export async function removeHook(actor, id) {
  const hook = find(actor, id);
  if (!hook || !(await confirm(actor, "Remove hook", `Remove "${hook.name || UNTITLED}"? This cannot be undone.`))) return;
  await actor.setFlag(MODULE, FLAG, read(actor).filter(other => other.id !== id));
}

export async function hookToChat(actor, id) {
  const hook = find(actor, id);
  if (!hook) return;
  const text = hook.description ? `<p>${escape(hook.description).replace(/\r?\n/g, "<br>")}</p>` : "";
  await toChat(actor, `<h3>${escape(hook.name || UNTITLED)}</h3>${text}<p><em>Hook: ${hook.value}/${hook.max}</em></p>`);
}
