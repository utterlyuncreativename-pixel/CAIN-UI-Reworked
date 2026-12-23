const LIMIT = 20;

/** Most kit has only CAIN's kit icon, or Foundry's bag. The same picture on every row says nothing, so it is left out. */
export const ownPicture = item => ["systems/cain/assets/items/kp.png", "icons/svg/item-bag.svg"].includes(item.img) ? "" : item.img;

/** The symbol for each type, for rows and for items without a picture of their own. Powers show their burst cost instead. */
export const TYPE_MARK = {
  agenda: "agenda", agendaAbility: "agenda", blasphemy: "passive", sinMark: "sin", sinMarkAbility: "sin", affliction: "affliction"
};

function findWorldItems(type, query) {
  const q = query.toLowerCase();
  const startsWith = item => item.name.toLowerCase().startsWith(q) ? 0 : 1;
  return game.items
    .filter(item => item.type === type && item.name.toLowerCase().includes(q))
    .sort((a, b) => startsWith(a) - startsWith(b) || a.name.localeCompare(b.name));
}

function resultRow(item, detail) {
  const row = document.createElement("button");
  row.type = "button";
  row.className = "castle-search-result";
  row.dataset.worldItem = item.id;
  if (ownPicture(item)) {
    const img = document.createElement("img");
    img.src = item.img;
    img.alt = "";
    row.append(img);
  }
  const name = document.createElement("span");
  name.textContent = item.name;
  const small = document.createElement("small");
  small.textContent = detail;
  row.append(name, small);
  return row;
}

function note(text) {
  const p = document.createElement("p");
  p.className = "castle-empty";
  p.textContent = text;
  return p;
}

/**
 * Wire every [data-item-search="<type>"] box inside a sheet to the world items of that type.
 * @param {HTMLElement} root
 * @param {object} options
 * @param {(item: Item) => Promise<void>} options.onPick   Called with the chosen world item.
 * @param {(item: Item) => string} options.detail          Short text shown beside a result.
 */
export function activateItemSearch(root, { onPick, detail }) {
  for (const box of root.querySelectorAll("[data-item-search]")) {
    const input = box.querySelector("input");
    const results = box.querySelector(".castle-search-results");
    input.addEventListener("input", () => {
      const query = input.value.trim();
      if (query.length < 2) return results.replaceChildren();
      const found = findWorldItems(box.dataset.itemSearch, query);
      results.replaceChildren(...found.slice(0, LIMIT).map(item => resultRow(item, detail(item))));
      if (!found.length) results.append(note("No matching world items."));
      if (found.length > LIMIT) results.append(note(`${found.length - LIMIT} more. Keep typing to narrow it down.`));
    });
    // The box is not character data, so keep it from submitting the sheet.
    input.addEventListener("change", event => event.stopPropagation());
    input.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        event.preventDefault();
        results.querySelector("[data-world-item]")?.click();
      } else if (event.key === "Escape" && input.value) {
        event.stopPropagation();
        input.value = "";
        results.replaceChildren();
      }
    });
    results.addEventListener("click", event => {
      const item = game.items.get(event.target.closest("[data-world-item]")?.dataset.worldItem);
      if (item) onPick(item);
    });
  }
}
