# Changelog

## 1.0.1

- **Choosing an agenda:** after you add an agenda or a blasphemy, the window goes straight to what it offers. A new character is asked to choose 1 agenda ability, and the Abilities tab says so while there is none.
- **Double clicks:** double-clicking "Add" no longer adds a second item that moved under the cursor.
- **Item windows:** show the same symbol as the list they were opened from.
- **Tooltips:** all of them on the sheet and in item windows now look like the hover cards.
- **Hooks and talismans:** their size is now called "Maximum", as on the trackers, instead of "Slashes".
- **Portrait:** large pictures are scaled down smoothly. Clicking the portrait shows the whole picture, and changing it is only possible in edit mode.

## 1.0.0

- **No longer experimental:** the sheet is now listed as "CAIN: CASTLE". Characters already using it keep it.
- **Injuries:** filling the stress track offers an injury. It clears stress, carries the excess over, lowers maximum stress and gives Divine Agony. Healing offers the maximum stress back.
- **Divine Agony:** a new affliction or a full hook offers it too.
- **Sin overflow:** a full sin track opens a window where you resist or give up, and the result is settled in one go.
- **Psyche bursts:** can be paid with 1d3 sin each instead.
- **Skill ranks from sin marks:** gaining an ability that raises a skill offers the rank. The rank is locked in edit mode while you have the ability, and removing the ability offers to lower the skill again.
- **Evolving a sin mark:** when the roll is an ability you already have, you choose a new one.
- **Missions:** one button starts a mission and then ends it. Starting resets stress, injuries, hooks, bursts and kit points. Ending pays scrip for the outcome, halves sin, heals injuries, clears afflictions and hooks, raises an active bond and counts the mission. Every part can be left out. Edit mode can cancel a mission.
- **CAT:** goes up by itself when enough missions are survived.
- **Advances:** "Spend" buys a skill increase, an agenda ability, a power or blasphemy, an evolution or 3 scrip, within the limits of the rules.
- **Service record:** the Dossier shows missions survived and skill increases. Missions and CAT follow each other when you change one in edit mode.
- **World settings:** the GM can switch off halving sin, healing injuries, clearing afflictions, resetting hooks and paying scrip at the end of a mission.
- **Removing things:** every question looks like the rest of the sheet, and names anything you wrote yourself that would be lost.

## 0.4.1

- **Sin marks appearance:** now a section at the top of the Sin tab, with a rich text editor in edit mode. Long descriptions scroll, and the (i) explains what sin marks are.
- **Index tabs:** a torn tab above each group on the Abilities tab says whether it is an agenda, a blasphemy or a bond.

## 0.4.0

- **Item lists:** agendas, blasphemies, bonds, sin marks, afflictions, hooks and equipment are now compact lists instead of cards that fold. Hover over a row to read the full text, or click it to open it.
- **Abilities tab:** Agenda and Blasphemy are merged into one tab, as on the original sheet. Tab order is Overview, Abilities, Sin, Talismans, Equipment, Dossier.
- **Row menu:** send to chat, edit and remove are in a menu at the end of each row. Right-clicking the row opens it too.
- **Adding:** one plus button per list opens a window with what your agenda, blasphemies and sin marks still have to offer, a search, and buttons to write your own. It replaces the search boxes.
- **Symbols:** each type has its own symbol, such as stars for blasphemy powers and a heart for sin. The square in front of a power shows its burst cost, and clicking it uses the power.
- **Range and duration:** powers show both in columns, taken from their CAIN keywords.
- **Bonds:** abilities you have not unlocked yet are now only in the bond's own window.
- **Hooks:** written and edited in a small window instead of edit mode, and they can be sent to chat.
- **Equipment:** clicking an item opens it for reading. Editing is in the row menu.
- **Psyche bursts:** plus and minus buttons for the number of bursts. "Minor uses" is now "Common uses", with the same list as the original sheet.
- **Skill rolls:** Divine Agony shows how much is left, like psyche bursts.
- Fixed: closing the window for choosing a sin mark after rolling a 6 no longer loses the 6. The next click asks again.

## 0.3.2

- Fixed: GitHub release flow is added. No sheet changes.

## 0.3.1

- **Stress and the Execution talisman are linked:** they are the same track, so marking one marks the other, and they share their maximum. If they differed before, stress wins. Characters on the original sheet are not affected.
- Every character on this sheet always has the Execution talisman. It cannot be renamed or deleted, and a missing one is added when the sheet is opened by someone who can edit the character.
- The empty Blasphemies card is hidden for people who can only view a character.

## 0.3.0

- **New look:** the whole sheet is restyled as a hand-made case file, with scratched lettering, ink borders and hand-drawn icons on the same dark colors. The dialogs, item windows and text editor match it.
- **Trackers:** each one has its own mark, such as stitched wounds, slashed talisman paper, CAIN's sin eyes and hooks, and its own small animation when it changes. "Execution" in the left column is now called "Stress".
- **Layout:** talismans have their own tab, bonds moved from Dossier to Blasphemy, and Overview shows skills beside hooks with afflictions below. Tab order is Overview, Blasphemy, Agenda, Sin, Talismans, Equipment, Dossier.
- **Talismans:** larger, and the talisman itself is the tracker. Click to add a slash, right-click to remove one.
- **Skills:** the fourth rank, gained from sin marks, is always shown.
- **Skill rolls:** the dialog draws the dice you are about to roll.
- **Powers:** burst cost and keywords are shown as labels when a power is opened.
- **Equipment:** kit points use CAIN's own tokens, and the generic kit icon is no longer repeated on every item.
- **Reduced motion:** animations are turned off when your system asks for reduced motion.

## 0.2.0

- **Layout:** trackers and Rest sit in a left column on every tab. Tab order is Overview, Blasphemy, Agenda, Sin, Equipment, Dossier.
- **Real CAIN items:** gear, agendas, tasks, abilities, blasphemies, powers, afflictions, sin marks and bonds replace manual records. Search, drag in, open, send to chat or remove them; all except bonds can also be written from scratch. Older records stay visible as legacy notes.
- **Editing:** item windows with a rich text editor. Editing a shared item makes a copy for that character only.
- **Rolls:** clicking a skill opens a dialog with teamwork, setup, hard, Divine Agony, psyche burst and extra dice.
- **Psyche bursts:** use powers or minor effects from one window. The power's cost label sets the starting number, which you can change or set to all.
- **Sin:** roll sin, resist, and gain, evolve or clear sin marks.
- **Bonds:** levels, strictures, abilities and high blasphemy powers.
- **Advancement:** XP turns into advances, with an End Session window. The CAT list shows the missions needed.
- **Rest:** roll rest dice, then assign them to bursts, stress or hooks.
- **Talismans:** now use CAIN's own talismans, with artwork.
- **Dossier:** rich text biography, and appearance is now saved. Line breaks in older plain-text biographies are kept.
- **GM:** show or hide a character in the Divine Agony tracker from the sheet header.

## 0.1.7

- Lengthen and narrow the blood slash, preserving dark segment fills and all tracker behavior.

## 0.1.6

- Keep marked segments graphite; enlarge and darken the blood-slash graphic, allowing it to extend past the segment border. No data or roll changes.

## 0.1.5

- Replaced the plain diagonal strike with an original, transparent blood-slash SVG on filled talisman, hook, Execution and Sin segments. Existing segment boxes, data, click handlers and roller remain unchanged.

## 0.1.4

- Explicit dark native skill dropdown and option colors.
- Preserve both the form and inner tab body scroll positions on interaction-triggered renders.
