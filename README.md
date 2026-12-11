# Bondage Club – Auto suitcase hacker

A [Tampermonkey](https://www.tampermonkey.net/) userscript for **Bondage Club** that hacks the Kidnappers League suitcases of everyone in your chat room, then starts a new wave once all the payouts are in.

**Version 1.3.4**

---

## Features

- **Hacks every suitcase in the room**, locked (`BountySuitcase`) or unlocked (`BountySuitcaseEmpty`), one at a time, 3 seconds apart.
- **Works in waves**: it counts the `You find confidential club secrets worth $…` messages, and starts a new wave on the whole room once it has received as many payouts as players still being hacked.
- **Handles people coming and going**: players who leave are no longer waited for; newcomers are hacked at the next pass (every 5 minutes) and join the current wave.
- **Never gets stuck**: a hack takes about 5 minutes; if payouts are still missing 8 minutes after the last hack (hack interrupted, target not secured…), the next wave starts anyway.
- **Counts only your own payouts**: the payout line carries the sender's member number, so messages from another account are ignored.
- **Hides the chat spam**: the repeated `…'s data will be ready in 5 minutes. Make sure she is secure until then!` reminders are shown once per player, then hidden for 10 minutes. Only on your screen: nothing is blocked or deleted, other players see no difference.
- **Starts on its own** every time the club page loads, and waits until you are in a chat room.
- **Safe by design**: one pass at a time, never on yourself, skips the pass if a player's menu is open, stops after 3 errors in a row.

---

## Installation

1. Install the **Tampermonkey** extension in your browser.
2. Open **[https://raw.githubusercontent.com/Tomdom92330/BC/main/BC_Auto_Suitcases.user.js](https://raw.githubusercontent.com/Tomdom92330/BC/main/BC_Auto_Suitcases.user.js)**: Tampermonkey or Violentmonkey shows its install page. Click **Install**.
   *(Or: Tampermonkey → Create a new script → paste the whole file → Save.)*
3. Reload the club.

**Updates are automatic**: the script checks this address and installs any newer version (Tampermonkey: once a day by default; to check now, use *Check for userscript updates* in its menu). Scripts pasted by hand before 1.3.4 must be reinstalled once from the link above.

### Browser notes

| Browser | Status |
|---|---|
| **Chrome / Edge** (PC) | Works. With Tampermonkey 5.3+, enable **"Allow User Scripts"**: right-click the Tampermonkey icon → *Manage extension* → turn on *Allow User Scripts* (or turn on Developer mode). |
| **Firefox** (PC) | Works as is. |
| **Firefox for Android** | Works as is (Tampermonkey is available on Firefox for Android). |
| **iPad / iPhone** | Not tested. Firefox on iOS has no extensions; Safari needs a userscript app (e.g. *Userscripts* or *Tampermonkey for Safari*). |

---

## Usage

Nothing to do: join a chat room and the script starts. Open the console (**F12** → *Console*) to follow what it does; every line starts with `[Suitcases]`.

```
[Suitcases] 12:39:49 Suitcases to hack: Madison (94190), Mary (150948), Kara (265785)
[Suitcases] 12:39:49 Hack started on Madison's suitcase (wave 1).
[Suitcases] 12:39:52 Hack started on Mary's suitcase (wave 1).
[Suitcases] 12:39:55 Hack started on Kara's suitcase (wave 1).
[Suitcases] 12:44:58 Payout 3/3 received.
[Suitcases] 12:44:58 Wave 2: 3 payout(s) received. Hacking the room again.
```

### Console commands

| Command | What it does |
|---|---|
| `__suitcasesStatus()` | Shows whether it runs, the number of passes, the next pass time, the current wave and the payouts (`2/3`). |
| `__suitcasesReset()` | Starts a new wave now (hacks the whole room again). |
| `__suitcasesStop()` | Stops the script until the page is reloaded. |

---

## Settings

At the top of the script:

| Setting | Default | Meaning |
|---|---|---|
| `PAUSE_MS` | 5 min | Wait after each pass over the room. |
| `RETRY_MS` | 30 s | Check again when not in a chat room yet. |
| `GAP_MS` | 3 s | Delay between two suitcases. |
| `SUITCASE` | `/^BountySuitcase(Empty)?$/` | Suitcases to hack (locked and unlocked). |
| `WAVE_TIMEOUT_MS` | 8 min | New wave anyway if payouts are still missing this long after the last hack. |
| `MAX_ERRORS` | 3 | Stop after this many errors in a row. |
| `MAX_PASSES` | 0 | Stop after this many passes per page load (`0` = no limit, `24` ≈ 2 hours). |
| `RESET_ON_LOAD` | `true` | Each page load starts a new wave on the whole room. `false` resumes the wave saved before the reload. |

---

## How it works

1. **List** the people in the room (without yourself).
2. **Hack** each suitcase not hacked yet in this wave, 3 seconds apart, with the game's own `ChatRoomTryToTakeSuitcase()`.
3. **Count** your payout messages in the chat. When they match the players still being hacked → new wave. Still missing 8 minutes after the last hack → new wave anyway.
4. **Wait** 5 minutes after each pass, then look again for newcomers.

The game function normally runs from a player's menu and calls `DialogLeave()` to close it. As no menu is open, the script disables `DialogLeave()` during the call — this is what made earlier versions freeze the game.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| No `[Suitcases]` line in the console | Tampermonkey does not load the script: check it is enabled, and on Chrome/Edge that *Allow User Scripts* is on. Make sure the console shows *Info* messages. |
| `lastNote: waiting for a chat room` | Normal outside a chat room. |
| `lastNote: a menu was open, retrying soon` | A player's menu was open: it retries 30 s later. |
| Payouts stay at `0/N` | The payout messages are not detected (other game language?). A new wave still starts 8 minutes after the last hack. |
| Payouts stuck at `7/8` | One hack failed (target not secured…) and will never pay. Normal: the next wave starts 8 minutes after the last hack. |
| Reminders are not hidden | They are only recognized in English. |

---

## Notes

- Other players see the hacks coming from your character. Use it where it is welcome.
- The script relies on the game's internal names (`ChatRoomTryToTakeSuitcase`, `BountySuitcase`, the English payout message). A game update may break it.

## Changelog

- **1.3.4** – Automatic updates from this repository (`@updateURL` / `@downloadURL`).
- **1.3.3** – Missing payouts: new wave 8 minutes after the last hack (was 15 minutes after the wave start). Only payouts sent by your own account are counted.
- **1.3.2** – New wave on every page load (`RESET_ON_LOAD`).
- **1.3.1** – Fix: players were seen as gone while the room was loading, which stopped the waves.
- **1.3.0** – Waves: payouts counted in the chat, new wave once they are all in, 15-minute safety.
- **1.2.x** – Firefox support (code injected into the page when needed), no pass limit by default.
- **1.1.x** – Status command, game variables read by name (fix for "let" globals).
- **1.0.0** – First Tampermonkey version: one hack per player, 5-minute passes, chat spam filter.
