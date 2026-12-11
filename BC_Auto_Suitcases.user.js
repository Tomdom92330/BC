// ==UserScript==
// @name         Bondage Club - Auto suitcase hacker
// @namespace    local.bc.suitcases
// @version      1.3.5
// @homepageURL  https://github.com/Tomdom92330/BC
// @updateURL    https://raw.githubusercontent.com/Tomdom92330/BC/main/BC_Auto_Suitcases.user.js
// @downloadURL  https://raw.githubusercontent.com/Tomdom92330/BC/main/BC_Auto_Suitcases.user.js
// @description  Hacks every suitcase in the chat room, starts a new wave once all payouts are in, hides the repeated reminders.
// @match        https://bondageeurope.com/*
// @match        https://*.bondageeurope.com/*
// @match        https://bondage-europe.com/*
// @match        https://*.bondage-europe.com/*
// @match        https://bondageprojects.com/*
// @match        https://*.bondageprojects.com/*
// @match        https://bondage-asia.com/*
// @match        https://*.bondage-asia.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

// Console commands:// ==UserScript==
// @name         Bondage Club - Auto suitcase hacker
// @namespace    local.bc.suitcases
// @version      1.3.6
// @homepageURL  https://github.com/Tomdom92330/BC
// @updateURL    https://raw.githubusercontent.com/Tomdom92330/BC/main/BC_Auto_Suitcases.user.js
// @downloadURL  https://raw.githubusercontent.com/Tomdom92330/BC/main/BC_Auto_Suitcases.user.js
// @description  Hacks every suitcase in the chat room, starts a new wave once all payouts are in, hides the repeated reminders.
// @match        https://bondageeurope.com/*
// @match        https://*.bondageeurope.com/*
// @match        https://bondage-europe.com/*
// @match        https://*.bondage-europe.com/*
// @match        https://bondageprojects.com/*
// @match        https://*.bondageprojects.com/*
// @match        https://bondage-asia.com/*
// @match        https://*.bondage-asia.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

// Console commands:
//   __suitcasesStatus()  -> is it running, pass number, next pass time, players done
//   __suitcasesStop()    -> stop until the page is reloaded
//   __suitcasesReset()   -> start a new wave now (hack the whole room again)
// Firefox (Android included) and Safari run userscripts in a separate context, where the
// game's variables cannot be reached or changed. So the real code is injected into the
// page itself; if the page refuses the injection, it runs here as before (Chrome).
const main = function () {
  'use strict';
  if (window.__suitcasesLoaded) return;
  window.__suitcasesLoaded = true;

  // The game declares some globals with "let": they are NOT properties of window
  // (window.CurrentScreen stays undefined). Read and write them by name instead.
  const game = {
    get screen()  { return typeof CurrentScreen !== 'undefined' ? CurrentScreen : undefined; },
    get chars()   { return typeof ChatRoomCharacter !== 'undefined' ? ChatRoomCharacter : undefined; },
    get current() { return typeof CurrentCharacter !== 'undefined' ? CurrentCharacter : undefined; },
    set current(C) { CurrentCharacter = C; },
    get ready()   { return typeof ChatRoomTryToTakeSuitcase === 'function' && typeof InventoryGet === 'function'; },
  };

  // ===== Settings =====
  const PAUSE_MS   = 5 * 60 * 1000;               // wait 5 minutes after each pass over the room
  const RETRY_MS   = 30 * 1000;                   // not in a chat room yet: check again in 30 s
  const GAP_MS     = 3000;                        // 3 s between two suitcases, so the game is not flooded
  const SUITCASE   = /^BountySuitcase(Empty)?$/;  // locked and unlocked suitcases
  const MAX_ERRORS = 3;                           // auto stop after 3 errors in a row
  const MAX_PASSES = 0;                           // 0 = no limit; e.g. 24 = auto stop after 24 passes (~2 h) per page load
  const WAVE_TIMEOUT_MS = 8 * 60 * 1000;          // a hack takes ~5 min: payouts still missing 8 min after the LAST hack -> new wave
  const PAYOUT     = /You find confidential club secrets worth/; // one chat line per finished hack
  const MIN_HACK_MS = 4 * 60 * 1000;              // a real payout never comes sooner than ~5 min after a hack
  const STATE_KEY  = 'bc-auto-suitcases-state';   // kept for this tab (survives a reload)
  const RESET_ON_LOAD = true;                     // true = every page load starts a new wave on the whole room;
                                                  // false = resume the wave saved before the reload

  // ===== Waves =====
  // A wave = one hack on each suitcase in the room. Every finished hack prints
  // "You find confidential club secrets worth $N". The message does not say whose hack it
  // was, so payouts are counted: when there are as many as players still being hacked
  // (players who left are no longer expected), a new wave starts on the whole room.
  // Newcomers are hacked by the normal pass every 5 minutes and join the current wave.
  const state = (() => {
    const fresh = { done: [], pending: [], received: 0, wave: 1, waveStart: 0, lastHack: 0 };
    if (RESET_ON_LOAD) return fresh;
    try {
      const saved = JSON.parse(sessionStorage.getItem(STATE_KEY) || 'null');
      if (saved && Array.isArray(saved.done)) return { ...fresh, ...saved };
      // v1.2.x stored only the players done: treat them as the current wave.
      const old = JSON.parse(sessionStorage.getItem('bc-auto-suitcases-done') || '[]');
      return { ...fresh, done: old, pending: old, waveStart: old.length ? Date.now() : 0 };
    } catch (_) { return fresh; }
  })();
  const done = new Set(state.done);       // hacked during this wave (no second attempt in the same wave)
  const pending = new Set(state.pending); // hacked during this wave, payout not counted yet
  const save = () => {
    state.done = [...done]; state.pending = [...pending];
    try { sessionStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch (_) {}
  };

  let stopped = false, running = false, waveRequested = false;
  let timer = null, gapTimer = null, passes = 0, errors = 0, nextAt = 0, lastNote = 'starting';
  const log = (...m) => console.log('[Suitcases]', new Date().toLocaleTimeString(), ...m);
  const wait = ms => new Promise(r => { gapTimer = setTimeout(r, ms); });
  const schedule = ms => { clearTimeout(timer); nextAt = Date.now() + ms; timer = setTimeout(pass, ms); };

  function startNewWave(reason) {
    state.wave++; state.received = 0; state.waveStart = 0; state.lastHack = 0;
    done.clear(); pending.clear(); save();
    log(`Wave ${state.wave}: ${reason}. Hacking the room again.`);
    lastNote = `wave ${state.wave} started (${reason})`;
    if (stopped) return;
    if (running) waveRequested = true; // the pass in progress will start the next one right after
    else schedule(1000);
  }

  // Called on every payout, after every pass and every 15 s.
  function checkWave() {
    if (stopped || running || (!pending.size && !done.size)) return; // never in the middle of a pass
    // Only trust the player list inside a loaded chat room: while the page loads or on
    // another screen it is empty, and everybody would look like they left.
    const inRoom = game.screen === 'ChatRoom' && Array.isArray(game.chars) && game.chars.length > 0;
    if (!inRoom) return;
    if (!pending.size) { startNewWave('nobody left to wait for'); return; }
    {
      const present = new Set(game.chars.map(C => C.MemberNumber));
      for (const m of [...pending]) if (!present.has(m)) { pending.delete(m); log(`Member ${m} left: one payout less expected.`); }
      save();
    }
    if (!pending.size) startNewWave('every player still being hacked left');
    else if (state.received >= pending.size) startNewWave(`${state.received} payout(s) received`);
    else if (Date.now() - (state.lastHack || state.waveStart || Date.now()) > WAVE_TIMEOUT_MS) {
      startNewWave(`${pending.size - state.received} payout(s) missing 8 min after the last hack`);
    }
  }

  // Starts the hack on one suitcase. The game function calls DialogLeave(), which is
  // meant to close a player's menu; no menu is open here, so it is disabled during the call.
  function hack(C) {
    const dialogLeave = window.DialogLeave;
    try {
      window.DialogLeave = () => {};
      game.current = C;
      ChatRoomTryToTakeSuitcase();
      errors = 0;
      return true;
    } catch (e) {
      console.warn('[Suitcases] error on', C.Name, e);
      if (++errors >= MAX_ERRORS) { log(`${MAX_ERRORS} errors in a row: stopping.`); stopped = true; }
      return false;
    } finally {
      game.current = null;
      window.DialogLeave = dialogLeave;
    }
  }

  async function pass() {
    if (stopped || running) return;   // never two passes at the same time
    // Game not loaded, or not in a chat room: not a pass, just check again soon.
    if (!game.ready || game.screen !== 'ChatRoom' || !Array.isArray(game.chars)) {
      lastNote = 'waiting for a chat room'; schedule(RETRY_MS); return;
    }
    if (game.current) { lastNote = 'a menu was open, retrying soon'; schedule(RETRY_MS); return; }
    running = true;
    try {
      // 1. List the people in the room (frozen copy, without yourself)
      const present = [...game.chars].filter(C => !C.IsPlayer());
      // 2. Keep those carrying a suitcase, and not handled yet
      const carriers = present.filter(C => SUITCASE.test(InventoryGet(C, 'ItemMisc')?.Asset?.Name || ''));
      const todo = carriers.filter(C => !done.has(C.MemberNumber));
      const skipped = carriers.filter(C => done.has(C.MemberNumber));
      log(`Suitcases to hack: ${todo.map(C => `${C.Name} (${C.MemberNumber})`).join(', ') || 'none'}` +
        (skipped.length ? ` · already done, skipped: ${skipped.map(C => C.Name).join(', ')}` : ''));

      for (const C of todo) {
        if (stopped) break;
        if (!game.chars.includes(C)) { log(`${C.Name} left the room: skipped.`); continue; }
        done.add(C.MemberNumber); save(); // recorded BEFORE the call: no second attempt in this wave, even after an error
        if (hack(C)) {
          if (!pending.size && !state.waveStart) state.waveStart = Date.now();
          state.lastHack = Date.now(); // the wave timeout counts from the last hack started
          pending.add(C.MemberNumber); save();
          log(`Hack started on ${C.Name}'s suitcase (wave ${state.wave}).`);
        }
        await wait(GAP_MS);
      }
      passes++;
      lastNote = `pass ${passes} done (${todo.length} hacked), wave ${state.wave}`;
      if (MAX_PASSES && passes >= MAX_PASSES) { log(`${MAX_PASSES} passes done: stopping until the page is reloaded.`); stopped = true; lastNote += ', limit reached'; }
    } finally {
      running = false;
      // 3. Wait 5 minutes after the pass before starting again (or start the new wave now)
      if (!stopped && waveRequested) { waveRequested = false; schedule(1000); }
      else if (!stopped) {
        schedule(PAUSE_MS);
        log(`Pass ${passes}${MAX_PASSES ? '/' + MAX_PASSES : ''} done. Waiting for ${pending.size - Math.min(state.received, pending.size)} payout(s). Next pass at ${new Date(nextAt).toLocaleTimeString()}.`);
        checkWave();
      }
    }
  }

  // ===== Chat spam filter =====
  // While a hack runs, the game keeps repeating "X's data will be ready in N minutes..."
  // or "X's suitcase will be open in N minutes...". Keep the first one per player and
  // hide the repeats for 10 minutes. Display only: nothing is deleted or blocked.
  const REMINDER = /\(?(.+?)'s (?:data will be ready|suitcase will be open) in \d+ minutes?\. Make sure she is secure until then!/;
  const lastShown = new Map();
  const filterNode = node => {
    if (!(node instanceof HTMLElement)) return;
    if (PAYOUT.test(node.textContent || '')) {
      // The payout line carries the sender's member number (data-sender): count only ours.
      const me = window.Player?.MemberNumber, from = node.dataset?.sender;
      if (me && from && String(from) !== String(me)) return;
      if (!pending.size) return;
      // Old payouts shown again (chat history restored by a mod, room re-entry...) must not count.
      const now = Date.now(), since = now - state.waveStart;
      if (!state.waveStart || since < MIN_HACK_MS) {
        log(`Payout ignored: only ${Math.round(since / 1000)} s after the wave started (old message shown again?).`);
        return;
      }
      const shown = /^(\d{1,2}):(\d{2})$/.exec(node.dataset?.time || '');
      if (shown) {
        const start = new Date(state.waveStart), msgTime = new Date(state.waveStart);
        msgTime.setHours(+shown[1], +shown[2], 59, 999);
        if (msgTime < start && start - msgTime < 12 * 3600 * 1000) { // older than the wave (not a midnight wrap)
          log(`Payout ignored: message time ${node.dataset.time} is before the wave started.`);
          return;
        }
      }
      { state.received++; save(); log(`Payout ${state.received}/${pending.size} received.`); checkWave(); }
      return;
    }
    const m = REMINDER.exec(node.textContent || '');
    if (!m) return;
    const now = Date.now(), who = m[1].trim();
    if (now - (lastShown.get(who) || 0) < 10 * 60 * 1000) node.style.display = 'none';
    else lastShown.set(who, now);
  };
  // The chat log element is created and replaced by the game: re-attach when needed.
  let watchedLog = null;
  const spamObserver = new MutationObserver(list => list.forEach(r => r.addedNodes.forEach(filterNode)));
  const attachFilter = () => {
    const chatLog = document.getElementById('TextAreaChatLog');
    if (!chatLog || chatLog === watchedLog) return;
    spamObserver.disconnect();
    spamObserver.observe(chatLog, { childList: true });
    watchedLog = chatLog;
  };
  const filterTimer = setInterval(attachFilter, 2000);
  const waveTimer = setInterval(checkWave, 15000);

  window.__suitcasesStatus = () => {
    const status = {
      running: !stopped,
      passesDone: MAX_PASSES ? `${passes}/${MAX_PASSES}` : passes,
      nextPass: stopped ? '-' : (nextAt ? new Date(nextAt).toLocaleTimeString() : 'now'),
      lastNote,
      wave: state.wave,
      payouts: `${state.received}/${pending.size}`,
      hackedThisWave: done.size,
    };
    console.table(status);
    return status;
  };
  window.__suitcasesStop = () => {
    stopped = true; clearTimeout(timer); clearTimeout(gapTimer); clearInterval(filterTimer); clearInterval(waveTimer); spamObserver.disconnect();
    lastNote = 'stopped by hand'; log('Stopped until the page is reloaded.');
  };
  // Manual reset limited to once every 30 s: a Chrome "live expression" or a loop calling it
  // several times a second would otherwise restart the wave forever and never hack anyone.
  let lastReset = 0;
  window.__suitcasesReset = () => {
    const now = Date.now();
    if (now - lastReset < 30000) {
      const msg = `Reset ignored: last one ${Math.round((now - lastReset) / 1000)} s ago (max one every 30 s).`;
      lastNote = msg; return msg;
    }
    lastReset = now; startNewWave('reset by hand'); return `Wave ${state.wave} started.`;
  };

  save(); // with RESET_ON_LOAD, replaces the wave saved before the reload
  log(`Loaded (${RESET_ON_LOAD ? 'new wave on the whole room' : 'resuming wave ' + state.wave}). Waiting for a chat room. Status: __suitcasesStatus()`);
  schedule(RETRY_MS > 5000 ? 5000 : RETRY_MS); // first check 5 s after load
};

(() => {
  const FLAG = 'bcAutoSuitcases';
  // Same context as the page (Chrome/Edge + Tampermonkey): run directly, as in v1.1.1.
  // Separate context (Firefox: wrappedJSObject / unsafeWindow differs from window): inject.
  const isolated = typeof window.wrappedJSObject !== 'undefined' ||
    (typeof unsafeWindow !== 'undefined' && unsafeWindow !== window);
  if (!isolated) { document.documentElement.dataset[FLAG] = 'direct'; main(); return; }
  try {
    const s = document.createElement('script');
    s.textContent = `(${main.toString()})();document.documentElement.dataset.${FLAG}='page';`;
    (document.head || document.documentElement).appendChild(s);
    s.remove();
  } catch (_) { /* injection refused */ }
  if (document.documentElement.dataset[FLAG] !== 'page') {
    document.documentElement.dataset[FLAG] = 'userscript';
    main();
  }
})();

//   __suitcasesStatus()  -> is it running, pass number, next pass time, players done
//   __suitcasesStop()    -> stop until the page is reloaded
//   __suitcasesReset()   -> start a new wave now (hack the whole room again)
// Firefox (Android included) and Safari run userscripts in a separate context, where the
// game's variables cannot be reached or changed. So the real code is injected into the
// page itself; if the page refuses the injection, it runs here as before (Chrome).
const main = function () {
  'use strict';
  if (window.__suitcasesLoaded) return;
  window.__suitcasesLoaded = true;

  // The game declares some globals with "let": they are NOT properties of window
  // (window.CurrentScreen stays undefined). Read and write them by name instead.
  const game = {
    get screen()  { return typeof CurrentScreen !== 'undefined' ? CurrentScreen : undefined; },
    get chars()   { return typeof ChatRoomCharacter !== 'undefined' ? ChatRoomCharacter : undefined; },
    get current() { return typeof CurrentCharacter !== 'undefined' ? CurrentCharacter : undefined; },
    set current(C) { CurrentCharacter = C; },
    get ready()   { return typeof ChatRoomTryToTakeSuitcase === 'function' && typeof InventoryGet === 'function'; },
  };

  // ===== Settings =====
  const PAUSE_MS   = 5 * 60 * 1000;               // wait 5 minutes after each pass over the room
  const RETRY_MS   = 30 * 1000;                   // not in a chat room yet: check again in 30 s
  const GAP_MS     = 3000;                        // 3 s between two suitcases, so the game is not flooded
  const SUITCASE   = /^BountySuitcase(Empty)?$/;  // locked and unlocked suitcases
  const MAX_ERRORS = 3;                           // auto stop after 3 errors in a row
  const MAX_PASSES = 0;                           // 0 = no limit; e.g. 24 = auto stop after 24 passes (~2 h) per page load
  const WAVE_TIMEOUT_MS = 8 * 60 * 1000;          // a hack takes ~5 min: payouts still missing 8 min after the LAST hack -> new wave
  const PAYOUT     = /You find confidential club secrets worth/; // one chat line per finished hack
  const MIN_HACK_MS = 4 * 60 * 1000;              // a real payout never comes sooner than ~5 min after a hack
  const STATE_KEY  = 'bc-auto-suitcases-state';   // kept for this tab (survives a reload)
  const RESET_ON_LOAD = true;                     // true = every page load starts a new wave on the whole room;
                                                  // false = resume the wave saved before the reload

  // ===== Waves =====
  // A wave = one hack on each suitcase in the room. Every finished hack prints
  // "You find confidential club secrets worth $N". The message does not say whose hack it
  // was, so payouts are counted: when there are as many as players still being hacked
  // (players who left are no longer expected), a new wave starts on the whole room.
  // Newcomers are hacked by the normal pass every 5 minutes and join the current wave.
  const state = (() => {
    const fresh = { done: [], pending: [], received: 0, wave: 1, waveStart: 0, lastHack: 0 };
    if (RESET_ON_LOAD) return fresh;
    try {
      const saved = JSON.parse(sessionStorage.getItem(STATE_KEY) || 'null');
      if (saved && Array.isArray(saved.done)) return { ...fresh, ...saved };
      // v1.2.x stored only the players done: treat them as the current wave.
      const old = JSON.parse(sessionStorage.getItem('bc-auto-suitcases-done') || '[]');
      return { ...fresh, done: old, pending: old, waveStart: old.length ? Date.now() : 0 };
    } catch (_) { return fresh; }
  })();
  const done = new Set(state.done);       // hacked during this wave (no second attempt in the same wave)
  const pending = new Set(state.pending); // hacked during this wave, payout not counted yet
  const save = () => {
    state.done = [...done]; state.pending = [...pending];
    try { sessionStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch (_) {}
  };

  let stopped = false, running = false, waveRequested = false;
  let timer = null, gapTimer = null, passes = 0, errors = 0, nextAt = 0, lastNote = 'starting';
  const log = (...m) => console.log('[Suitcases]', new Date().toLocaleTimeString(), ...m);
  const wait = ms => new Promise(r => { gapTimer = setTimeout(r, ms); });
  const schedule = ms => { clearTimeout(timer); nextAt = Date.now() + ms; timer = setTimeout(pass, ms); };

  function startNewWave(reason) {
    state.wave++; state.received = 0; state.waveStart = 0; state.lastHack = 0;
    done.clear(); pending.clear(); save();
    log(`Wave ${state.wave}: ${reason}. Hacking the room again.`);
    lastNote = `wave ${state.wave} started (${reason})`;
    if (stopped) return;
    if (running) waveRequested = true; // the pass in progress will start the next one right after
    else schedule(1000);
  }

  // Called on every payout, after every pass and every 15 s.
  function checkWave() {
    if (stopped || running || (!pending.size && !done.size)) return; // never in the middle of a pass
    // Only trust the player list inside a loaded chat room: while the page loads or on
    // another screen it is empty, and everybody would look like they left.
    const inRoom = game.screen === 'ChatRoom' && Array.isArray(game.chars) && game.chars.length > 0;
    if (!inRoom) return;
    if (!pending.size) { startNewWave('nobody left to wait for'); return; }
    {
      const present = new Set(game.chars.map(C => C.MemberNumber));
      for (const m of [...pending]) if (!present.has(m)) { pending.delete(m); log(`Member ${m} left: one payout less expected.`); }
      save();
    }
    if (!pending.size) startNewWave('every player still being hacked left');
    else if (state.received >= pending.size) startNewWave(`${state.received} payout(s) received`);
    else if (Date.now() - (state.lastHack || state.waveStart || Date.now()) > WAVE_TIMEOUT_MS) {
      startNewWave(`${pending.size - state.received} payout(s) missing 8 min after the last hack`);
    }
  }

  // Starts the hack on one suitcase. The game function calls DialogLeave(), which is
  // meant to close a player's menu; no menu is open here, so it is disabled during the call.
  function hack(C) {
    const dialogLeave = window.DialogLeave;
    try {
      window.DialogLeave = () => {};
      game.current = C;
      ChatRoomTryToTakeSuitcase();
      errors = 0;
      return true;
    } catch (e) {
      console.warn('[Suitcases] error on', C.Name, e);
      if (++errors >= MAX_ERRORS) { log(`${MAX_ERRORS} errors in a row: stopping.`); stopped = true; }
      return false;
    } finally {
      game.current = null;
      window.DialogLeave = dialogLeave;
    }
  }

  async function pass() {
    if (stopped || running) return;   // never two passes at the same time
    // Game not loaded, or not in a chat room: not a pass, just check again soon.
    if (!game.ready || game.screen !== 'ChatRoom' || !Array.isArray(game.chars)) {
      lastNote = 'waiting for a chat room'; schedule(RETRY_MS); return;
    }
    if (game.current) { lastNote = 'a menu was open, retrying soon'; schedule(RETRY_MS); return; }
    running = true;
    try {
      // 1. List the people in the room (frozen copy, without yourself)
      const present = [...game.chars].filter(C => !C.IsPlayer());
      // 2. Keep those carrying a suitcase, and not handled yet
      const carriers = present.filter(C => SUITCASE.test(InventoryGet(C, 'ItemMisc')?.Asset?.Name || ''));
      const todo = carriers.filter(C => !done.has(C.MemberNumber));
      const skipped = carriers.filter(C => done.has(C.MemberNumber));
      log(`Suitcases to hack: ${todo.map(C => `${C.Name} (${C.MemberNumber})`).join(', ') || 'none'}` +
        (skipped.length ? ` · already done, skipped: ${skipped.map(C => C.Name).join(', ')}` : ''));

      for (const C of todo) {
        if (stopped) break;
        if (!game.chars.includes(C)) { log(`${C.Name} left the room: skipped.`); continue; }
        done.add(C.MemberNumber); save(); // recorded BEFORE the call: no second attempt in this wave, even after an error
        if (hack(C)) {
          if (!pending.size && !state.waveStart) state.waveStart = Date.now();
          state.lastHack = Date.now(); // the wave timeout counts from the last hack started
          pending.add(C.MemberNumber); save();
          log(`Hack started on ${C.Name}'s suitcase (wave ${state.wave}).`);
        }
        await wait(GAP_MS);
      }
      passes++;
      lastNote = `pass ${passes} done (${todo.length} hacked), wave ${state.wave}`;
      if (MAX_PASSES && passes >= MAX_PASSES) { log(`${MAX_PASSES} passes done: stopping until the page is reloaded.`); stopped = true; lastNote += ', limit reached'; }
    } finally {
      running = false;
      // 3. Wait 5 minutes after the pass before starting again (or start the new wave now)
      if (!stopped && waveRequested) { waveRequested = false; schedule(1000); }
      else if (!stopped) {
        schedule(PAUSE_MS);
        log(`Pass ${passes}${MAX_PASSES ? '/' + MAX_PASSES : ''} done. Waiting for ${pending.size - Math.min(state.received, pending.size)} payout(s). Next pass at ${new Date(nextAt).toLocaleTimeString()}.`);
        checkWave();
      }
    }
  }

  // ===== Chat spam filter =====
  // While a hack runs, the game keeps repeating "X's data will be ready in N minutes..."
  // or "X's suitcase will be open in N minutes...". Keep the first one per player and
  // hide the repeats for 10 minutes. Display only: nothing is deleted or blocked.
  const REMINDER = /\(?(.+?)'s (?:data will be ready|suitcase will be open) in \d+ minutes?\. Make sure she is secure until then!/;
  const lastShown = new Map();
  const filterNode = node => {
    if (!(node instanceof HTMLElement)) return;
    if (PAYOUT.test(node.textContent || '')) {
      // The payout line carries the sender's member number (data-sender): count only ours.
      const me = window.Player?.MemberNumber, from = node.dataset?.sender;
      if (me && from && String(from) !== String(me)) return;
      if (!pending.size) return;
      // Old payouts shown again (chat history restored by a mod, room re-entry...) must not count.
      const now = Date.now(), since = now - state.waveStart;
      if (!state.waveStart || since < MIN_HACK_MS) {
        log(`Payout ignored: only ${Math.round(since / 1000)} s after the wave started (old message shown again?).`);
        return;
      }
      const shown = /^(\d{1,2}):(\d{2})$/.exec(node.dataset?.time || '');
      if (shown) {
        const start = new Date(state.waveStart), msgTime = new Date(state.waveStart);
        msgTime.setHours(+shown[1], +shown[2], 59, 999);
        if (msgTime < start && start - msgTime < 12 * 3600 * 1000) { // older than the wave (not a midnight wrap)
          log(`Payout ignored: message time ${node.dataset.time} is before the wave started.`);
          return;
        }
      }
      { state.received++; save(); log(`Payout ${state.received}/${pending.size} received.`); checkWave(); }
      return;
    }
    const m = REMINDER.exec(node.textContent || '');
    if (!m) return;
    const now = Date.now(), who = m[1].trim();
    if (now - (lastShown.get(who) || 0) < 10 * 60 * 1000) node.style.display = 'none';
    else lastShown.set(who, now);
  };
  // The chat log element is created and replaced by the game: re-attach when needed.
  let watchedLog = null;
  const spamObserver = new MutationObserver(list => list.forEach(r => r.addedNodes.forEach(filterNode)));
  const attachFilter = () => {
    const chatLog = document.getElementById('TextAreaChatLog');
    if (!chatLog || chatLog === watchedLog) return;
    spamObserver.disconnect();
    spamObserver.observe(chatLog, { childList: true });
    watchedLog = chatLog;
  };
  const filterTimer = setInterval(attachFilter, 2000);
  const waveTimer = setInterval(checkWave, 15000);

  window.__suitcasesStatus = () => {
    const status = {
      running: !stopped,
      passesDone: MAX_PASSES ? `${passes}/${MAX_PASSES}` : passes,
      nextPass: stopped ? '-' : (nextAt ? new Date(nextAt).toLocaleTimeString() : 'now'),
      lastNote,
      wave: state.wave,
      payouts: `${state.received}/${pending.size}`,
      hackedThisWave: done.size,
    };
    console.table(status);
    return status;
  };
  window.__suitcasesStop = () => {
    stopped = true; clearTimeout(timer); clearTimeout(gapTimer); clearInterval(filterTimer); clearInterval(waveTimer); spamObserver.disconnect();
    lastNote = 'stopped by hand'; log('Stopped until the page is reloaded.');
  };
  window.__suitcasesReset = () => startNewWave('reset by hand');

  save(); // with RESET_ON_LOAD, replaces the wave saved before the reload
  log(`Loaded (${RESET_ON_LOAD ? 'new wave on the whole room' : 'resuming wave ' + state.wave}). Waiting for a chat room. Status: __suitcasesStatus()`);
  schedule(RETRY_MS > 5000 ? 5000 : RETRY_MS); // first check 5 s after load
};

(() => {
  const FLAG = 'bcAutoSuitcases';
  // Same context as the page (Chrome/Edge + Tampermonkey): run directly, as in v1.1.1.
  // Separate context (Firefox: wrappedJSObject / unsafeWindow differs from window): inject.
  const isolated = typeof window.wrappedJSObject !== 'undefined' ||
    (typeof unsafeWindow !== 'undefined' && unsafeWindow !== window);
  if (!isolated) { document.documentElement.dataset[FLAG] = 'direct'; main(); return; }
  try {
    const s = document.createElement('script');
    s.textContent = `(${main.toString()})();document.documentElement.dataset.${FLAG}='page';`;
    (document.head || document.documentElement).appendChild(s);
    s.remove();
  } catch (_) { /* injection refused */ }
  if (document.documentElement.dataset[FLAG] !== 'page') {
    document.documentElement.dataset[FLAG] = 'userscript';
    main();
  }
})();
