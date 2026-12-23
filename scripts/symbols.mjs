/** Most kit has only CAIN's kit icon, or Foundry's bag. The same picture on every row says nothing, so our own symbol takes its place. */
export const ownPicture = item => ["systems/cain/assets/items/kp.png", "icons/svg/item-bag.svg"].includes(item.img) ? "" : item.img;

/** The symbol for each type, for rows and for items without a picture of their own. Powers show their burst cost instead. */
export const TYPE_MARK = {
  agenda: "agenda", agendaAbility: "agenda", blasphemy: "passive", sinMark: "sin", sinMarkAbility: "sin", affliction: "affliction",
  item: "kit"
};
