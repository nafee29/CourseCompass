---
name: CourseCompass
source: client/src/index.css
reference: a dashboard clip chosen by the team (light rounded cards, pill top menu, icon rail)
---

# Design

A calm planning desk: white cards on a grey canvas, one blue card per overview page that says
where things stand, and everything else quiet. Built from the shipped code; the tokens below are the
values in `client/src/index.css`.

## Colour

| Role | Light | Dark | Used for |
|---|---|---|---|
| page | `#eeeef2` | `#0e0e12` | canvas behind the cards |
| surface | `#ffffff` | `#18181d` | cards, inputs, dialogs |
| panel | `#f4f4f7` | `#222229` | quiet fills inside a card, tab tracks |
| line | `#e3e3ea` | `#2c2c34` | row hairlines |
| edge | `#8b8b99` | `#6a6a78` | input and outline-button borders (3:1) |
| ink / muted | `#16161d` / `#5e5e6e` | `#ededf2` / `#a3a3b2` | text |
| strong / on-strong | `#16161d` / `#fff` | `#ededf2` / `#16161d` | active page pill, active tab, toast |
| accent | `#2456d6` | `#3567ec` | primary buttons |
| accent-ink | `#2456d6` | `#8db0ff` | links, focus ring, blue text |
| accent-soft | `#e7eeff` | `#1a2950` | info alerts, selected suggestion |
| hero | `#1d47c4` + 14% white glow at top right | same | the one blue card per overview |
| bad / warn / good | `#b4223a` / `#8a5200` / `#1d7444` | `#ff8a9e` / `#f5c46b` / `#7fd99f` | status, each with a `-soft` fill |

Strategy: restrained. Neutrals plus one blue; status colours keep their meaning and always come
with words. Timetable courses use eight soft colours (`--slip-0` to `--slip-7`, each with a readable
`--slip-ink-N`), assigned by position in the plan.

Contrast checked: body and muted text ≥ 5.5:1 on page and surface in both themes; white on hero
≥ 5.5:1 at its lightest point; `on-accent-muted` (`#e8efff`) ≥ 4.8:1 on hero.

## Logo

A white graduation-cap outline on a rounded blue tile with a soft sheen (`client/src/components/Logo.jsx`;
the tab icon is `client/public/logo.svg`, with `favicon-32.png` and `apple-touch-icon.png` as fallbacks). The tile runs from `#3f7bff` to `#1b43bd` in light and from
`#5b8fff` to `#2a5ae0` in dark (`--logo-from`, `--logo-to`), so it stays bright on the dark canvas.
The browser-tab icon switches with the computer's own light or dark setting.

## Sign-in and registration

A light page with a top bar (logo, and a button to the other form), a large heading on one side
with its last words in blue, and the form in a blue card on the other. Registration swaps the sides
and lists three things a student gets, each in a smaller blue card. Fields on the blue card have an
icon inside, white text on `#15399f`, placeholders at 75% white (≥ 5.9:1) and errors in `#ffd6dd`.

## Type

Archivo Variable for everything (self-hosted through `@fontsource-variable/archivo`).
h1 2rem/700/-0.02em, h2 1.125rem/660, body 0.9375rem/1.5. Hero figures 2.75 to 3.25rem bold with
-0.03em tracking and tabular numerals. Tables use tabular numerals.

## Shape and depth

Cards 22px radius, controls 12px, timetable blocks 8px, buttons, tabs and chips fully round.
Cards carry almost no shadow in light (`0 1px 2px` at 4%) and none in dark; lift on hover is
`0 10px 28px -8px` at 18%. Dialogs use `--shadow-pop`.

## Layout

Top bar of three pills: mark and name, the page menu (centred), the signed-in user. A 48px settings
rail at the left on wide screens (theme switch at the top, help and sign out at the bottom); below
1024px the theme switch sits beside the name at the left of the top bar, help and sign out at the
right, and the page menu becomes a scrolling second row.
Content max 1320px, cards 20px apart. Overview pages: hero card plus cards in a main column and a
360px side column.

## Components

`.card`, `.hero` (with `.meter`), `.tabs` (pill tab group), `.ctl` (inputs and selects), `.data`
(tables), `.link`; `Button` variants primary, plain, danger, onAccent; `HoldButton`; `Dialog` and
`Confirm` (whose confirm is always a `HoldButton`); `Status` chips.

## Motion

All under half a second, exponential ease-out, and only where something real changes:

- Page menu: the dark pill slides to the new page (300ms) and carries its own white copy of the
  labels, so text turns white exactly where the pill covers it.
- Theme: the new theme opens as a circle from the toggle (View Transitions, 450ms).
- Dialogs: fade and grow from 96% (160ms).
- Buttons: press to 97% (120ms). Clickable cards (suggestions) lift 2px on hover (160ms).
- Timetable: a class fades into its slot (180ms) and fades out when removed.
- Hold to confirm: a fill sweeps across the button over 900ms while held and runs back if released.

`prefers-reduced-motion` turns all of it off, except the hold fill, which is progress feedback
rather than decoration.

## Loading

Responses are remembered for the session (`apiCache` in `client/src/lib/api.js`), so a page that was
visited before draws at once and refreshes quietly. Any change sent to the server, and signing in or
out, empties the memory. Loading placeholders only appear after 220ms, so fast page changes never
flash them. Timetable classes already in a plan are drawn in place; only ones added later fade in.
