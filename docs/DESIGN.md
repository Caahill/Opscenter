# Ops Hub design

From Vedika's redesign, 30 Dec 2026. It replaces the earlier ClickUp-style guide. The tokens live in
`packages/ui/src/tokens.css` and the parts in `packages/ui`; use those, never a colour or size typed into a page.

## The idea

Calm grey page, large soft cards close together, near-black for what matters, one bright green for "good" and
"go". Numbers that matter are large. Lists of things are drawn as thin upright lines, one line per thing.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `page` | `#e3e3e7` | Behind everything, with a green glow bottom left and white light top left |
| `card` | `#f7f7f9` | Cards |
| `canvas` | `#ffffff` | Inputs, round buttons, selected tiles, table header rows |
| `surface` | `#eaeaee` | Tiles inside a card, quiet pills |
| `track` | `#d9dbe1` | Empty part of a ring or bar |
| `primary`, `body` | `#14171f` | Text, main buttons, the selected pill |
| `muted` | `#444955` | Second line of text |
| `subtle` | `#666b77` | The grey half of a page title, never small text |
| `border-strong` | `#8a8f9b` | Outline of buttons, pills and inputs |
| `border` | `#dcdee4` | Lines between rows |
| `leaf` | `#74f08c` | Bright green: main action on a dark card, done, free. Text on it is `leaf-ink` |
| `leaf-soft` | `#a3f6b1` | A quiet good state |
| `success` | `#1e9e48` | Green lines and rings on a light card |
| `warning-soft`, `warning-ink` | `#f3e0ae`, `#4a3300` | Partly done, needs a look |
| `error-soft`, `error-ink` | `#ffd3d6`, `#7d0f1e` | Missing |
| `error-solid` | `#cf3140` | Count badges |

Surfaces with their own class: `bg-night` (dark card with a green corner, at most one or two on a page),
`bg-leafy` (bright green card, one per page, for the thing to do or the free room), `bg-nav-active`.

Colour never carries meaning alone. A chip has a sign as well (`Chip` adds it): warning triangle for late or busy,
clock for waiting, tick for good.

## Type

Manrope for text. **Space Grotesk for big letters**: page titles, card titles and figures of 18px and up (`font-display`, asked for by Vedika, 30 Dec 2026); the font is set once in `apps/web/app/layout.tsx`. Letter spacing is slightly tight (-0.015em), tighter as text grows.

| Use | Size and weight |
| --- | --- |
| Page title | 46px, medium, with the count in `subtle` after it ("Tasks 16 open"); 34px on a phone |
| Section on Home | 30px, medium |
| Card title | 18 to 20px, semibold |
| Body | 15 to 15.5px |
| Chips, table heads, small notes | 13.5 to 14.5px, never under 13px |

`PageHeader` draws the title, the `count`, one short line of help, and the page's buttons on the right.

## Layout

- Side menu: a frosted panel floating 14px from the edge. Rows 42px high, dark when open. Groups are "Work",
  "Clients", "You". Boards opens its own list. On a phone it is a menu button.
- Top bar: search on the left, alerts, your name and sign out on the right. No line under it.
- Cards sit 8px apart and have an 18px radius, 22px padding, no border and no shadow. Tiles inside: 10 to 14px radius.
- The page may be wider than the design; the content grows with it. At 375px nothing scrolls sideways except a
  table or timeline inside its own card.

## Parts

- **Buttons** are pills, 44px high (36px in rows). One black button per card. `outline` for the second choice,
  `leaf` only on a dark card, and round icon buttons with a label for screen readers.
- **Tabs** are white pills with a black one for where you are; **filters** are outlined pills (`apps/web/components/pills.ts`).
- **Inputs** are white, 44px, fully rounded, with a `border-strong` outline.
- **Tables** have a white header row and a line between rows. No zebra stripes.
- **BigNumber**, in the big-letter font, for the few figures a page is about.
- **Ticks**: one line per item, in groups. Not on the Content Tracker stage boxes (removed 30 Dec 2026). Done is green and tallest, in progress amber, not started grey and
  shortest. Always write the same numbers next to it.
- **MovementBars**: up above the middle, down below it, on one scale.
- **Ring** for the share of a day. **Avatar** for initials.
- **Empty states** say what will show here and what to do, in one or two lines.

## Words

Plain and short. "Fill now", "Remind", "Log my work". Say what happens after a click ("After you approve, it goes
to HR."). No em or en dashes. Dates as `Wed 30 Dec` in a tight place, `DD MMM YYYY` elsewhere. A masked value shows
its label, never a blank.

## Access

Text meets 4.5:1 on its background. Every control works by keyboard and shows a dark focus ring. Icon buttons,
charts have words for screen readers. Figures come from the API for that person; a card they may
not see is left out, never shown empty with a hint.
