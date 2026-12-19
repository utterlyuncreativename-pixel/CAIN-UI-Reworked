# CAIN: CASTLE Character Sheet — 0.1.7 (experimental)

An optional dark exorcist sheet for the CAIN Foundry system. Based on the public CAIN 1.3.26 source interface. Foundry 12–14 are intended targets, not verified runtime compatibility.

## Install
1. Back up your test world and stop Foundry.
2. Extract `cain-castle` into your Foundry user data `Data/modules/` directory. `Data/modules/cain-castle/module.json` must exist directly.
3. Restart Foundry, open a CAIN test world, and enable CAIN: CASTLE Character Sheet in Manage Modules.
4. Open a test character, select the sheet configuration control in the title bar, and choose CAIN: CASTLE (Experimental). Do not make it the world default until tested.
5. Click Edit to change identity fields, skills, maximum resource values, or manual records. On Equipment, search for a world item, drag one in, or use the plus button to create a real item. Agenda and Blasphemy work the same way for agendas, tasks, abilities, blasphemies and powers; editing a task, ability or power makes a copy for that character only, while agendas and blasphemies open as read-only details unless you wrote them. Elsewhere the plus button creates records; record descriptions are plain text. Click a pip to set the value; clicking the current pip again subtracts one. Click a skill name or Psyche to open the roll dialog, choose modifiers, then Roll or Cancel.

## Smoke test
- Open a new test character and confirm all five tabs render.
- Edit its name, XID, CAT, skill rating, burst maximum, and current value; close and reopen the sheet.
- Roll a normal skill, a zero-dice skill, and a hard roll; verify chat output, then verify Divine Agony consumption/gain.
- Create a blasphemy with a power and an agenda with an ability; add a talisman and change its segment count. Close and reopen the sheet and reload the world.
- Switch back to the original CAIN sheet. Verify the native character values remain and the original sheet still works.

## Data and limitations
Native identity, skill, CAT, resource and biography fields remain on the CAIN actor. The sheet calls the original CAIN sheet's `_performRoll` method, not a reimplementation. The system's schema imposes limits (e.g. burst maximum 5 on the inspected revision); Psyche is derived from CAT. XP is manually marked here; automatically granting advances is not implemented. Kit and item notes, hooks, afflictions, Sin marks, blasphemies/agendas, their children, and personal talismans are manual records in `flags.cain-castle`. They are independent of native compendium references and global talismans; no migration or synchronization is attempted. Existing native inventory is listed separately; other native compendium records can still be accessed by switching back to the original sheet. No original CAIN files are modified. An original transparent SVG blood-slash icon is included; no third-party fonts are included. The styling is an initial CSS implementation rather than an exact reproduction of the mockup.

Not run inside Foundry. If registration/rendering fails, send the Foundry version, CAIN version and browser console error (F12), plus the installed CAIN system ZIP if the public source differs. Disable the module or select the original sheet to revert. Records in module flags remain on the actor, although not visible in the original sheet.

## 0.1.4 changes
- Explicit dark native skill dropdown and option colors.
- Preserve both the form and inner tab body scroll positions on interaction-triggered renders.

## 0.1.5 changes

- Replaced the plain diagonal strike with an original, transparent blood-slash SVG on filled talisman, hook, Execution and Sin segments. Existing segment boxes, data, click handlers and roller remain unchanged.

## 0.1.6 changes

- Keep marked segments graphite; enlarge and darken the blood-slash graphic, allowing it to extend past the segment border. No data or roll changes.

## 0.1.7 changes

- Lengthen and narrow the blood slash, preserving dark segment fills and all tracker behavior.
