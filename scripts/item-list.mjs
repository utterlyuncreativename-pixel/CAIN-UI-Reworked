import { resolve } from "./links.mjs";
import { showDetails } from "./item-window.mjs";
import { describe } from "./text.mjs";

/*
 * Lists of items: hover a row for a card, click it for a window, and use its menu for everything else.
 * Card, menu and picker are placed on the page itself, so the sheet's edges do not cut them off.
 */

const HOVER_DELAY = 250, EDGE = 8, LIMIT = 20;
const escape = text => Handlebars.escapeExpression(text ?? "");
const topLayer = () => foundry.applications?.api?.ApplicationV2?._maxZ ?? globalThis._maxZ ?? 9999;

function popup(kind, html) {
  const element = document.createElement("div");
  element.className = `cain-castle castle-popup castle-popup-${kind}`;
  element.innerHTML = `<div class="castle-form">${html}</div>`;
  element.style.zIndex = topLayer() + 1;
  // The tooltip of the button that opened it would cover it.
  game.tooltip?.deactivate();
  document.body.append(element);
  return element;
}

/** Below the given box, or above it when there is no room, and always inside the window. */
function place(element, box, { alignRight = false } = {}) {
  const { offsetWidth: width, offsetHeight: height } = element;
  const left = alignRight ? box.right - width : box.left;
  const top = box.bottom + height + EDGE > innerHeight && box.top - height >= EDGE ? box.top - height : box.bottom;
  element.style.left = `${Math.max(EDGE, Math.min(left, innerWidth - width - EDGE))}px`;
  element.style.top = `${Math.max(EDGE, Math.min(top, innerHeight - height - EDGE))}px`;
}

export const factChips = facts => facts?.length ? `<div class="castle-facts">${facts.map(({ label, star }) =>
  `<span class="${star ? `is-${star}` : ""}">${star ? "<i class=\"castle-star\"></i>" : ""}${escape(label)}</span>`).join("")}</div>` : "";

/** One sheet's card, menu and picker. */
export class ItemLists {
  #sheet; #card; #hover; #timer; #menu; #picker; #opener;
  // The press that closed a menu, and whether the click that follows belongs to it.
  #dismissal; #dismissing = false;

  constructor(sheet) { this.#sheet = sheet; }

  /** Wire a freshly rendered sheet. Popups that belong to the old one are closed; the picker stays open and catches up. */
  activate(root, pickers) {
    this.#hideCard();
    this.closeMenu();
    this.#hoverable(root, row => row.querySelector(".castle-card")?.innerHTML);
    root.addEventListener("pointerdown", event => { this.#dismissing = event === this.#dismissal; });
    root.addEventListener("click", event => {
      // Clicking beside an open menu only closes it.
      if (this.#dismissing) return;
      const row = event.target.closest("[data-read]");
      if (row && !event.target.closest("button, input, select, .castle-menu, .castle-pips")) this.#press(row);
    });
    root.addEventListener("keydown", event => {
      if (event.key !== "Enter" || !event.target.matches("[role=button]")) return;
      const row = event.target.closest("[data-read]");
      if (!row) return;
      event.preventDefault();
      this.#press(row);
    });
    root.addEventListener("dragstart", () => this.#hideCard());
    root.addEventListener("scroll", () => { this.#hideCard(); this.closeMenu(); }, true);
    for (const button of root.querySelectorAll("[data-menu]")) button.addEventListener("click", () => {
      this.#openMenu(button.closest("[data-menu-host]"), button.getBoundingClientRect(), true);
    });
    for (const host of root.querySelectorAll("[data-menu-host]")) host.addEventListener("contextmenu", event => {
      if (!host.querySelector("[data-menu]")) return;
      event.preventDefault();
      this.#openMenu(host, new DOMRect(event.clientX, event.clientY, 0, 0));
    });
    for (const button of root.querySelectorAll("[data-picker]")) button.addEventListener("click", () => {
      if (this.#picker) this.closePicker();
      else this.openPicker(button, pickers[button.dataset.picker]);
    });
    this.#picker?.refresh();
  }

  close() {
    this.#hideCard();
    this.closeMenu();
    this.closePicker();
  }

  /** A row opens its item, unless its menu has a button of its own for that. */
  #press(row) {
    const own = row.querySelector(".castle-menu [data-default]");
    if (own) own.click();
    else this.#open(row.dataset.read);
  }

  #open(id) {
    this.#hideCard();
    const { actor } = this.#sheet, item = resolve(actor, id);
    if (item) showDetails(actor, item);
  }

  /** @param {(row: HTMLElement) => string|undefined|Promise<string>} read  The card's content for a [data-read] row or a [data-info] icon. */
  #hoverable(root, read) {
    root.addEventListener("mouseover", event => {
      const row = event.target.closest("button") ? null : event.target.closest("[data-read], [data-info]");
      if (row === this.#hover) return;
      this.#hideCard();
      this.#hover = row;
      if (!row || this.#menu) return;
      this.#timer = setTimeout(async () => {
        const html = await read(row);
        if (!html || this.#hover !== row || !row.isConnected) return;
        this.#card = popup("card", html);
        const box = row.getBoundingClientRect();
        place(this.#card, new DOMRect(box.x + ("info" in row.dataset ? 0 : 40), box.y, 0, box.height));
      }, HOVER_DELAY);
    });
    root.addEventListener("mouseleave", () => this.#hideCard());
  }

  #hideCard() {
    clearTimeout(this.#timer);
    this.#card?.remove();
    this.#card = this.#hover = null;
  }

  // The real buttons sit hidden in the row, with the sheet's own listeners. The menu shows copies that press them.
  #openMenu(host, box, alignRight = false) {
    const reopen = this.#menu?.host !== host;
    this.closeMenu();
    this.#hideCard();
    const buttons = [...host.querySelector(".castle-menu")?.children ?? []];
    if (!reopen || !buttons.length) return;
    const element = popup("menu", "");
    element.firstElementChild.append(...buttons.map(button => {
      const copy = document.createElement("button");
      copy.type = "button";
      copy.innerHTML = button.innerHTML;
      copy.addEventListener("click", () => { this.closeMenu(); button.click(); });
      return copy;
    }));
    place(element, box, { alignRight });
    const outside = event => {
      if (element.contains(event.target) || event.target.closest?.("[data-menu]")) return;
      this.#dismissal = event;
      this.closeMenu();
    };
    document.addEventListener("pointerdown", outside, true);
    // Mouse and arrow keys move the same highlight, so there is only ever one.
    element.addEventListener("mouseover", event => event.target.closest("button")?.focus());
    element.addEventListener("contextmenu", event => event.preventDefault());
    element.addEventListener("keydown", event => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (event.key === "Escape") this.closeMenu();
      else if (step) {
        const items = [...element.querySelectorAll("button")], at = items.indexOf(document.activeElement);
        items.at(at < 0 && step < 0 ? -1 : (at + step) % items.length).focus();
        event.preventDefault();
      }
      event.stopPropagation();
    });
    const opener = host.querySelector("[data-menu]");
    opener.setAttribute("aria-expanded", "true");
    this.#menu = { host, remove: () => {
      document.removeEventListener("pointerdown", outside, true);
      opener.removeAttribute("aria-expanded");
      element.remove();
    } };
    // Ready for the arrow keys, with nothing highlighted yet.
    element.tabIndex = -1;
    element.focus();
  }

  closeMenu() {
    this.#menu?.remove();
    this.#menu = null;
  }

  /**
   * @param {object} source
   * @param {string} source.placeholder
   * @param {Record<string, string>} source.types                   Item types to search, with their headings.
   * @param {() => {title: string, items: Item[]}[]} source.groups  What to offer before anything is typed.
   * @param {(item: Item) => {star?: string, sub: string, facts: object[]}} source.row
   * @param {(item: Item) => boolean} source.held                   Whether the character has it.
   * @param {(item: Item) => Promise<void>} source.add
   * @param {(item: Item) => boolean} [source.leadsOn]              Whether to show what the item offers once it is added.
   * @param {{label: string, create: () => Promise<void>}[]} source.write
   */
  openPicker(opener, source) {
    if (!source) return;
    const element = popup("picker", `<input type="search" placeholder="${escape(source.placeholder)}" aria-label="${escape(source.placeholder)}">
      <div class="castle-picker-list"></div>
      <div class="castle-picker-foot"><span>Write your own:</span>${source.write.map(({ label }, i) =>
        `<button type="button" class="castle-secondary" data-write="${i}">${escape(label)}</button>`).join("")}</div>`);
    const input = element.querySelector("input"), list = element.querySelector(".castle-picker-list");

    const row = item => {
      const { star, sub } = source.row(item), held = source.held(item);
      return `<div class="castle-row" data-read="${item.id}">
        ${star ? `<span class="castle-mark is-${star}"><i class="castle-star"></i></span>` : `<img src="${escape(item.img)}" alt="">`}
        <div class="castle-row-name"><a role="button" tabindex="0">${escape(item.name)}</a>${sub ? `<small>${escape(sub)}</small>` : ""}</div>
        <button type="button" class="castle-secondary" data-pick="${item.id}" aria-label="Add ${escape(item.name)}" ${held ? "disabled" : ""}>${held ? "Added" : "Add"}</button></div>`;
    };
    const search = query => Object.entries(source.types).map(([type, title]) => {
      const starts = item => item.name.toLowerCase().startsWith(query) ? 0 : 1;
      const found = game.items.filter(item => item.type === type && item.name.toLowerCase().includes(query))
        .sort((a, b) => starts(a) - starts(b) || a.name.localeCompare(b.name));
      return { title, items: found.slice(0, LIMIT), more: found.length - LIMIT };
    });
    const refresh = () => {
      const top = list.scrollTop, query = input.value.trim().toLowerCase();
      const groups = (query.length > 1 ? search(query) : source.groups()).filter(group => group.items.length);
      list.innerHTML = groups.map(({ title, from, items, more }) => `<h3 ${from ? `data-from="${from}"` : ""}>${escape(title)}</h3>${items.map(row).join("")}
        ${more > 0 ? `<p class="castle-empty">${more} more. Keep typing to narrow it down.</p>` : ""}`).join("")
        || "<p class=\"castle-empty\">Nothing found in this world.</p>";
      list.scrollTop = top;
    };
    const leadOn = item => {
      if (!source.leadsOn?.(item) || !source.held(item)) return;
      input.value = "";
      refresh();
      const heading = list.querySelector(`[data-from="${item.id}"]`);
      if (heading) list.scrollTop += heading.getBoundingClientRect().top - list.getBoundingClientRect().top;
    };
    let picked;
    const run = async fn => {
      try { await fn(); } catch (error) {
        console.error("cain-castle |", error);
        ui.notifications.error(`CASTLE: ${error.message}`);
      }
    };

    input.addEventListener("input", () => { list.scrollTop = 0; refresh(); });
    element.addEventListener("click", event => {
      const button = event.target.closest("button"), item = game.items.get(button?.dataset.pick);
      if (item) {
        // The list moves after an add, so the second half of a double click can land on another item.
        if (event.detail > 1 && item.id !== picked) return;
        picked = item.id;
        button.disabled = true;
        run(() => source.add(item)).then(() => { refresh(); leadOn(item); });
      } else if (button?.dataset.write) {
        this.closePicker();
        run(source.write[button.dataset.write].create);
      } else if (!button) {
        const id = event.target.closest("[data-read]")?.dataset.read;
        if (id) this.#open(id);
      }
    });
    element.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        this.closePicker();
        this.#opener?.focus();
      } else if (event.key === "Enter" && event.target.matches("[role=button]")) event.target.click();
      event.stopPropagation();
    });
    this.#hoverable(element, async target => {
      const item = game.items.get(target.dataset.read);
      return item && `<strong>${escape(item.name)}</strong>${factChips(source.row(item).facts)}<div>${await describe(this.#sheet.actor, item)}</div>`;
    });
    // Details open in a window of their own, which should not close the picker.
    const outside = event => { if (!event.target.closest?.(".castle-popup, [data-picker], .window-app, .application")) this.closePicker(); };
    document.addEventListener("pointerdown", outside, true);
    this.#opener = opener;
    this.#picker = { refresh, remove: () => { document.removeEventListener("pointerdown", outside, true); element.remove(); } };
    refresh();
    place(element, opener.getBoundingClientRect(), { alignRight: true });
    input.focus();
  }

  closePicker() {
    this.#hideCard();
    this.#picker?.remove();
    this.#picker = null;
  }
}
