# Grim Oak

A browser remake, inspired by the J2ME light-and-shadow puzzle horror classics *Darkest Fear* and *Darkest Fear 2: Grim Oak*. It plays on desktop, phones and tablets.

**Play:** open `index.html`, or visit the Render deployment.

## The game
- **Part I, Grim Oak's Hospital:** Thomas Warden searches a blacked-out hospital for his wife Susan and daughter Helen.
- **Part II, five years later:** Helen has returned to the town of Grim Oak, where the monks of the Ashen Bell have snuffed every light.
- **Light is life.** Darkness drains your health and the Hollow hunt in it. You bend light with lanterns, flashlights, windows, fireplaces, lamps and mirrors.
- **Puzzles:** crates, pressure plates, light-sensitive Eyes, keys, levers, fuses and timed runs.
- **12 survivors to rescue,** with three endings, plus three hidden minigames (Worm, Darts, Bell-Tennis).
- **All original:** the art, music and sound are procedurally generated (see `gen/`).

## Controls
| | Desktop | Mobile (landscape) |
|---|---|---|
| Move | Arrows / WASD (tap = 1 tile, hold = walk) | Swipe (swipe and hold = keep walking) |
| Use / pick up / set down | Space / E | **Use** button |
| Turn a mirror or flashlight | R | **Turn** button |
| Pause | Esc | ❚❚ |

Progress autosaves to the device (localStorage).

## Repo layout
- `index.html`: the single-file build (everything inlined); this is what Render serves.
- `src/`: the modular source site (`js/core.js` engine, `js/render.js`, `js/audio.js`, `js/main.js`, `js/minigames.js`, `levels.js`, `art/`, `audio/`).
- `gen/`: Python generators for the levels (`levels.py`), sprite atlas (`art.py`), music and SFX (`audio.py`), and the single-file bundler (`bundle.py`).
- `test/`: the headless full-game walkthrough (`node test/walkthrough.js`) and browser checks.

## Rebuild
```bash
python3 gen/levels.py && python3 gen/art.py && python3 gen/audio.py   # regenerate data, art, audio into src/
node test/walkthrough.js                                              # prove every puzzle is solvable
python3 gen/bundle.py                                                 # rebuild index.html
```
(The generators currently write to `/home/claude/grimoak/web` and `build/`. Adjust the paths at the top of each script.)
