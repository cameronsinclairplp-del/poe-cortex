# Recon map: reference pictures for Cortex (web, desktop first)

Scope: the look and layout only. No app is being cloned. Cortex's function comes from `BRIEF.md`.
For: Cameron's own SSF crafting planner.
Date: 2026-12-30

This recon bends the replica method on purpose. There is no single "original": the look comes from three pictures, and the function is new. So in `features.csv` the `original` column means "in the target spec", and things the pictures show that Cortex does not take are `skip` rows.

## Sources

| # | source | where | notes |
| --- | --- | --- | --- |
| R1 | Trading-bot HUD, picture from Cameron | `replica/screens/R1-trading-hud.jpg` (720x900) | Structure: instruments, a particle torus on a centre stage, feeds running into it, a tape and a chart below |
| R2 | Starship FUI, picture from Cameron | `replica/screens/R2-starship-fui.jpg` (564x317) | Particle globe with orbit lines and pinned callouts; thin line work; teal and amber |
| R3 | Pinterest pin "Amazing UI", a 38 second video | https://www.pinterest.com/pin/762726886932547717/ ; cover frame saved as `replica/screens/R3-pin-video-cover.jpg` (736x414) | Cameron: "the closest to what I want". Only the cover frame was seen: the video sits behind Pinterest's login. Motion below is inferred from stills, not watched |

The pictures are reference. They stay out of git and never ship.

## What each picture does

### R1, trading-bot HUD

- Top bar: mark, title, status chips, a clock. Under it, a one-line ticker.
- Row of four instrument panels: a hero number (profit) with small stats under it, a candle chart, a line chart, a monospace log.
- Centre stage, about 45% of the height: a torus of several thousand points. Points are blue-white in the body and amber or green at the rim. On the left, six labelled feeds, each a small readout joined to the torus by a curved line with nodes on it. On the right, a narrow rail of stacked result rows.
- Bottom deck: a wide table ("tape") of recent events on the left, a chart with a cone on the right, then a row of five stat tiles.
- Type: a pixel face for hero numbers, monospace elsewhere, all capitals with letter spacing.
- Density is very high. It reads as busy.

### R2, starship FUI

- A particle globe fills the centre left. A warm core (orange and amber) sits inside a cool shell (teal and white points). Fine orbit rings cross it.
- Callouts pinned to points on the globe: a short code, a chip, a leader line. One callout carries a large number.
- Side columns of small panels drawn with single hairlines. Lots of empty dark space between them.
- Two accent families only: teal for structure, amber for what is active.

### R3, pin cover frame

- Almost all of the frame is dark. 90% of pixels are below luminance 27 of 255.
- Big, thin, quiet numerals ("19,529", "3,646") with a small muted label above each, in title case.
- The centre is light used as data: vertical columns of small bars that glow blue-white or orange where activity is high.
- A list with coloured dots on the left, a monospace stream on the right, a dot grid and a node timeline at the bottom.
- No boxes. Regions are set apart by space, not frames.

## Measured from the pictures

Sampled on a canvas, every pixel counted.

| | R1 | R2 | R3 |
| --- | --- | --- | --- |
| Ground colour | `#0c1020` to `#101020` | `#0c1418` to `#10181c` | `#04080c` to `#080c18` |
| Median luminance (0 to 255) | 21 | 27 | 14 |
| Brightest 1% starts at | 187 | 158 | 166 |
| Strongest accents | red `#d04251`, blue `#466db1`, amber `#d1aa69`, green `#53ab78` | amber `#bd9754`, orange `#b1754e`, teal `#2f8ba2` | orange `#db9157`, blue `#2263d0`, mint `#28d5a2`, coral `#d76c61` |
| Share of pixels that are a saturated accent | 0.3% | 0.7% | 0.2% |
| Grey steps in use | 7, cool | 6, warm at the top | 6, faintly lilac |

What this says: a near-black blue ground, five to seven greys, and colour on well under 1% of the screen. The rarity of colour is the look.

## What Cortex takes, and from where

| Take | From | Why |
| --- | --- | --- |
| Restraint: dark space, big thin numerals, small title-case labels, no boxes | R3 | Cameron's closest match, and the opposite of a generic dashboard |
| Three regions: instruments left, stage centre, plan right, with a deck below | R1 | It puts the swarm in the middle and the answer beside it |
| Feeds joined to the swarm by lines | R1 | This is how the crew shows it is working |
| Globe with a warm core, a cool shell, and pinned callouts | R2 | The core is "finished"; callouts mark "your item" |
| Light as data: glow only where something is happening | R3 | Keeps the glow honest |
| Tape of events and a cone chart | R1 | Simulated crafts and the odds curve |

## What Cortex leaves

- R1's density, pixel face and all-capitals labels. They read as noise at a glance.
- Any label, number, logo, name or font from the pictures. Every word and asset in Cortex is new.
- The trading, starship and developer content itself.

## Motion, inferred

Not watched, so treat as a starting point for the look check:

- The swarm drifts slowly when idle and never stops completely.
- Activity shows as light moving through the swarm, not as panels flashing.
- Numbers count to their value; they do not bounce.

## Components

| component | variants | states | seen in |
| --- | --- | --- | --- |
| Top bar | one | solving, solved, error | R1 |
| Panel | plain, with header readout | empty, loading, filled, error | R1, R2, R3 |
| Stat readout | display, large | value, no value yet, counting | R1, R3 |
| Feed line | one per crew role | idle, working, done, flagged | R1 |
| Swarm stage | globe | empty, enumerating, solving, simulating, settled, still (reduced motion), fallback (no WebGL) | R1, R2 |
| Callout | plain, with number | pinned, hovered | R2 |
| Result rail row | step, branch | next, later, done | R1 |
| Tape | one | empty, streaming, paused | R1, R3 |
| Chart | curve with cone, bars | empty, drawn, hover | R1 |
| Dot list row | one | default, selected | R3 |

The full list with tokens and accessibility is in `replica/design/components.md`.

## Inferred data model

None. The pictures carry no model Cortex uses. Cortex's own model is in `BRIEF.md`.

## Feature matrix

See `features.csv`. Must: 57, should: 14, could: 6, skip: 6. `parity.md` is the starting score: 0 of 57 must-haves.

## Out of scope

- The pictures' own content, logos, labels and fonts.
- Reading Cameron's stash from his game account. It needs approval from the game's maker; counts are typed in.
- Prices for finished items, selling and trade.

## Size

One screen with three regions and a deck, one dialog, about 24 components. Hard parts: the swarm at 150,000 points, the solver that does not exist yet, the stash planner, hand-checked sourcing notes. Size: L.
