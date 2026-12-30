# Cortex components

Specs for every repeated part of the screen. Tokens are the names in `tokens.css`. Build each one alone on a `/design` page before any screen uses it.

Rules that hold for all of them:

- Labels are sentence case, `type-xs`, `text-muted`. Capitals only for unit tags of two or three letters.
- Any number that changes is set in the mono face with tabular figures, so it does not jiggle.
- Corners are square or `radius-sm`. Panels have no shadow and no fill gradient.
- Colour means something: `accent` is structure and "the route", `ember` is work in progress, `success` finished, `danger` ran out or failed, `warning` unconfirmed. If a colour is not saying one of those, use a grey.
- Focus is a 2px `focus` ring with a 2px gap, on every control.
- Each component has an empty, a loading and an error state where it can have one.

## Frame

```
TopBar
  parts     mark, league and patch, data date, price date, solve status, clock
  height    topbar (40px), hairline under it
  states    idle, solving (status reads "solving, 2.1 s"), solved ("solved in 3.1 s"), error
  tokens    bg bg, text text-muted, values type-num-sm
  a11y      <header>; status is a polite live region
  used on   main screen

Panel
  variants  plain, with header readout (a number at the right of the label)
  parts     label, optional readout, body
  states    empty (one line saying what goes here and how), loading, filled, error
  tokens    no fill; hairline border on shared edges only; padding space-5
  a11y      <section> with the label as its heading
  used on   every region

Footer
  parts     "not affiliated with Grinding Gear Games" line, licence, link to the data audit
  tokens    type-xs, text-faint
```

## Readouts

```
StatReadout
  variants  display (56px, the odds), xl (28px)
  parts     label above, numeral, optional unit, optional one-line note under
  states    value, no value yet (an en dash, text-faint), counting (counts to the value once, motion-slow)
  tokens    numeral type-display or type-xl, text; note type-sm, text-muted
  a11y      the value is text, never drawn only on a canvas; hover and focus show where it came from
  used on   next step, odds, top of the stage

SlotPips
  purpose   prefix and suffix slots as small squares: filled wanted, filled junk, open, locked
  tokens    wanted accent, junk text-faint, open border, locked warning outline
  a11y      has a text twin ("2 of 3 prefixes used, 1 wanted")
  used on   your item

ProgressTicks
  purpose   a row of ticks for sweeps or simulated crafts completed
  tokens    done text-muted, current ember
```

## Item and target

```
PasteZone
  states    empty ("Copy an item with Ctrl+Alt+C, then paste it here"), has item, error (names the line)
  behaviour paste anywhere on the page lands here; a button opens the Path of Building import
  a11y      a real <textarea> behind the styled zone; error is tied to it with aria-describedby

ModRow
  parts     side tag (P or S), mod text, tier tag, flags (crafted, fractured, locked)
  states    default, wanted (accent left rule), junk, cannot be rolled by any method here (warning note)
  tokens    text type-base; tier tag type-num-sm
  used on   your item, target picker

TargetPick
  parts     mod name, lowest tier, k of n when grouped, remove control
  states    default, met on the item (success tick), over the cap (danger, with the reason)
  a11y      a list item with a labelled remove button

ModPicker
  purpose   the base's mod list, prefixes and suffixes in two columns, tiers and weights, a search box
  states    loading the class file, filled, nothing matches the search
```

## Stash and needs

```
StashRow
  parts     ingredient name, number field (how many you will spend), need (typical), short
  states    enough (text), short (danger number), not entered yet, switched off
  a11y      a labelled number field; arrow keys step by 1, with Shift by 10

NeedsTable
  columns   ingredient, typical, 9 in 10 finish within, have, short, where to get it
  states    empty, filled; a row opens its SourceNote
  tokens    numbers type-num-base, right-aligned
  a11y      a real <table> with a caption

SourceNote
  parts     where it comes from in one or two lines, the source link, "checked" date or "not checked yet"
  tokens    unchecked notes carry a warning tag
```

## The answer

```
NextStepCard
  parts     the step in a few words, the odds as a display readout, one line of why, the runner-up and its gap
  states    waiting, known and still being reviewed (ember tag "checking"), reviewed, flagged (warning line)
  a11y      a polite live region announces the step when it first appears

RouteLadder
  purpose   the route as ordered steps; each step lists its outcomes and what to do for each
  states    next step (accent rule), later steps, a branch that ends ("start on a spare base")
  a11y      an ordered list; branches are nested lists

MethodTable
  columns   method, chance to finish, what it uses most, gap to the best
  states    the chosen row marked; "too close to call" tag when two rows are inside the noise

CheckFlag
  purpose   a reviewer finding in plain words: a failed check, or a rule not confirmed for 3.30
  tokens    warning for unconfirmed, danger for a failed check
  a11y      role="status"; never colour alone, always the words
```

## The stage

```
SwarmStage
  parts     WebGL canvas, callouts, a one-line legend, readouts (states, sweep, change), skip and replay
  states    empty (dim still globe, "paste an item to start"), enumerating, building tables, solving,
            simulating, settled, still (reduced motion: no playback), fallback (no WebGL: a still 2D picture)
  rules     one light per item state; light and movement only from solver events; idle is a slow drift
  a11y      the canvas is aria-hidden; a text summary beside it says what the swarm shows right now;
            skip and replay are real buttons

Callout
  variants  plain, with number
  parts     a dot on the swarm, a leader line, a short label
  states    pinned, hovered
  used for  "your item", "finished", and the state under the pointer

CrewFeed
  parts     role name, state dot, one line of what it is doing with real counts, a line running into the swarm
  states    idle (text-faint), working (ember dot, the line carries light), done (text-muted), flagged (warning)
  a11y      a list; each line is text; the list is a polite live region that reports state changes only

Tape
  purpose   one row per simulated craft: number, steps taken, how it ended
  states    empty, streaming, paused on hover
  tokens    type-num-sm; finished rows text-muted, ran-out rows danger
  a11y      a <table>; only a window of rows is in the page at once

OddsCurve
  purpose   chance of finishing against currency used, with a band from typical to unlucky and a line at your stash
  states    empty, drawn, hover (reads off the value)
  tokens    curve accent, band accent at low opacity, stash line text
  a11y      a text summary under it gives the three numbers that matter
```

## Controls

```
Button
  variants  primary (accent fill, on-accent text), quiet (hairline border), text
  sizes     sm 28px, md 32px
  states    default, hover, active, focus-visible, disabled, busy (keeps its label)
  a11y      a real <button>

NumberField
  states    default, focus, invalid (says why), disabled
  tokens    border border-input, value type-num-base

SegmentedControl
  purpose   two to four exclusive choices (which method to show, which currency the curve counts)
  a11y      a radio group; arrow keys move

Tooltip / Popover
  tokens    surface-raised, hairline border, shadow-pop
  a11y      opens on focus as well as hover; Escape closes

Dialog
  used for  Path of Building import, profile export and import
  a11y      focus trapped, Escape closes, focus returns to the opener

Toast
  used for  paste errors and "copied"
  a11y      role="status", gone after 6 seconds, never the only place an error appears
```
