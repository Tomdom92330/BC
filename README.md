# Bondage Club – Userscripts

Two [Tampermonkey](https://www.tampermonkey.net/) / Violentmonkey userscripts for **Bondage Club**.

| Script | What it does | Version | Install |
|---|---|---|---|
| **GGTS assistant (GG / GSG / GS)** | Answers the GGTS questions and carries out its orders (poses, activities, Futuristic equipment). | 5.1.2 | [BC_GGTS_Assistant.user.js](https://raw.githubusercontent.com/Tomdom92330/BC/main/BC_GGTS_Assistant.user.js) |
| **Auto suitcase hacker** | Hacks the Kidnappers League suitcases in your chat room, wave after wave. | 1.3.6 | [BC_Auto_Suitcases.user.js](https://raw.githubusercontent.com/Tomdom92330/BC/main/BC_Auto_Suitcases.user.js) |

The two scripts are independent: install one or both.

---

## Installation

1. Install the **Tampermonkey** (or **Violentmonkey**) extension in your browser.
2. Click the **Install** link of the script in the table above: the extension shows its install page. Click **Install**.
   *(Or: Tampermonkey → Create a new script → paste the whole file → Save.)*
3. Reload the club.

**Updates are automatic**: each script checks its address and installs any newer version (Tampermonkey: once a day by default; to check now, use *Check for userscript updates* in its menu). A script pasted by hand before these versions must be reinstalled once from the link above — and the old copy disabled, so it does not run twice.

### Browser notes

| Browser | Status |
|---|---|
| **Chrome / Edge** (PC) | Works. With Tampermonkey 5.3+, enable **"Allow User Scripts"**: right-click the Tampermonkey icon → *Manage extension* → turn on *Allow User Scripts* (or turn on Developer mode). |
| **Firefox** (PC) | Works as is. |
| **Firefox for Android** | Works as is (Tampermonkey is available on Firefox for Android). |
| **iPad / iPhone** | Not tested. Firefox on iOS has no extensions; Safari needs a userscript app (e.g. *Userscripts* or *Tampermonkey for Safari*). |

---

# GGTS assistant (GG / GSG / GS)

Reads the GGTS orders addressed to **your** character in the chat, answers its questions and carries out the orders it knows. The panel is in French.

## First start: approve the game version

Nothing runs until you approve the game version you are playing:

1. In the panel, click **Verifier les API** (checks that the game functions are there).
2. Click **Approuver cette version** and confirm.

The approval is kept for this exact version (e.g. `R134`). When the club updates to a new version, everything is suspended until you approve it again — test the new version first.

## What it does

### Questions
- Recognizes only the orders addressed to your character: the GGTS prefix (`GG-`, `GSG-` or `GS-` + your member number) must match. A GGTS line quoted by another player is ignored.
- **Answers automatically** the known questions, with the exact wording of the game for your profile (*Good Girl*, *Good Slave Girl* or *Good Slave*).
- **Unknown question**: the panel proposes an answer field; once GGTS praises your answer, it is remembered for next time.
- **"No talking one minute"**: no message is sent for 60 seconds. **"Time over"**: the pending answer is cancelled.

### Poses
Kneel down · Stand up · Open / spread legs · Close legs · Raise and show hands · Put hands behind back — only if the game allows the pose.

### Activities
The game's own activities on yourself (not a role-play text), only when the game offers them:
Nod · Kiss · Bite · Lick · Place hand over your mouth · Masturbate · Tickle · Wiggle · Pet · Caress · Pinch · Spank.

### Equipment
- **Wear futuristic …**: finds the item in your inventory (exact name, Futuristic version, word match) and puts it on the first free slot (mouth 1/2/3, torso 1/2…).
- Special cases handled: high / futuristic heels → `FuturisticHeels` (replaces `FuturisticHeels2`) · bra → `FuturisticBra2`, chastity bra → `FuturisticBra` · mittens → `FuturisticMittens`, switched to the *Gloves* (hands free) mode · arms, legs and ankles cuffs (the 3 at once).
- **Restrain your legs**: Futuristic ankle cuffs (or leg cuffs) put on and chained.
- **Dress with clothes · Wear only underwear · Get naked**.
- **Never automatically**: replace another item already worn (click *Appliquer l’action (avec confirmation)* to confirm), touch a locked item, or remove a restraint to make room (the panel names the item covering the slot).

### "Retirer Futuristic" button
Removes your unlocked Futuristic items, layer by layer from the outside in (helmet → mask → gag…). Locked items and what they cover stay. No confirmation: it acts on click.

## Panel

Drag it by its title bar; **↺** puts it back in the bottom-right corner; **Réduire** folds it. It shows the connected character and GGTS profile, the game version and APIs, the last detected order, the pending action and an editable answer field.

---

# Auto suitcase hacker

Hacks the Kidnappers League suitcases of everyone in your chat room, then starts a new wave once all the payouts are in.

## Features

- **Hacks every suitcase in the room**, locked (`BountySuitcase`) or unlocked (`BountySuitcaseEmpty`), one at a time, 3 seconds apart.
- **Works in waves**: it counts the `You find confidential club secrets worth $…` messages, and starts a new wave on the whole room once it has received as many payouts as players still being hacked.
- **Handles people coming and going**: players who leave are no longer waited for; newcomers are hacked at the next pass (every 5 minutes) and join the current wave.
- **Never gets stuck**: a hack takes about 5 minutes; if payouts are still missing 8 minutes after the last hack (hack interrupted, target not secured…), the next wave starts anyway.
- **Counts only your own, new payouts**: the payout line carries the sender's member number, so messages from another account are ignored; old payouts shown again (chat history restored by a mod…) are ignored too.
- **Hides the chat spam**: the repeated `…'s data will be ready in 5 minutes. Make sure she is secure until then!` reminders are shown once per player, then hidden for 10 minutes. Only on your screen: nothing is blocked or deleted, other players see no difference.
- **Starts on its own** every time the club page loads, and waits until you are in a chat room.
- **Safe by design**: one pass at a time, never on yourself, skips the pass if a player's menu is open, stops after 3 errors in a row.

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
| `__suitcasesReset()` | Starts a new wave now (hacks the whole room again). At most once every 30 s. **Never put it in a Chrome "live expression"** (eye icon): it would be called several times a second. |
| `__suitcasesStop()` | Stops the script until the page is reloaded. |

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
| Nothing happens at all | The extension does not load the script: check it is enabled, and on Chrome/Edge that *Allow User Scripts* is on. |
| Two GGTS panels | An old copy pasted by hand is still enabled: disable it in Tampermonkey. |
| GGTS panel: *NON approuvee : automatisations suspendues* | Approve the game version (see *First start*). Normal after a club update. |
| GGTS order shown as *Action à effectuer manuellement* | The order is not known yet: do it in the game. |
| No `[Suitcases]` line in the console | Make sure the console shows *Info* messages. |
| `lastNote: waiting for a chat room` | Normal outside a chat room. |
| `lastNote: a menu was open, retrying soon` | A player's menu was open: it retries 30 s later. |
| Payouts stay at `0/N` | The payout messages are not detected (other game language?). A new wave still starts 8 minutes after the last hack. |
| Payouts stuck at `7/8` | One hack failed (target not secured…) and will never pay. Normal: the next wave starts 8 minutes after the last hack. |
| Reminders are not hidden | They are only recognized in English. |

## Notes

- Other players see what your character does (hacks, activities, equipment). Use the scripts where it is welcome.
- Both scripts rely on the game's internal names (functions, item names, English messages). A club update may break them; the GGTS assistant suspends itself until the new version is approved.

## Changelog

### GGTS assistant
- **5.1.2** – Automatic updates from this repository; stable file name `BC_GGTS_Assistant.user.js`.
- **5.1.x** – *Restrain your legs* with ankle or leg cuffs; *Retirer Futuristic* button without confirmation.
- **5.0.x** – *Restrain your legs*; bra (`FuturisticBra2`) and chastity bra (`FuturisticBra`) told apart.
- **4.9.x** – Everything automatic once the version is approved (no more checkboxes); equipment without confirmation; numbered variants replaced; Futuristic items preferred over clothes of the same name.
- **4.8.x** – Bite, Lick, Place hand over your mouth, Masturbate; Futuristic heels variant.
- **4.7.x** – Kiss, Tickle, Spank and other activities unlocked; mittens *Gloves* mode; cuffs set; word matching for item names; *Retirer Futuristic* button.

### Auto suitcase hacker
- **1.3.6** – `__suitcasesReset()` limited to once every 30 s (a Chrome live expression was restarting the wave forever).
- **1.3.5** – Old payouts shown again (chat history, room re-entry) no longer start waves in a loop: payouts are only counted 4 minutes or more after the wave started, and not if their time is before the wave.
- **1.3.4** – Automatic updates from this repository (`@updateURL` / `@downloadURL`).
- **1.3.3** – Missing payouts: new wave 8 minutes after the last hack (was 15 minutes after the wave start). Only payouts sent by your own account are counted.
- **1.3.2** – New wave on every page load (`RESET_ON_LOAD`).
- **1.3.1** – Fix: players were seen as gone while the room was loading, which stopped the waves.
- **1.3.0** – Waves: payouts counted in the chat, new wave once they are all in, 15-minute safety.
- **1.2.x** – Firefox support (code injected into the page when needed), no pass limit by default.
- **1.1.x** – Status command, game variables read by name (fix for "let" globals).
- **1.0.0** – First Tampermonkey version: one hack per player, 5-minute passes, chat spam filter.
