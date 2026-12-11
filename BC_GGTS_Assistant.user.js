// ==UserScript==
// @name         Bondage Club - GGTS assistant (GG / GSG / GS)
// @namespace    local.ggts.assistant
// @version      5.1.2
// @description  GGTS : reponses, postures, activites et equipements automatiques sur ordre GGTS, apres approbation de la version du jeu.
// @homepageURL  https://github.com/Tomdom92330/BC
// @updateURL    https://raw.githubusercontent.com/Tomdom92330/BC/main/BC_GGTS_Assistant.user.js
// @downloadURL  https://raw.githubusercontent.com/Tomdom92330/BC/main/BC_GGTS_Assistant.user.js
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

(() => {
  'use strict';

  const SCRIPT_VERSION = '5.1.2';
  const INSTANCE_KEY = '__GGTS_ASSISTANT_GG_GSG_GS_V512__';
  if (window[INSTANCE_KEY]) return;
  window[INSTANCE_KEY] = true;

  const STORAGE_KEY = 'ggts-assistant-gg-gsg-v4';
  const V3_STORAGE_KEY = 'ggts-assistant-gg-gsg-v3';
  const PREVIOUS_STORAGE_KEY = 'ggts-assistant-gg-gsg-v2';
  const OLD_STORAGE_KEY = 'ggts-gsg-258854-v1';
  const PROFILE_NAMES = Object.freeze({ GG: 'Good Girl', GSG: 'Good Slave Girl', GS: 'Good Slave' });
  // Seul le prefixe exact de l'identifiant affiche par le GGTS fait foi.
  // L'ordre GSG / GG / GS evite toute confusion avec leurs lettres communes.

  // Reponses anglaises confirmees dans le code source du jeu (merge request
  // 6122, 08/02/2026, AsylumGGTS.js). Pas de suffixe ", GGTS" ajoute.
  // Au niveau 4 et plus, le jeu devient sensible aux majuscules et ponctuations.
  const STANDARD = [
    { test: /^what are you\??$/i, answers: {
      GG: "I'm a good girl.", GSG: "I'm a good slave girl.", GS: "I'm a good slave.",
    } },
    { test: /^spell GGTS acronym\.?$/i, answer: 'Good Girl Training System.' },
    { test: /^who(?:'s| is) in control\??$/i, answers: {
      GG: 'GGTS is in control.', GSG: 'GGTS is in control.', GS: 'Master GGTS is in control.',
    } },
    { test: /^can GGTS fail\??$/i, answer: "GGTS can't fail." },
    { test: /^can Master GGTS fail\??$/i, answer: "Master GGTS can't fail." },
    { test: /^you love GGTS\??$/i, answer: 'I love GGTS.' },
    { test: /^you love Master GGTS\??$/i, answer: 'I love Master GGTS.' },
    { test: /^you surrender to GGTS\??$/i, answer: 'I surrender to GGTS.' },
    { test: /^you surrender to Master GGTS\??$/i, answer: 'I surrender to Master GGTS.' },
    { test: /^who you serve and obey\??$/i, answers: {
      GG: 'I serve and obey GGTS.', GSG: 'I serve and obey GGTS.', GS: 'I serve and obey Master GGTS.',
    } },
    { test: /^you have free will\??$/i, answer: "I don't have free will." },
    { test: /^are you slave worthy\??$/i, answer: 'I strive to be slave worthy.' },
    // Questions historiques non presentes dans le code inspecte : manuelles.
  ];
  // Ne jamais envoyer une phrase lorsque GGTS demande une action physique.
  const DIRECTIVE = /^(?:kneel down|stand up|close legs|open legs?|put hands behind back|raise and show hands|restrain your legs|wear |get |remove |dress with clothes|place hand|bite |caress |kiss |lick |nod |pet |pinch |spank |masturbate |tickle |wiggle |new rule enforced|rule revoked|GGTS |no talking)/i;
  // Delai d'une minute indique par les regles GGTS historiques : annulation preventive
  // a 55 s. Le message explicite 'Time over' annule immediatement la question.
  const QUESTION_MAX_AGE_MS = 55000;
  const SILENCE = /^no talking\s+(?:(?:for)\s+)?(?:one|1)\s+minute\b/i;
  const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim();
  const normalize = text => clean(text).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[.!?]+$/, '');

  let pendingRetryTimer = null;
  // Annule la temporisation de nouvelle tentative.
  function clearPendingRetry() {
    if (pendingRetryTimer !== null) clearTimeout(pendingRetryTimer);
    pendingRetryTimer = null;
  }

  const state = {
    enabled: false,
    autoPoses: false, // opt-in independant des reponses textuelles
    autoActivities: false, // activites natives (Nod, Tickle, Wiggle, Pet, Caress) : activation separee
    autoUnderwear: false, // retrait des vetements exterieurs (opt-in)
    autoNaked: false, // ordre « Get naked » : opt-in DISTINCT, jamais herite de autoUnderwear
    approvedGameVersion: '', // approbation explicite, pour une version exacte uniquement
    observedGameVersion: null,
    pendingAction: null,
    memberOverride: '', // recours local en session uniquement si BC n'expose pas Player.MemberNumber
    observedMemberNumber: null,
    panelPosition: null, // position du panneau, sauvegardee sur cet appareil
    learned: { GG: {}, GSG: {}, GS: {} },
    pending: null,
    awaiting: null,
    silenceUntil: 0,
    lastSent: 0,
    lastProfile: null,
    lastProfileMember: '',
  };

  try {
    const stored = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(V3_STORAGE_KEY) || localStorage.getItem(PREVIOUS_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (typeof parsed.enabled === 'boolean') state.enabled = parsed.enabled;
      if (typeof parsed.autoPoses === 'boolean') state.autoPoses = parsed.autoPoses;
      if (typeof parsed.autoActivities === 'boolean') state.autoActivities = parsed.autoActivities;
      if (typeof parsed.autoUnderwear === 'boolean') state.autoUnderwear = parsed.autoUnderwear;
      if (typeof parsed.autoNaked === 'boolean') state.autoNaked = parsed.autoNaked;
      if (typeof parsed.approvedGameVersion === 'string') state.approvedGameVersion = parsed.approvedGameVersion;
      // Ne pas importer un ancien matricule manuel : le partage du script entre
      // utilisateurs ou comptes ne doit jamais reutiliser celui d'un autre joueur.
      if (parsed.panelPosition && Number.isFinite(parsed.panelPosition.left) &&
          Number.isFinite(parsed.panelPosition.top)) {
        state.panelPosition = { left: parsed.panelPosition.left, top: parsed.panelPosition.top };
      }
      for (const profile of ['GG', 'GSG', 'GS']) {
        if (parsed.learned?.[profile] && typeof parsed.learned[profile] === 'object') {
          for (const [question, answer] of Object.entries(parsed.learned[profile])) {
            if (typeof answer === 'string' && answer.trim()) state.learned[profile][question] = answer;
          }
        }
      }
    } else {
      // Garde le choix auto de la version GSG precedente, pas son numero fixe.
      const previous = JSON.parse(localStorage.getItem(OLD_STORAGE_KEY) || '{}');
      if (typeof previous.enabled === 'boolean') state.enabled = previous.enabled;
    }
  } catch (_) { /* Stockage local indisponible. */ }

  // v4.9.0 : cases supprimees, tous les automatismes actives en permanence.
  state.enabled = true;
  state.autoPoses = true;
  state.autoActivities = true;
  state.autoUnderwear = true;
  state.autoNaked = true;

  // Enregistre les préférences locales du panneau.
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        enabled: state.enabled,
        autoPoses: state.autoPoses,
        autoActivities: state.autoActivities,
        autoUnderwear: state.autoUnderwear,
        autoNaked: state.autoNaked,
        approvedGameVersion: state.approvedGameVersion,
        // Le numero manuel est volontairement non persistant.
        panelPosition: state.panelPosition,
        learned: state.learned,
      }));
    } catch (_) { /* Fonctionnement possible pour la session. */ }
  }

  // Migration : evite qu'une ancienne reponse avec le suffixe
  // « , GGTS » soit conservee via les reponses apprises en version 2.1.
  let obsoleteAnswersRemoved = false;
  for (const profile of ['GG', 'GSG', 'GS']) {
    const old = state.learned[profile]['what are you'];
    if (typeof old === 'string' && /,\s*GGTS\.?$/i.test(old)) {
      delete state.learned[profile]['what are you'];
      obsoleteAnswersRemoved = true;
    }
  }
  if (obsoleteAnswersRemoved) save();

  // L'identifiant de compte est celui de la session connectee, pas une constante
  // liee a l'auteur du script. GG / GSG / GS est lu dans CHAQUE ordre GGTS.
  // Lit le numéro de membre de la session.
  function getSessionMemberNumber() {
    const number = window.Player?.MemberNumber;
    return Number.isSafeInteger(Number(number)) && Number(number) > 0
      ? String(number) : '';
  }
  // Détermine le numéro utilisé pour le filtrage.
  function getMemberNumber() {
    return getSessionMemberNumber() || state.memberOverride;
  }
  // Compare deux identifiants de membre.
  function sameMember(a, b) {
    return /^\d+$/.test(String(a)) && /^\d+$/.test(String(b)) &&
      String(Number(a)) === String(Number(b));
  }

  // Verrou de compatibilite : version officielle BC, distincte du numero de joueur.
  // Ref. du projet : GameVersion est une variable globale dans BondageClub/Scripts/Game.js.
  // Aucune version n'est pretendue "certifiee" : l'approbation est un choix utilisateur
  // apres verification des API et essai dans le jeu, pour CETTE version exacte.
  // Normalise la version exposée par le jeu.
  function readGameVersion() {
    const raw = typeof window.GameVersion === 'string' ? window.GameVersion.trim() : '';
    if (!/^R[0-9]+(?:\s*(?:Alpha|Beta)\s*[0-9]*)?$/i.test(raw)) return '';
    return raw.replace(/\s+/g, '').toUpperCase();
  }

  // Vérifie la présence des API natives requises.
  function apiStatus() {
    return {
      player: !!window.Player,
      chat: typeof window.ChatRoomSendChat === 'function',
      pose: typeof window.CharacterSetActivePose === 'function' &&
        typeof window.CharacterCanChangeToPose === 'function',
      activity: typeof window.ActivityAllowed === 'function' &&
        typeof window.ActivityAllowedForGroup === 'function' &&
        typeof window.ActivityRun === 'function' &&
        typeof window.AssetGroupGet === 'function',
      equipment: typeof window.InventoryWear === 'function' &&
        typeof window.InventoryAllow === 'function',
    };
  }

  const approvedForThisVersion = () => {
    const version = readGameVersion();
    return !!version && version === state.approvedGameVersion;
  };

  // Suspend les automatismes si la version change.
  function reconcileVersion() {
    const version = readGameVersion();
    if (state.observedGameVersion === null) {
      state.observedGameVersion = version;
    } else if (version && state.observedGameVersion && version !== state.observedGameVersion) {
      state.observedGameVersion = version;
      note(`Changement de version du jeu (${version}) : automatismes suspendus jusqu'a approbation.`);
    } else if (version !== state.observedGameVersion) {
      state.observedGameVersion = version;
    }
    // v4.9.0 : plus de cases a cocher. Les automatismes sont toujours actifs,
    // mais canAutomate() exige toujours une version approuvee : c'est la seule garde.
  }

  // Contrôle la version approuvée et les API disponibles.
  function canAutomate(kind) {
    if (!approvedForThisVersion()) return false;
    const api = apiStatus();
    return api.player && (kind === 'chat' ? api.chat : kind === 'pose' ? api.pose :
      kind === 'activity' ? api.activity : kind === 'equipment' ? api.equipment : false);
  }

  const style = document.createElement('style');
  style.textContent = `
    #ggts-helper-v2 {position:fixed;right:12px;bottom:12px;width:345px;max-width:calc(100vw - 24px);
      background:#1b1b25;color:#fafafe;border:1px solid #5b6275;border-radius:10px;padding:12px;
      z-index:2147483647;box-sizing:border-box;font:13px/1.35 Arial,sans-serif;box-shadow:0 6px 24px #0008}
    #ggts-helper-v2 * {box-sizing:border-box}
    #ggts-helper-v2 .ggts-head {display:flex;justify-content:space-between;align-items:center;gap:8px;
      cursor:move;touch-action:none;user-select:none;-webkit-user-select:none}
    #ggts-helper-v2 .ggts-head:active {cursor:grabbing}
    #ggts-helper-v2 .ggts-head-title {display:flex;flex-direction:column;gap:1px;min-width:0}
    #ggts-helper-v2 .ggts-script-version {font-size:11px;color:#bec3cf}
    #ggts-helper-v2 .ggts-head .ggts-head-buttons {display:flex;gap:5px;flex-shrink:0}
    #ggts-helper-v2 .ggts-head button {cursor:pointer}
    #ggts-helper-v2 {max-height:calc(100vh - 16px);overflow-y:auto}
    #ggts-helper-v2 strong {font-size:14px}
    #ggts-helper-v2 label {display:block;margin-top:8px}
    #ggts-helper-v2 input[type=text] {width:100%;margin-top:3px;padding:6px;border:1px solid #757b91;
      border-radius:5px;background:#11131d;color:#fff}
    #ggts-helper-v2 button {padding:6px 8px;border:1px solid #757b91;border-radius:5px;
      background:#393c57;color:#fff;cursor:pointer}
    #ggts-helper-v2 button:disabled {opacity:.5;cursor:not-allowed}
    #ggts-helper-v2 #ggts-status {margin-top:8px;color:#dfdfe9;overflow-wrap:anywhere}
    #ggts-helper-v2 #ggts-compat {margin-top:8px;padding:7px;border-radius:5px;border:1px solid #686d84;color:#f6dfa9;overflow-wrap:anywhere}
    #ggts-helper-v2 #ggts-pending {margin-top:8px;color:#e7c983;overflow-wrap:anywhere}
    #ggts-helper-v2 #ggts-silence {margin-top:7px;color:#f0b2a1;font-weight:bold}
    #ggts-helper-v2 #ggts-action-pending {margin-top:8px;color:#a6e6c1;overflow-wrap:anywhere}
    #ggts-helper-v2 #ggts-action-run {margin-top:6px;width:100%}
    #ggts-helper-v2 .ggts-muted {margin-top:6px;color:#bec3cf;font-size:12px}
    #ggts-helper-v2 .ggts-actions {display:flex;gap:6px;margin-top:8px}
  `;
  document.head.appendChild(style);

  const box = document.createElement('section');
  box.id = 'ggts-helper-v2';
  box.innerHTML = `
    <div class="ggts-head" title="Glisser pour déplacer le panneau"><div class="ggts-head-title"><strong>⠿ GGTS – GG / GSG / GS</strong><span class="ggts-script-version">Script v${SCRIPT_VERSION}</span></div><div class="ggts-head-buttons"><button id="ggts-reset-position" type="button" title="Remettre le panneau en bas à droite" aria-label="Réinitialiser la position">↺</button><button id="ggts-collapse" type="button">Réduire</button></div></div>
    <div id="ggts-body">
      <div id="ggts-player" class="ggts-muted">Recherche de ton numéro de joueur…</div>
      <div id="ggts-compat" role="status">Verification de la version et des API du jeu…</div>
      <div class="ggts-actions">
        <button id="ggts-recheck" type="button">Verifier les API</button>
        <button id="ggts-approve" type="button">Approuver cette version</button>
      </div>
      <div class="ggts-muted">Une API presente ne garantit pas son comportement. Approuve uniquement une version que tu as testee dans le jeu. Toute autre version suspend les automatismes.</div>
      <label>Numéro de secours (si la session BC est inaccessible, non mémorisé)
        <input id="ggts-member" type="text" inputmode="numeric" placeholder="Détection normale : Player.MemberNumber">
      </label>
      <div class="ggts-muted">Priorité : préfixe du message GGTS (GG- / GSG- / GS-), puis numéro, puis consigne. Les activités Nod, Tickle, Wiggle, Pet, Caress, Pinch et Spank peuvent être lancées avec confirmation ou en automatique si activées. Les mains et les équipements restent manuels ou sous confirmation. Lors d’un équipement confirmé, les vêtements bloquants identifiés sont retirés automatiquement, sans seconde demande. Les contraintes verrouillées restent intactes. La commande « Wear only underwear » retire uniquement les couches Cloth/ClothLower/Suit/SuitLower non verrouillées, et conserve sous-vêtements, accessoires et contraintes. Le silence bloque le chat, pas les activités.</div>
      <div id="ggts-silence"></div>
      <div id="ggts-detection" class="ggts-muted">Surveillance du journal en cours…</div>
      <div class="ggts-actions"><button id="ggts-test-read" type="button">Tester la lecture du journal</button>
        <button id="ggts-remove-futuristic" type="button" title="Retire immédiatement, couche par couche, les objets Futuristic non verrouillés (sans confirmation)">Retirer Futuristic</button></div>
      <div id="ggts-pending">Aucune question détectée.</div>
      <div id="ggts-action-pending">Aucune action en attente.</div>
      <button id="ggts-action-run" type="button" disabled>Appliquer l’action (avec confirmation)</button>
      <label>Réponse proposée (modifiable)
        <input id="ggts-answer" type="text" placeholder="Saisir une réponse si elle est inconnue">
      </label>
      <div class="ggts-actions"><button id="ggts-send" type="button" disabled>Envoyer</button>
        <button id="ggts-clear" type="button">Effacer</button></div>
      <div id="ggts-status">En attente de nouveaux messages du GGTS.</div>
    </div>
  `;
  document.body.appendChild(box);
  const $ = id => box.querySelector('#' + id);
  const ui = {
    member: $('ggts-member'), player: $('ggts-player'),
    pending: $('ggts-pending'), answer: $('ggts-answer'), send: $('ggts-send'),
    silence: $('ggts-silence'), status: $('ggts-status'),
    actionPending: $('ggts-action-pending'), actionRun: $('ggts-action-run'),
    compat: $('ggts-compat'), approve: $('ggts-approve'), recheck: $('ggts-recheck'),
    detection: $('ggts-detection'), testRead: $('ggts-test-read'),
  };
  // Panneau deplacable : glisser son bandeau, sans gener les controles du formulaire.
  // La position est conservee via le stockage deja utilise par le script.
  const dragHandle = box.querySelector('.ggts-head');
  const MARGIN = 8;
  // Maintient les coordonnées du panneau dans la fenêtre.
  function clampPanel(left, top) {
    const width = box.offsetWidth;
    const height = box.offsetHeight;
    const maxLeft = Math.max(MARGIN, window.innerWidth - width - MARGIN);
    const maxTop = Math.max(MARGIN, window.innerHeight - height - MARGIN);
    return {
      left: Math.max(MARGIN, Math.min(left, maxLeft)),
      top: Math.max(MARGIN, Math.min(top, maxTop)),
    };
  }
  // Positionne le panneau et mémorise éventuellement sa position.
  function positionPanel(left, top, persist = true) {
    const position = clampPanel(left, top);
    box.style.right = 'auto';
    box.style.bottom = 'auto';
    box.style.left = `${position.left}px`;
    box.style.top = `${position.top}px`;
    if (persist) {
      state.panelPosition = position;
      save();
    }
  }
  // Réajuste la position du panneau.
  function keepPanelVisible() {
    if (!state.panelPosition) return;
    positionPanel(state.panelPosition.left, state.panelPosition.top);
  }
  if (state.panelPosition) positionPanel(state.panelPosition.left, state.panelPosition.top);
  let dragging = null;
  dragHandle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('button')) return;
    const rect = box.getBoundingClientRect();
    dragging = { id: event.pointerId, offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top };
    dragHandle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  dragHandle.addEventListener('pointermove', event => {
    if (!dragging || event.pointerId !== dragging.id) return;
    positionPanel(event.clientX - dragging.offsetX, event.clientY - dragging.offsetY, false);
  });
  // Termine le déplacement du panneau.
  function finishDrag(event) {
    if (!dragging || event.pointerId !== dragging.id) return;
    dragging = null;
    const rect = box.getBoundingClientRect();
    positionPanel(rect.left, rect.top); // stockage en fin de deplacement
    if (dragHandle.hasPointerCapture(event.pointerId)) dragHandle.releasePointerCapture(event.pointerId);
  }
  dragHandle.addEventListener('pointerup', finishDrag);
  dragHandle.addEventListener('pointercancel', finishDrag);
  window.addEventListener('resize', keepPanelVisible);
  $('ggts-reset-position').addEventListener('click', () => {
    dragging = null;
    state.panelPosition = null;
    box.style.removeProperty('left');
    box.style.removeProperty('top');
    box.style.removeProperty('right');
    box.style.removeProperty('bottom');
    save();
  });
  const note = msg => { ui.status.textContent = msg; console.info('[GGTS assistant]', msg); };
  const secondsLeft = () => Math.max(0, Math.ceil((state.silenceUntil - Date.now()) / 1000));

  // Actualise les contrôles et les indicateurs.
  function refresh() {
    reconcileVersion();
    const version = readGameVersion();
    const api = apiStatus();
    const status = (ok) => ok ? 'OK' : 'absente';
    ui.compat.textContent = `Version BC : ${version || 'inconnue'} · ` +
      (approvedForThisVersion() ? 'approuvee localement' : 'NON approuvee : automatisations suspendues') +
      `. API : chat ${status(api.chat)}, postures ${status(api.pose)}, activites ${status(api.activity)}, equipement ${status(api.equipment)}.`;
    ui.approve.disabled = !version || !api.player || !api.chat || approvedForThisVersion();

    const sessionNumber = getSessionMemberNumber();
    if (sessionNumber && state.observedMemberNumber !== sessionNumber) {
      if (state.observedMemberNumber !== null) {
        clearPendingRetry();
        state.pending = null;
        state.pendingAction = null;
        state.awaiting = null;
        state.silenceUntil = 0;
        state.lastProfile = null;
        state.lastProfileMember = '';
        ui.pending.textContent = 'Changement de personnage : attente des nouveaux ordres.';
        ui.actionPending.textContent = 'Aucune action en attente.';
        ui.answer.value = '';
        recent.clear();
        note(`Changement de compte BC détecté : ${sessionNumber}. Ordres précédents annulés.`);
      }
      state.observedMemberNumber = sessionNumber;
    }
    const number = getMemberNumber();
    ui.member.disabled = !!sessionNumber;
    ui.player.textContent = number
      ? `Personnage connecté : ${number} (${sessionNumber ? 'session BC' : 'saisie de secours'})` +
        (state.lastProfile ? ` · Profil GGTS : ${state.lastProfile}-${state.lastProfileMember} (${PROFILE_NAMES[state.lastProfile]})` : '')
      : 'Numéro BC indisponible : vérifie que le jeu est connecté, ou utilise la saisie de secours.';
    if (state.pending && Date.now() - state.pending.createdAt > QUESTION_MAX_AGE_MS) {
      clearPendingRetry();
      state.pending = null;
      ui.pending.textContent = 'Question trop ancienne : réponse annulée pour éviter un strike supplémentaire.';
      ui.answer.value = '';
    }
    const seconds = secondsLeft();
    ui.silence.textContent = seconds ? `Silence demandé : encore ${seconds} s. Aucun message envoyé.` : '';
    ui.send.disabled = !state.pending || seconds > 0 || !ui.answer.value.trim();
    ui.actionRun.disabled = !state.pendingAction || state.pendingAction.kind === 'manual' || !approvedForThisVersion();
  }

  // Met à jour la réponse en attente.
  function setPending(value, text) {
    clearPendingRetry();
    state.pending = value;
    ui.pending.textContent = text;
    ui.answer.value = value?.answer || '';
    refresh();
  }

  // Reconnaissance stricte des ordres : aucune modification pour une phrase non repertoriee.
  // Les codes de pose sont des codes internes de BC, dont le moteur peut changer.
  const POSE_RULES = [
    { test: /^(?:kneel(?: down)?|get on your knees)$/, pose: 'Kneel', label: 'S’agenouiller' },
    { test: /^(?:stand(?: up)?|get up)$/, pose: 'BaseLower', label: 'Se relever' },
    // Open legs et ses variantes étaient déjà présents en 4.6.1 ; code Spread à confirmer en jeu.
    { test: /^(?:(?:open|spread) (?:your )?legs?|legs? (?:open|spread))$/, pose: 'Spread', label: 'Ouvrir les jambes (Open legs)' },
    { test: /^close (?:your )?legs?$/, pose: 'LegsClosed', label: 'Fermer les jambes' },
    { test: /^raise and show (?:your )?hands$/, pose: 'OverTheHead', label: 'Lever les mains et les montrer (OverTheHead)' },
  ];
  // Activites natives du jeu et non simples messages de chat. Les zones sont verifiees avec ActivityAllowedForGroup.
  // Ref. API documentee dans MBCHC : ActivityAllowedForGroup + ActivityRun.
  const ACTIVITY_RULES = [
    { test: /^nod(?: (?:for|to) ggts)?$/, groups: ['ItemHead'], name: 'Nod', label: 'Hocher la tête (Nod, tête)' },
    // Kiss sur soi-meme : BC ne le propose que sur certaines zones (main, bras...).
    // On essaie les zones dans l'ordre et on garde la premiere proposee par le jeu.
    { test: /^kiss(?: (?:yourself|your (?:own )?(?:hands?|arms?)))?(?: (?:for|to) ggts)?$/, groups: ['ItemHands', 'ItemArms', 'ItemBoots'], name: 'Kiss', label: 'S’embrasser (Kiss, main/bras)' },
    // v4.7.8 : « Place hand over your mouth » = activite native HandGag sur la bouche.
    { test: /^(?:place|put|clamp) (?:your |a )?hand over (?:your )?mouth$/, groups: ['ItemMouth'], name: 'HandGag', label: 'Main sur la bouche (HandGag)' },
    // v4.8.0 : activite native MasturbateHand (bloquee par le jeu si une ceinture couvre la zone).
    { test: /^masturbate(?: yourself)?(?: (?:for|to) ggts)?$/, groups: ['ItemVulva', 'ItemPenis'], name: 'MasturbateHand', label: 'Masturbate (MasturbateHand)' },
    // v4.8.2 : « Bite yourself » = activite Bite sur la bouche (« bites her lips »).
    // Lick suit le meme principe ; si le jeu ne la propose pas, retour en manuel.
    { test: /^bite(?: yourself| (?:your )?(?:mouth|lips?))?$/, groups: ['ItemMouth'], name: 'Bite', label: 'Se mordre les lèvres (Bite, bouche)' },
    { test: /^lick(?: yourself| (?:your )?(?:mouth|lips?))?$/, groups: ['ItemMouth'], name: 'Lick', label: 'Se lécher les lèvres (Lick, bouche)' },
    { test: /^tickle yourself$/, groups: ['ItemTorso', 'ItemBreast', 'ItemButt', 'ItemFeet', 'ItemBoots'], name: 'Tickle', label: 'Se chatouiller (Tickle, zones autorisées)' },
    // GGTS attend explicitement Wiggle Hips sur le pelvis. ItemButt propose aussi
    // Wiggle, mais l'action sur cette autre zone n'est pas validee par GGTS.
    { test: /^wiggle(?: (?:for|to) ggts)?$/, groups: ['ItemPelvis'], name: 'Wiggle', label: 'Remuer les hanches (Wiggle Hips, pelvis)' },
    { test: /^(?:pet yourself|pet (?:your )?head)$/, groups: ['ItemHead'], name: 'Pet', label: 'Se caresser la tête (Pet)' },
    { test: /^caress yourself$/, groups: ['ItemTorso'], name: 'Caress', label: 'Se caresser le ventre (Caress)' },
    // On sélectionne uniquement une activité réellement proposée par BC pour le groupe testé.
    { test: /^pinch yourself$/, groups: ['ItemTorso', 'ItemBreast', 'ItemButt', 'ItemArms'], name: 'Pinch', label: 'Se pincer (Pinch)' },
    { test: /^spank yourself$/, groups: ['ItemButt', 'ItemPelvis'], name: 'Spank', label: 'Se donner une fessée (Spank)' },
  ];
  const MANUAL_POSE = /^(?:put (?:your )?hands behind (?:your )?back|raise and show (?:your )?hands|on all fours|put your hands up)$/;
  // v4.7.0 : articles a/an/some acceptes, et suffixe « on your ... » ignore.
  const WEAR_RE = /^(?:wear|put on|get)\s+(?:your\s+|the\s+|a\s+|an\s+|some\s+)?(.+?)(?:\s+on\s+(?:your\s+)?[a-z ]+)?$/;
  const REMOVE_RE = /^remove\s+(?:your\s+|the\s+)?(.+)$/;

  // Classe une directive normalisée sans exécuter le jeu.
  function detectAction(question) {
    const q = normalize(question);
    // Les interactions non prises en charge restent signalées dans le panneau.
    if (/^dress with clothes$/.test(q)) return { kind: 'dress', label: 'Compléter la tenue avec des vêtements aléatoires' };
    const activity = ACTIVITY_RULES.find(rule => rule.test.test(q));
    if (activity) return { kind: 'activity', groups: activity.groups, name: activity.name, label: activity.label };
    const pose = POSE_RULES.find(rule => rule.test.test(q));
    if (pose) return { kind: 'pose', pose: pose.pose, label: pose.label };
    if (/^put (?:your )?hands behind (?:your )?back$/.test(q)) return {
      kind: 'pose', poses: ['BackCuffs', 'BackElbowTouch'],
      label: 'Placer les mains dans le dos (pose BC, essais de variantes autorisées)'
    };
    if (MANUAL_POSE.test(q)) return { kind: 'manual', label: `Posture des mains : ${question} (à faire dans le jeu)` };
    if (/^(?:wear only underwear|get in underwear)$/.test(q)) return { kind: 'underwear', label: 'Ne conserver que les sous-vêtements (couches extérieures)' };
    if (/^get (?:naked|nude)$/.test(q)) return { kind: 'naked', label: 'Retirer les vêtements puis les sous-vêtements (2 étapes)' };
    // Ordre GGTS = accessoire Futuristic Heels, et non n'importe quelles chaussures hautes.
    // La variante Shoes est un vêtement ordinaire distinct ; le GGTS demande l'objet ItemBoots.
    // v4.7.1 : « Wear futuristic heels » suit le meme chemin que « Wear high heels ».
    if (/^wear (?:the |your |some )?(?:high[- ]heels|futuristic (?:high[- ])?heels)$/.test(q)) return {
      kind: 'equipment', op: 'wear', target: 'FuturisticHeels', group: 'ItemBoots',
      label: 'Wear heels : Futuristic Heels (ItemBoots)'
    };
    // v5.0.2 : noms internes trompeurs, verifies en R134 via Asset.Description :
    //   FuturisticBra  = « Futuristic Chastity Bra »
    //   FuturisticBra2 = « Futuristic Bra »
    // Chaque ordre peut remplacer l'autre soutien-gorge Futuristic (non verrouille).
    const bra = /^wear (?:the |your |a )?futuristic (chastity )?bra$/.exec(q);
    if (bra) {
      const chastity = !!bra[1];
      return {
        kind: 'equipment', op: 'wear', group: 'ItemBreast',
        target: chastity ? 'FuturisticBra' : 'FuturisticBra2',
        replaceAllowed: ['FuturisticBra', 'FuturisticBra2'],
        label: chastity ? 'Wear chastity bra : FuturisticBra (ItemBreast)' : 'Wear bra : FuturisticBra2 (ItemBreast)'
      };
    }
    // v5.0.0 : « Restrain your legs » = Futuristic Ankle Cuffs (ItemFeet) puis mode chaine.
    if (/^restrain (?:your )?legs$/.test(q)) return {
      kind: 'equipment', op: 'restrainLegs', target: 'FuturisticAnkleCuffs', group: 'ItemFeet',
      label: 'Restrain your legs : menottes de chevilles ou de jambes + chaîne'
    };
    // v4.7.5 : ordre groupe « Wear futuristic arms, legs and ankles cuffs ».
    // Trois objets distincts, valides ensemble par GGTS (« Good slave » apres les trois).
    if (/^wear (?:the |your )?futuristic arms?,? legs? and ankles? cuffs$/.test(q)) return {
      kind: 'equipment', op: 'wearSet', target: 'FuturisticCuffsSet',
      items: [
        { name: 'FuturisticCuffs', group: 'ItemArms' },
        { name: 'FuturisticLegCuffs', group: 'ItemLegs' },
        { name: 'FuturisticAnkleCuffs', group: 'ItemFeet' },
      ],
      label: 'Futuristic Cuffs : bras, jambes et chevilles (3 objets)'
    };
    // v4.7.2 : toutes les formulations des moufles GGTS vont au traitement dedie.
    if (/^wear (?:the |your |some )?(?:futuristic )?mittens$/.test(q)) return {
      kind: 'equipment', op: 'wear', target: 'FuturisticMittens', group: 'ItemHands',
      label: 'Wear mittens : Futuristic Mittens (ItemHands)'
    };
    const wear = WEAR_RE.exec(q);
    if (wear) return { kind: 'equipment', op: 'wear', target: wear[1], label: 'Équiper : ' + wear[1] };
    const remove = REMOVE_RE.exec(q);
    if (remove) return { kind: 'equipment', op: 'remove', target: remove[1], label: 'Retirer : ' + remove[1] };
    return { kind: 'manual', label: 'Action à effectuer manuellement' };
  }

  // Vérifie que la directive concerne le profil courant.
  function actionIdentityValid(action) {
    return !!action && Object.hasOwn(PROFILE_NAMES, action.profile) &&
      sameMember(action.member, getMemberNumber()) &&
      state.lastProfile === action.profile &&
      state.lastProfileMember === action.member;
  }

  // Présente la directive dans le panneau.
  function showAction(action) {
    state.pendingAction = action;
    if (!action) ui.actionPending.textContent = 'Aucune action en attente.';
    else ui.actionPending.textContent = `${action.profile}-${action.member} : ${action.label}. ` +
      (action.kind === 'manual' ? 'Action manuelle nécessaire.' :
        action.kind === 'equipment' ? 'Clique pour vérifier les éléments et confirmer.' :
        action.kind === 'underwear' ? 'Retrait limité aux vêtements extérieurs, sans retirer le reste.' :
        action.kind === 'naked' ? 'Retrait par couches en deux étapes : vêtements puis sous-vêtements.' :
        action.kind === 'activity' ? 'Activité native reconnue (exécution expérimentale).' :
        'Posture reconnue (fonction expérimentale).');
    refresh();
  }

  // Vérifie si une posture est déjà active.
  function hasPose(player, pose) {
    return Array.isArray(player?.ActivePose) && player.ActivePose.includes(pose);
  }

  // Demande une posture compatible au moteur.
  function applyPose(action) {
    if (!canAutomate('pose')) { note('Posture bloquee : version non approuvee ou API indisponible.'); return false; }
    if (!actionIdentityValid(action)) { note('Action annulée : préfixe ou numéro incohérent.'); return false; }
    const player = window.Player;
    if (!player || typeof window.CharacterSetActivePose !== 'function' ||
        typeof window.CharacterCanChangeToPose !== 'function') {
      note('API de posture indisponible : effectue cet ordre manuellement.'); return false;
    }
    try {
      const candidates = Array.isArray(action.poses) ? action.poses : [action.pose];
      // Si déjà dans une des positions admises pour cet ordre, ne rien modifier.
      const active = candidates.find(p => p && hasPose(player, p));
      if (active) { note('Posture déjà active : ' + active); return true; }
      let chosen = null;
      for (const poseName of candidates) {
        if (!poseName) continue;
        try {
          if (window.CharacterCanChangeToPose(player, poseName) === true) {
            chosen = poseName; break;
          }
        } catch (_) { /* pose non exposée par cette version BC */ }
      }
      if (!chosen) {
        note(`Aucune pose compatible disponible pour « ${action.label} ». Utilise le menu natif de BC.`);
        return false;
      }
      window.CharacterSetActivePose(player, chosen);
      if (typeof window.ChatRoomCharacterUpdate === 'function') window.ChatRoomCharacterUpdate(player);
      setTimeout(() => {
        if (hasPose(window.Player, chosen)) note('Posture appliquée : ' + chosen + ' ; validation GGTS à confirmer.');
        else note('Posture demandée, mais non confirmée dans le jeu : vérifie manuellement.');
      }, 450);
      return true;
    } catch (error) { console.error("[GGTS assistant] Exception", error?.stack || error);
      note('Échec changement de posture : ' + (error?.message || String(error)));
      return false;
    }
  }

  // Le GGTS valide les activites natives, pas une phrase RP imitant l'activite.
  // Ne lance une activite que si elle est proposee par le jeu pour soi-même.
  // Contrôle et traite les activités prises en charge.
  function applyActivity(action) {
    if (!canAutomate('activity')) { note('Activite bloquee : version non approuvee ou API absente.'); return false; }
    if (!actionIdentityValid(action)) { note('Activite annulee : profil ou numero GGTS incoherent.'); return false; }
    // v4.7.0 : suppression du verrou « Nod / Pet uniquement » qui bloquait
    // Kiss, Tickle, Spank, Caress, Pinch et Wiggle.
    const player = window.Player;
    const allowedGroups = ['ItemHead', 'ItemTorso', 'ItemBreast', 'ItemButt', 'ItemPelvis',
      'ItemArms', 'ItemHands', 'ItemFeet', 'ItemBoots', 'ItemMouth', 'ItemVulva', 'ItemPenis'];
    if (!player || !Array.isArray(action.groups) ||
        !action.groups.length || action.groups.some(g => !allowedGroups.includes(g)) ||
        !['Nod', 'Kiss', 'Bite', 'Lick', 'HandGag', 'MasturbateHand', 'Tickle', 'Wiggle', 'Pet', 'Caress', 'Pinch', 'Spank'].includes(action.name)) {
      note('Activite non autorisee par ce module.'); return false;
    }
    try {
      if (window.ActivityAllowed() !== true) {
        note('Les activites ne sont pas autorisees dans cette room.'); return false;
      }
      if (typeof window.ServerChatRoomGetAllowItem === 'function' &&
          window.ServerChatRoomGetAllowItem(player, player) === false) {
        note('Permission refusee pour cette activite.'); return false;
      }
      const previousFocus = player.FocusGroup;
      try {
        // Le GGTS attend une activite du moteur, pas un texte RP. On ne choisit
        // que parmi les zones officiellement proposées dans cette session.
        const tried = [];
        for (const groupName of action.groups) {
          const group = window.AssetGroupGet(player.AssetFamily, groupName);
          if (!group || group.Name !== groupName) continue;
          player.FocusGroup = group;
          const allowed = window.ActivityAllowedForGroup(player, group.Name, true);
          if (!Array.isArray(allowed)) continue;
          const nativeActivity = allowed.find(a => a && a.Activity?.Name === action.name &&
            a.Blocked !== 'blocked' && a.Blocked !== 'unavail');
          if (!nativeActivity) { tried.push(groupName); continue; }
          // Acteur, cible, groupe, descripteur natif, publication du message.
          // L'approbation de version (canAutomate) remplace l'ancien test « R134 + ItemHead ».
          window.ActivityRun(player, player, group, nativeActivity, true);
          console.info('[GGTS assistant] ActivityRun', action.name, group.Name);
          note(`${action.label} : ${group.Name}, activite envoyee (validation GGTS a verifier).`);
          return true;
        }
        note(`Activite ${action.name} non proposée par le jeu sur ${tried.join(', ') || 'ces zones'} ` +
          '(posture, entraves ou préférences) : action manuelle.');
        return false;
      } finally {
        player.FocusGroup = previousFocus ?? null;
      }
    } catch (error) { console.error("[GGTS assistant] Exception", error?.stack || error);
      note('Echec activite : ' + (error?.message || String(error)));
      return false;
    }
  }

  // Normalise un nom d’objet pour comparaison.
  function normalizeItem(s) {
    return normalize(s).replace(/^(?:ggts\s+)/, '').replace(/[^a-z0-9]/g, '');
  }

  // Recherche les objets correspondants dans l’inventaire.
  function candidateAssets(target) {
    const player = window.Player;
    if (!player || !Array.isArray(player.Inventory)) return [];
    const sought = normalizeItem(target);
    // Pas de correspondance approximative : une equivalence partielle pourrait
    // equiper le mauvais objet. On limite le catalogue aux biens du personnage.
    if (!sought) return [];
    const pool = player.Inventory.filter(entry => {
      const asset = entry?.Asset;
      return !!asset?.Name && !!asset?.Group?.Name && (String(asset.Group.Name).startsWith('Item') ||
        ['Shoes','Cloth','ClothLower','Bra','Panties','Socks'].includes(asset.Group.Name));
    });
    const names = entry => [entry.Asset.Name, entry.Name, entry.Asset.Description]
      .filter(n => typeof n === 'string').map(normalizeItem);
    // 1) Correspondance exacte (nom interne ou description).
    const exact = pool.filter(entry => names(entry).includes(sought));
    if (exact.length) return exact;
    // 2) Ordres GGTS = materiel « Futuristic » : « chastity belt » -> FuturisticChastityBelt.
    const futuristic = pool.filter(entry => normalizeItem(entry.Asset.Name) === 'futuristic' + sought);
    if (futuristic.length) return futuristic;
    // 3) Nom interne se terminant par le terme demande (au moins 5 lettres).
    //    Retenu seulement si le resultat est unique (verifie dans applyEquipment).
    if (sought.length < 5) return [];
    const ending = pool.filter(entry => normalizeItem(entry.Asset.Name).endsWith(sought));
    if (ending.length) return ending;
    // 4) v4.7.6 : tous les mots demandes presents, dans l'ordre, dans le nom interne
    //    decoupe en mots (« futuristic ball gag » -> FuturisticHarnessBallGag).
    //    Si plusieurs objets differents conviennent, on garde le nom le plus court.
    const words = normalize(target).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(Boolean);
    if (words.length < 2) return [];
    const splitName = name => String(name).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const inOrder = list => { let i = 0; for (const w of list) if (w === words[i]) i++; return i === words.length; };
    const byWords = pool.filter(entry => inOrder(splitName(entry.Asset.Name)));
    if (!byWords.length) return [];
    const shortest = Math.min(...byWords.map(e => e.Asset.Name.length));
    return byWords.filter(e => e.Asset.Name.length === shortest);
  }

  // Futuristic Mittens (ItemHands) : deux étapes, équiper puis régler le mode
  // non contraignant (« Gloves »/relax, mains libres). On n'invente pas de mode
  // si les options de l'asset ne sont pas exposées dans la version de BC.
  // Identifie l’objet porté sur les mains.
  function wornHandsItem(player) {
    return player?.Appearance?.find(e => e?.Asset?.Group?.Name === 'ItemHands') || null;
  }
  // Vérifie les indicateurs de verrouillage.
  function isLockedItem(item) {
    const prop = item?.Property || {};
    return !!(prop.LockedBy || prop.LockedByMemberNumber || prop.LockMemberNumber ||
      (Array.isArray(prop.Effect) && prop.Effect.includes('Lock')));
  }
  // Préparation prudente d'une zone : si un vêtement empêche le port d'un objet,
  // retirer uniquement les vêtements dont les données *portées* indiquent
  // explicitement le blocage de l'emplacement visé. Jamais de retrait silencieux.
  // Les contraintes Item* ou objets verrouillés ne sont JAMAIS retirés ici.
  const CLOTHING_GROUPS = new Set([
    'Cloth', 'ClothLower', 'Suit', 'SuitLower', 'Bra', 'Panties',
    'Shoes', 'Socks', 'Gloves', 'Hat', 'Mask', 'Corset', 'Glasses',
  ]);
  // Identifie les vêtements.
  function isClothing(item) {
    const group = item?.Asset?.Group;
    return !!group && (group.Clothing === true || CLOTHING_GROUPS.has(group.Name));
  }
  // Recherche les vêtements susceptibles de bloquer un objet.
  function blockingClothes(player, targetAsset) {
    const groupName = targetAsset?.Group?.Name;
    if (!groupName || !Array.isArray(player?.Appearance)) return [];
    return player.Appearance.filter(item => {
      if (!isClothing(item)) return false;
      const wornAsset = item.Asset;
      const blocks = [wornAsset?.Block, item.Property?.Block].filter(Array.isArray);
      // Également un vêtement déjà porté sur le même emplacement.
      return wornAsset?.Group?.Name === groupName ||
        blocks.some(list => list.includes(groupName));
    });
  }
  // Contrôle les obstacles vestimentaires.
  function ensureClothingClear(player, targetAsset) {
    if (typeof window.InventoryAllow !== 'function') return false;
    if (window.InventoryAllow(player, targetAsset) === true) return true;
    const blockers = blockingClothes(player, targetAsset);
    if (!blockers.length) {
      // v4.7.7 : nommer les entraves qui recouvrent l'emplacement (casque > masque > baillon...).
      // Elles ne sont JAMAIS retirees automatiquement.
      const group = targetAsset?.Group?.Name;
      const covering = (player.Appearance || []).filter(item => !isClothing(item) &&
        [item?.Asset?.Block, item?.Property?.Block].some(list => Array.isArray(list) && list.includes(group)))
        .map(item => `${item.Asset.Name} (${item.Asset.Group.Name}${isLockedItem(item) ? ', verrouillé' : ''})`);
      note(covering.length
        ? `Impossible d'équiper ${targetAsset.Name} : ${group} est recouvert par ${covering.join(', ')}. Retire-le dans le jeu, puis relance.`
        : `Impossible d'équiper ${targetAsset.Name} : aucune couche bloquante identifiable. Vérifie manuellement les règles, prérequis et contraintes.`);
      return false;
    }
    if (blockers.length > 4 || blockers.some(isLockedItem)) {
      note('Tenue bloquante trop complexe ou verrouillée : aucune suppression effectuée.');
      return false;
    }
    if (typeof window.InventoryRemove !== 'function') {
      note('Retrait de vêtements indisponible dans cette version : termine manuellement.');
      return false;
    }
    // L'utilisateur a demandé un retrait automatique des vêtements bloquants.
    // La confirmation de l'opération globale d'équipement est déjà demandée
    // dans applyEquipment / applyFuturisticMittens. Ne pas demander une 2e fois.
    const names = blockers.map(item => `${item.Asset.Name} (${item.Asset.Group.Name})`);
    note(`Vêtements bloquants détectés pour ${targetAsset.Name} : ${names.join(', ')}. Retrait automatique des éléments autorisés.`);
    let removed = 0;
    try {
      for (const candidate of blockers) {
        if (window.InventoryAllow(player, targetAsset) === true) break;
        // Vérifier à nouveau l'état réel juste avant chaque retrait.
        const groupName = candidate.Asset.Group.Name;
        const actual = player.Appearance.find(e => e?.Asset?.Group?.Name === groupName);
        if (!actual || actual.Asset.Name !== candidate.Asset.Name ||
            !isClothing(actual) || isLockedItem(actual) ||
            !blockingClothes(player, targetAsset).includes(actual)) {
          note('La tenue a changé ou un verrou est détecté : retrait interrompu.');
          break;
        }
        window.InventoryRemove(player, groupName);
        if (player.Appearance.some(e => e?.Asset?.Group?.Name === groupName &&
            e?.Asset?.Name === candidate.Asset.Name)) {
          note(`Retrait de ${candidate.Asset.Name} non confirmé : arrêt.`);
          break;
        }
        removed++;
      }
    } catch (error) { console.error("[GGTS assistant] Exception", error?.stack || error);
      note('Retrait interrompu : ' + (error?.message || String(error)));
    } finally {
      if (removed && typeof window.ChatRoomCharacterUpdate === 'function') {
        window.ChatRoomCharacterUpdate(player);
      }
    }
    if (window.InventoryAllow(player, targetAsset) !== true) {
      note(`Après ${removed} retrait(s), ${targetAsset.Name} reste inaccessible : intervention manuelle requise.`);
      return false;
    }
    note(removed ? `${removed} vêtement(s) retiré(s), emplacement disponible.` : 'Emplacement disponible.');
    return true;
  }

  // Reproduit la fonction de déshabillage par couches (« Strip clothes »),
  // mais uniquement pour les vêtements extérieurs. Ne sélectionne PAS le
  // déshabillage complet, qui supprimerait aussi les sous-vêtements.
  // Ne simule pas de clic dans l'interface : utilise les API d'inventaire
  // natives, avec contrôle d'identité, de version, de verrouillage et d'état.
  const OUTER_CLOTHING_GROUPS = Object.freeze(['Cloth', 'ClothLower', 'Suit', 'SuitLower']);
  // Gestion existante des couches de vêtements.
  function stripToUnderwear(action) {
    if (!actionIdentityValid(action) || !canAutomate('equipment')) {
      note('Tenue : session GGTS, version ou API non valide.'); return false;
    }
    const player = window.Player;
    if (!player || !Array.isArray(player.Appearance) ||
        typeof window.InventoryRemove !== 'function') {
      note('API de retrait indisponible : utilise le bouton de déshabillage du jeu.');
      return false;
    }
    const worn = OUTER_CLOTHING_GROUPS.map(group =>
      player.Appearance.find(item => item?.Asset?.Group?.Name === group)).filter(Boolean);
    if (worn.some(isLockedItem)) {
      note('Un vêtement extérieur est verrouillé : aucun retrait automatique, action manuelle.');
      return false;
    }
    if (!worn.length) {
      note('Aucune couche extérieure à retirer ; sous-vêtements conservés.');
      return true;
    }
    let removed = 0;
    try {
      for (const previous of worn) {
        if (!actionIdentityValid(action)) break;
        const group = previous.Asset.Group.Name;
        const current = player.Appearance.find(item => item?.Asset?.Group?.Name === group);
        if (!current || current.Asset.Name !== previous.Asset.Name || isLockedItem(current)) {
          note('La tenue a changé en cours d’action : arrêt par précaution.'); break;
        }
        window.InventoryRemove(player, group);
        if (player.Appearance.some(item => item?.Asset?.Group?.Name === group &&
            item?.Asset?.Name === previous.Asset.Name)) {
          note(`Retrait non confirmé (${group}) : arrêt.`); break;
        }
        removed++;
      }
      if (removed && typeof window.ChatRoomCharacterUpdate === 'function') {
        window.ChatRoomCharacterUpdate(player);
      }
    } catch (error) { console.error("[GGTS assistant] Exception", error?.stack || error);
      note(`Retrait des vêtements interrompu : ${error?.message || String(error)}`);
      return false;
    }
    const remaining = OUTER_CLOTHING_GROUPS.filter(group =>
      player.Appearance.some(item => item?.Asset?.Group?.Name === group));
    if (remaining.length) {
      note(`${removed} vêtement(s) retiré(s), mais ${remaining.join(', ')} reste(nt) : vérifie manuellement.`);
      return false;
    }
    note(`${removed} vêtement(s) extérieur(s) retiré(s). Sous-vêtements et contraintes conservés ; validation GGTS à confirmer.`);
    return true;
  }

  // GGTS « Get naked » : deux niveaux comme le bouton du jeu.
  // 1) habillee => sous-vetements ; 2) sous-vetements => nue.
  // Les accessoires et les contraintes Item* ne sont JAMAIS retires ici.
  const INNER_CLOTHING_GROUPS = Object.freeze(['Bra', 'Panties']);
  // Gestion existante du retrait par couches.
  function stripToNaked(action) {
    if (!actionIdentityValid(action) || !canAutomate('equipment')) {
      note('Get naked : session, version ou API non valide.'); return false;
    }
    const player = window.Player;
    if (!player || !Array.isArray(player.Appearance) ||
        typeof window.InventoryRemove !== 'function') {
      note('Get naked : inventaire indisponible. Utilise le bouton du jeu.'); return false;
    }
    // Verifier toutes les couches AVANT de commencer : eviter de laisser
    // une tenue partiellement retiree si la seconde couche est verrouillee.
    const layers = [OUTER_CLOTHING_GROUPS, INNER_CLOTHING_GROUPS];
    const complete = layers.flatMap(groups => groups.map(group =>
      player.Appearance.find(item => item?.Asset?.Group?.Name === group)).filter(Boolean));
    if (complete.some(isLockedItem)) {
      note('Get naked : un vêtement est verrouillé. Aucune couche retirée.');
      return false;
    }
    if (!complete.length) {
      note('Get naked : aucune couche vestimentaire à retirer (sous réserve des accessoires).');
      return true;
    }
    let removed = 0;
    try {
      for (let layer = 0; layer < layers.length; layer++) {
        if (!actionIdentityValid(action) || !canAutomate('equipment')) return false;
        // Chaque couche est traitee et synchronisee separement, comme deux
        // activations successives du bouton de deshabillage du jeu.
        const worn = layers[layer].map(group => player.Appearance.find(item =>
          item?.Asset?.Group?.Name === group)).filter(Boolean);
        if (!worn.length) continue;
        if (worn.some(isLockedItem)) {
          note('Get naked : nouvelle contrainte détectée. Arrêt sans contournement.');
          return false;
        }
        for (const previous of worn) {
          const group = previous.Asset.Group.Name;
          const current = player.Appearance.find(item => item?.Asset?.Group?.Name === group);
          if (!actionIdentityValid(action) || current !== previous || isLockedItem(current)) {
            note('Get naked : tenue ou session modifiée, retrait interrompu.');
            return false;
          }
          window.InventoryRemove(player, group);
          if (player.Appearance.some(item => item?.Asset?.Group?.Name === group)) {
            note(`Get naked : retrait non confirmé sur ${group}.`);
            return false;
          }
          removed++;
        }
        if (typeof window.ChatRoomCharacterUpdate === 'function') {
          window.ChatRoomCharacterUpdate(player);
        }
      }
    } catch (error) { console.error("[GGTS assistant] Exception", error?.stack || error);
      note('Get naked : retrait interrompu : ' + (error?.message || String(error)));
      return false;
    }
    const remaining = [...OUTER_CLOTHING_GROUPS, ...INNER_CLOTHING_GROUPS].filter(group =>
      player.Appearance.some(item => item?.Asset?.Group?.Name === group));
    if (remaining.length) {
      note(`Get naked : ${remaining.join(', ')} encore portés. Termine manuellement.`);
      return false;
    }
    note(`Get naked : ${removed} vêtement(s) retiré(s) en 2 couches maximum ; accessoires non touchés. À confirmer par GGTS.`);
    return true;
  }

  // Lit les options de l’objet.
  function futuristicMittensOptions(asset) {
    // v4.7.2 : TypedItemDataLookup est un INDEX (objet) cle « Groupe+Asset »,
    // pas une fonction. L'ancien test typeof === 'function' ne trouvait jamais
    // les modes, donc le passage en mode mains libres n'etait jamais tente.
    let data = null;
    try {
      const lookup = window.TypedItemDataLookup;
      const key = `${asset?.Group?.Name}${asset?.Name}`;
      if (typeof lookup === 'function') data = lookup(asset);
      else if (lookup && typeof lookup === 'object') data = lookup[key] || null;
    } catch (_) { /* Certaines versions n'exposent pas cet index. */ }
    const arrays = [data?.options, data?.Options,
      data?.config?.Options, data?.config?.options,
      asset?.ArchetypeConfig?.Options, asset?.ArchetypeConfig?.options];
    const raw = arrays.find(Array.isArray) || [];
    return raw.filter(o => o && typeof o.Name === 'string').map(o => o.Name);
  }
  // Gestion existante de cet équipement.
  function applyFuturisticMittens(action) {
    if (!canAutomate('equipment') || !actionIdentityValid(action)) {
      note('Futuristic Mittens : version, API ou identité non valide.'); return false;
    }
    const player = window.Player;
    if (!player || !Array.isArray(player.Inventory) || !Array.isArray(player.Appearance)) {
      note('Futuristic Mittens : inventaire indisponible.'); return false;
    }
    const exact = player.Inventory.filter(e =>
      e?.Asset?.Name === 'FuturisticMittens' && e?.Asset?.Group?.Name === 'ItemHands');
    const current = wornHandsItem(player);
    if (exact.length !== 1 && current?.Asset?.Name !== 'FuturisticMittens') {
      note('Futuristic Mittens non trouvées dans ton inventaire ; intervention manuelle.'); return false;
    }
    if (current && isLockedItem(current)) {
      note('ItemHands verrouillé : pas de changement automatique.'); return false;
    }
    // v4.7.2 : InventoryWear remplacait silencieusement une autre entrave des mains.
    // Meme regle que pour ItemBoots : on ne remplace jamais un objet deja porte.
    if (current && current.Asset?.Name !== 'FuturisticMittens') {
      note(`ItemHands occupé par ${current.Asset?.Name || 'un objet'} : retrait/remplacement manuel requis.`);
      return false;
    }
    const asset = current?.Asset?.Name === 'FuturisticMittens' ? current.Asset : exact[0].Asset;
    const equipped = current?.Asset?.Name === 'FuturisticMittens';
    // On peut proposer de libérer l'emplacement, mais jamais avant la
    // confirmation de l'opération globale ci-dessous.
    const modes = futuristicMittensOptions(asset);
    // « Gloves » correspond aux mains libres dans les modèles Futuristic
    // documentés. Vérification stricte contre les noms de mode de l'asset.
    const relaxed = ['Gloves', 'Relax', 'Relaxed', 'HandsFree']
      .find(name => modes.includes(name)) || null;
    const changingMode = relaxed && typeof window.TypedItemSetOptionByName === 'function';
    const details = changingMode
      ? ` et passer au mode « ${relaxed} » (mains libres)`
      : ' ; configuration « relax / hands free » ensuite manuellement (mode non vérifié)';
    if (!confirmEquip(`GGTS : ${equipped ? 'configurer' : 'équiper'} les Futuristic Mittens${details} ?`)) return false;
    try {
      if (!equipped && !ensureClothingClear(player, asset)) return false;
      if (!equipped) window.InventoryWear(player, 'FuturisticMittens', 'ItemHands');
      const afterWear = wornHandsItem(player);
      if (afterWear?.Asset?.Name !== 'FuturisticMittens') {
        note('Pose non confirmée dans l’inventaire : contrôle manuel nécessaire.'); return false;
      }
      if (changingMode) {
        // Ne pas substituer directement Property.Type : l'API native contrôle
        // l'état et émet les messages correspondants.
        // v4.7.2 : les versions recentes de BC stockent le mode dans
        // Property.TypeRecord et non plus Property.Type : l'ancien controle
        // signalait un echec meme quand le mode etait bien applique.
        // La fonction native renvoie un message d'erreur, ou rien si tout va bien.
        // v4.7.3 : mode actuel lu dans TypeRecord.typed (index dans la liste des
        // options : 0 = Mittens, 1 = Gloves en R134), avec repli sur l'ancien Type.
        const modeOf = item => {
          const prop = item?.Property || {};
          if (typeof prop.Type === 'string' && prop.Type) return prop.Type;
          const index = Number(prop.TypeRecord?.typed ?? 0);
          return Number.isInteger(index) ? (modes[index] ?? null) : null;
        };
        const before = modeOf(wornHandsItem(player));
        if (before === relaxed) {
          note(`Futuristic Mittens déjà portées en mode ${relaxed} : rien à changer.`);
          return true;
        }
        const error = window.TypedItemSetOptionByName(player, 'ItemHands', relaxed);
        if (typeof error === 'string' && error) {
          note(`Mittens équipées ; le jeu refuse le mode ${relaxed} : ${error}`);
          if (typeof window.ChatRoomCharacterUpdate === 'function') window.ChatRoomCharacterUpdate(player);
          return false;
        }
        const after = modeOf(wornHandsItem(player));
        if (after !== relaxed) {
          note(`Mittens équipées ; mode ${relaxed} non confirmé (mode lu : ${after ?? 'inconnu'}). Vérifie manuellement.`);
          if (typeof window.ChatRoomCharacterUpdate === 'function') window.ChatRoomCharacterUpdate(player);
          return false;
        }
        note(`Futuristic Mittens : mode ${relaxed} appliqué. Validation GGTS à confirmer.`);
      } else {
        note('Futuristic Mittens équipées. Sélectionne « relax / hands free » dans les options du jeu.');
      }
      if (typeof window.ChatRoomCharacterUpdate === 'function') window.ChatRoomCharacterUpdate(player);
      return true;
    } catch (error) { console.error("[GGTS assistant] Exception", error?.stack || error);
      note('Futuristic Mittens : ' + (error?.message || String(error)) + ' — termine dans le jeu.');
      return false;
    }
  }

  // Ordre GGTS « Wear high heels. » = Futuristic Heels dans ItemBoots.
  // Il existe également une variante en Shoes, mais on ne l'utilise pas à
  // l'aveugle : le GGTS pourrait ne pas accepter ce simple vêtement.
  // Gestion existante des chaussures spécifiques.
  function applyGGTSSpecificHeels(action) {
    if (!canAutomate('equipment') || !actionIdentityValid(action)) {
      note('Futuristic Heels : identité, version BC ou API non valide.'); return false;
    }
    const player = window.Player;
    if (!player || !Array.isArray(player.Inventory) || !Array.isArray(player.Appearance)) {
      note('Futuristic Heels : inventaire indisponible.'); return false;
    }
    const group = 'ItemBoots';
    const assetName = 'FuturisticHeels';
    const worn = player.Appearance.find(e => e?.Asset?.Group?.Name === group);
    if (worn?.Asset?.Name === assetName) {
      note('Futuristic Heels déjà portées sur ItemBoots. Vérifie la validation GGTS.');
      return true;
    }
    // v4.8.1 : la variante FuturisticHeels2 n'est pas acceptee par GGTS (l'ordre revient).
    // Seule exception au non-remplacement : une variante Futuristic Heels non verrouillee,
    // remplacee apres confirmation. Toute autre contrainte sur ItemBoots reste manuelle.
    const replaceVariant = !!worn && /^FuturisticHeels\d+$/.test(worn.Asset?.Name || '') && !isLockedItem(worn);
    if (worn && !replaceVariant) {
      note(`ItemBoots occupé par ${worn.Asset?.Name || 'un objet'} : retrait/remplacement manuel requis.`);
      return false;
    }
    const matches = player.Inventory.filter(e =>
      e?.Asset?.Name === assetName && e?.Asset?.Group?.Name === group);
    if (matches.length !== 1) {
      note('Futuristic Heels (ItemBoots) non trouvées de façon unique. ' +
        'Vérifie ton inventaire ; la variante Shoes n’est pas utilisée.');
      return false;
    }
    if (typeof window.InventoryWear !== 'function' ||
        typeof window.InventoryAllow !== 'function' ||
        (replaceVariant && typeof window.InventoryRemove !== 'function')) {
      note('Futuristic Heels : API InventoryWear/InventoryAllow/InventoryRemove indisponible.');
      return false;
    }
    if (!confirmEquip(replaceVariant
      ? `GGTS « Wear heels » : remplacer ${worn.Asset.Name} par FuturisticHeels sur ItemBoots ?`
      : 'GGTS « Wear heels » : équiper Futuristic Heels sur ItemBoots ?')) return false;
    try {
      if (replaceVariant) {
        window.InventoryRemove(player, group);
        if (player.Appearance.some(e => e?.Asset?.Group?.Name === group)) {
          note(`Retrait de ${worn.Asset.Name} refusé par le jeu : remplacement manuel.`); return false;
        }
      }
      if (!ensureClothingClear(player, matches[0].Asset)) return false;
      window.InventoryWear(player, assetName, group);
      const after = player.Appearance.find(e => e?.Asset?.Group?.Name === group);
      if (after?.Asset?.Name !== assetName) {
        note('Futuristic Heels : équipement non confirmé. Termine manuellement.');
        return false;
      }
      if (typeof window.ChatRoomCharacterUpdate === 'function') window.ChatRoomCharacterUpdate(player);
      note('Futuristic Heels équipées sur ItemBoots ; validation GGTS à confirmer.');
      return true;
    } catch (error) { console.error("[GGTS assistant] Exception", error?.stack || error);
      note('Futuristic Heels : ' + (error?.message || String(error)));
      return false;
    }
  }

  // v5.0.0 : mode actuel d'un objet a options (TypeRecord.typed = index), repli sur Type.
  function typedModeOf(item, modes) {
    const prop = item?.Property || {};
    if (typeof prop.Type === 'string' && prop.Type) return prop.Type;
    const index = Number(prop.TypeRecord?.typed ?? 0);
    return Number.isInteger(index) ? (modes[index] ?? null) : null;
  }

  // v5.0.0 : « Restrain your legs ». Pose les Futuristic Ankle Cuffs si besoin,
  // puis choisit le mode chaine. Les noms de modes sont lus dans le jeu : si aucun
  // ne correspond a une chaine, le panneau liste les modes disponibles.
  const ANKLE_CHAIN_MODES = ['Chained', 'Chain', 'Closed', 'Linked', 'Bound'];
  // v5.1.0 : GGTS valide « Restrain your legs » avec les menottes de chevilles OU de
  // jambes enchainees. Ordre de preference quand rien n'est porte : chevilles puis jambes.
  const LEG_RESTRAINTS = [
    { name: 'FuturisticAnkleCuffs', group: 'ItemFeet', label: 'Futuristic Ankle Cuffs' },
    { name: 'FuturisticLegCuffs', group: 'ItemLegs', label: 'Futuristic Leg Cuffs' },
  ];
  function applyRestrainLegs(action) {
    const player = window.Player;
    if (!Array.isArray(player?.Inventory) || !Array.isArray(player?.Appearance)) {
      note('Restrain your legs : inventaire indisponible.'); return false;
    }
    if (typeof window.TypedItemSetOptionByName !== 'function') {
      note('Restrain your legs : API de mode indisponible.'); return false;
    }
    const wornOf = t => player.Appearance.find(e => e?.Asset?.Group?.Name === t.group);
    const info = LEG_RESTRAINTS.map(t => {
      const worn = wornOf(t);
      const own = worn?.Asset?.Name === t.name;
      const owned = player.Inventory.find(e => e?.Asset?.Name === t.name && e?.Asset?.Group?.Name === t.group);
      const asset = own ? worn.Asset : owned?.Asset;
      const modes = asset ? futuristicMittensOptions(asset) : [];
      const chain = ANKLE_CHAIN_MODES.find(m => modes.includes(m)) || null;
      return { ...t, worn, own, asset, modes, chain,
        chained: own && !!chain && typedModeOf(worn, modes) === chain,
        free: !worn };
    });
    // 1) Deja enchaine : rien a faire.
    const done = info.find(t => t.chained);
    if (done) { note(`${done.label} déjà enchaînées (mode ${done.chain}). Vérifie la validation GGTS.`); return true; }
    // 2) Une paire deja portee et non verrouillee : on l'enchaine. 3) Sinon on en pose une.
    const target = info.find(t => t.own && !isLockedItem(t.worn) && t.chain) ||
      info.find(t => t.free && t.asset && t.chain);
    if (!target) {
      const why = info.map(t => `${t.label} : ` +
        (t.own ? (isLockedItem(t.worn) ? 'verrouillées' : `aucun mode chaîne (${t.modes.join(', ') || 'modes non lus'})`)
          : t.worn ? `emplacement occupé par ${t.worn.Asset?.Name}`
          : !t.asset ? 'absentes de l’inventaire' : `aucun mode chaîne (${t.modes.join(', ') || 'modes non lus'})`)).join(' ; ');
      note(`Restrain your legs : action manuelle. ${why}.`);
      return false;
    }
    if (!confirmEquip(`GGTS « Restrain your legs » : ${target.own ? '' : `équiper les ${target.label} puis `}passer en mode ${target.chain} ?`)) return false;
    try {
      let worn = target.worn;
      if (!target.own) {
        if (!ensureClothingClear(player, target.asset)) return false;
        window.InventoryWear(player, target.name, target.group);
        worn = player.Appearance.find(e => e?.Asset?.Group?.Name === target.group && e.Asset.Name === target.name);
        if (!worn) { note(`${target.label} : pose non confirmée.`); return false; }
      }
      const error = window.TypedItemSetOptionByName(player, target.group, target.chain);
      if (typeof error === 'string' && error) { note(`Le jeu refuse le mode ${target.chain} : ${error}`); return false; }
      const after = typedModeOf(player.Appearance.find(e => e?.Asset?.Group?.Name === target.group), target.modes);
      if (after !== target.chain) {
        note(`Mode ${target.chain} non confirmé (mode lu : ${after ?? 'inconnu'}). Vérifie manuellement.`); return false;
      }
      note(`${target.label} enchaînées (mode ${target.chain}). Validation GGTS à confirmer.`);
      return true;
    } catch (error) { console.error('[GGTS assistant] Exception', error?.stack || error);
      note('Restrain your legs : ' + (error?.message || String(error))); return false;
    } finally {
      if (typeof window.ChatRoomCharacterUpdate === 'function') window.ChatRoomCharacterUpdate(player);
    }
  }

  // v4.7.5 : equipe un ensemble d'objets nommes exactement (nom + emplacement).
  // Tout est verifie AVANT de commencer ; un objet deja porte est saute ;
  // un emplacement occupe par autre chose ou verrouille bloque tout l'ensemble.
  function applyEquipmentSet(action) {
    const player = window.Player;
    if (!Array.isArray(player?.Inventory) || !Array.isArray(action.items)) {
      note('Ensemble : inventaire indisponible.'); return false;
    }
    const todo = [];
    for (const { name, group } of action.items) {
      const worn = player.Appearance.find(e => e?.Asset?.Group?.Name === group);
      if (worn?.Asset?.Name === name) continue;
      if (worn) {
        note(`${group} occupé par ${worn.Asset?.Name || 'un objet'}${isLockedItem(worn) ? ' (verrouillé)' : ''} : ensemble en action manuelle.`);
        return false;
      }
      const owned = player.Inventory.find(e => e?.Asset?.Name === name && e?.Asset?.Group?.Name === group);
      if (!owned) { note(`${name} (${group}) absent de ton inventaire : ensemble en action manuelle.`); return false; }
      todo.push(owned.Asset);
    }
    if (!todo.length) { note('Ensemble déjà porté en entier. Vérifie la validation GGTS.'); return true; }
    if (!confirmEquip(`GGTS : équiper ${todo.map(a => `${a.Name} (${a.Group.Name})`).join(', ')} ?`)) return false;
    let done = 0;
    try {
      for (const asset of todo) {
        if (!actionIdentityValid(action)) { note('Ensemble : session GGTS modifiée, arrêt.'); break; }
        if (!ensureClothingClear(player, asset)) break;
        window.InventoryWear(player, asset.Name, asset.Group.Name);
        if (!player.Appearance.some(e => e?.Asset?.Group?.Name === asset.Group.Name && e.Asset.Name === asset.Name)) {
          note(`${asset.Name} non confirmé sur ${asset.Group.Name} : arrêt.`); break;
        }
        done++;
      }
    } catch (error) { console.error('[GGTS assistant] Exception', error?.stack || error);
      note('Ensemble interrompu : ' + (error?.message || String(error)));
    } finally {
      if (done && typeof window.ChatRoomCharacterUpdate === 'function') window.ChatRoomCharacterUpdate(player);
    }
    if (done !== todo.length) {
      note(`Ensemble : ${done}/${todo.length} objet(s) équipé(s). Termine manuellement.`); return false;
    }
    note(`Ensemble : ${done} objet(s) équipé(s). Validation GGTS à confirmer.`);
    return true;
  }

  // v4.7.9 : retrait manuel (bouton) de l'equipement Futuristic porte, couche par couche.
  // A chaque tour : on retire un objet Futuristic non verrouille qu'aucun autre objet
  // porte ne recouvre (Block). L'ordre ci-dessous ne sert qu'a departager, de
  // l'exterieur vers l'interieur. Un objet verrouille, et tout ce qu'il recouvre, reste.
  const FUTURISTIC_REMOVE_ORDER = [
    'ItemHood', 'ItemHead', 'ItemMouth3', 'ItemMouth2', 'ItemMouth', 'ItemEars',
    'ItemHands', 'ItemArms', 'ItemNeck', 'ItemTorso2', 'ItemTorso', 'ItemBreast',
    'ItemPelvis', 'ItemBoots', 'ItemFeet', 'ItemLegs',
  ];
  const isFuturistic = item => /^Futuristic/.test(item?.Asset?.Name || '') &&
    String(item?.Asset?.Group?.Name || '').startsWith('Item');
  function coveredBy(player, item) {
    const group = item.Asset.Group.Name;
    return player.Appearance.filter(other => other !== item &&
      [other?.Asset?.Block, other?.Property?.Block].some(l => Array.isArray(l) && l.includes(group)));
  }
  function removeFuturisticGear() {
    if (!canAutomate('equipment') || typeof window.InventoryRemove !== 'function') {
      note('Retrait Futuristic : version non approuvée ou API de retrait absente.'); return;
    }
    const player = window.Player;
    if (!Array.isArray(player?.Appearance)) { note('Retrait Futuristic : apparence indisponible.'); return; }
    const worn = player.Appearance.filter(isFuturistic);
    if (!worn.length) { note('Aucun équipement Futuristic porté.'); return; }
    const rank = g => { const i = FUTURISTIC_REMOVE_ORDER.indexOf(g); return i < 0 ? 99 : i; };
    const list = worn.slice().sort((a, b) => rank(a.Asset.Group.Name) - rank(b.Asset.Group.Name))
      .map(i => `${i.Asset.Name} (${i.Asset.Group.Name}${isLockedItem(i) ? ', verrouillé : conservé' : ''})`);
    // v5.1.1 : plus de confirmation, le clic sur le bouton suffit. La liste reste en console.
    console.info('[GGTS assistant] Retrait Futuristic demandé', list);
    const removed = [];
    try {
      for (let guard = 0; guard < 40; guard++) {
        const next = player.Appearance.filter(isFuturistic)
          .filter(i => !isLockedItem(i) && coveredBy(player, i).length === 0)
          .sort((a, b) => rank(a.Asset.Group.Name) - rank(b.Asset.Group.Name))[0];
        if (!next) break;
        const group = next.Asset.Group.Name, name = next.Asset.Name;
        window.InventoryRemove(player, group);
        if (player.Appearance.some(i => i?.Asset?.Group?.Name === group && i.Asset.Name === name)) {
          note(`Retrait de ${name} (${group}) refusé par le jeu : arrêt.`); break;
        }
        removed.push(`${name} (${group})`);
      }
    } catch (error) { console.error('[GGTS assistant] Exception', error?.stack || error);
      note('Retrait Futuristic interrompu : ' + (error?.message || String(error)));
    } finally {
      if (removed.length && typeof window.ChatRoomCharacterUpdate === 'function') window.ChatRoomCharacterUpdate(player);
    }
    const left = player.Appearance.filter(isFuturistic).map(i => {
      const why = isLockedItem(i) ? 'verrouillé'
        : coveredBy(player, i).length ? 'recouvert par ' + coveredBy(player, i).map(o => o.Asset.Name).join('/')
        : 'non retiré';
      return `${i.Asset.Name} (${why})`;
    });
    console.info('[GGTS assistant] Retrait Futuristic', { removed, left });
    note(`Retrait Futuristic : ${removed.length} objet(s) retiré(s)` +
      (removed.length ? ` [${removed.join(', ')}]` : '') +
      (left.length ? `. Restent : ${left.join(', ')}.` : '. Plus rien de Futuristic.'));
  }

  // Traite une demande concernant un équipement.
  function applyEquipment(action) {
    if (!canAutomate('equipment')) { note('Equipement bloque : version non approuvee ou API indisponible.'); return false; }
    if (!actionIdentityValid(action)) { note('Action annulée : préfixe ou numéro incohérent.'); return false; }
    const player = window.Player;
    if (!player || !Array.isArray(player.Appearance)) { note('Équipement non accessible.'); return false; }
    if (action.op === 'wear' && normalizeItem(action.target) === 'futuristicheels' && action.group === 'ItemBoots') {
      return applyGGTSSpecificHeels(action);
    }
    if (action.op === 'wear' && normalizeItem(action.target) === 'futuristicmittens') {
      return applyFuturisticMittens(action);
    }
    if (action.op === 'wearSet') return applyEquipmentSet(action);
    if (action.op === 'restrainLegs') return applyRestrainLegs(action);
    // Restreindre les operations d'equipement aux objets possedes, aux fonctions
    // officielles et aux permissions de l'utilisateur. Aucune pose d'un cadenas.
    if (action.op === 'wear') {
      let matches = candidateAssets(action.target);
      // v4.9.3 : un meme nom peut exister en entrave (Item*) ET en vetement
      // (FuturisticBra : ItemBreast et Bra). Les ordres GGTS visent l'entrave.
      if (matches.some(e => String(e.Asset.Group.Name).startsWith('Item')) &&
          matches.some(e => !String(e.Asset.Group.Name).startsWith('Item'))) {
        matches = matches.filter(e => String(e.Asset.Group.Name).startsWith('Item'));
      }
      // v4.7.4 : un meme objet existe souvent sur des emplacements numerotes
      // (ItemMouth / ItemMouth2 / ItemMouth3, ItemNeckAccessories...). Si tous les
      // candidats sont le MEME objet sur la meme famille d'emplacements, on prend
      // le premier emplacement libre, sans jamais remplacer ce qui est porte.
      const family = g => String(g).replace(/\d+$/, '');
      if (matches.length > 1 &&
          new Set(matches.map(e => e.Asset.Name)).size === 1 &&
          new Set(matches.map(e => family(e.Asset.Group.Name))).size === 1) {
        const sorted = [...matches].sort((a, b) =>
          a.Asset.Group.Name.localeCompare(b.Asset.Group.Name, 'en', { numeric: true }));
        const worn = sorted.find(e => player.Appearance.some(w =>
          w?.Asset?.Group?.Name === e.Asset.Group.Name && w.Asset.Name === e.Asset.Name));
        if (worn) {
          note(`${worn.Asset.Name} déjà porté sur ${worn.Asset.Group.Name}. Vérifie la validation GGTS.`);
          return true;
        }
        const free = sorted.find(e => !player.Appearance.some(w => w?.Asset?.Group?.Name === e.Asset.Group.Name));
        if (!free) {
          note(`Tous les emplacements ${family(sorted[0].Asset.Group.Name)} sont occupés : action manuelle.`);
          return false;
        }
        matches = [free];
      }
      if (matches.length !== 1) {
        note(matches.length
          ? `« ${action.target} » est ambigu (${matches.slice(0, 5).map(e => `${e.Asset.Name}/${e.Asset.Group.Name}`).join(', ')}) : équipe-le manuellement.`
          : `« ${action.target} » introuvable dans ton inventaire : équipe-le manuellement.`);
        return false;
      }
      const asset = matches[0].Asset;
      const old = player.Appearance.find(e => e?.Asset?.Group?.Name === asset.Group.Name);
      if (old && (old.Property?.LockedBy || old.Property?.LockedByMemberNumber ||
          old.Property?.LockMemberNumber)) {
        note('Un objet verrouillé occupe cet emplacement : aucune modification.'); return false;
      }
      // v4.9.1 : en automatique, ne jamais remplacer un autre objet deja porte.
      if (old && old.Asset?.Name === asset.Name) {
        note(`${asset.Name} déjà porté sur ${asset.Group.Name}. Vérifie la validation GGTS.`); return true;
      }
      // v4.9.2 : une variante numerotee non verrouillee du meme objet (FuturisticBra2
      // pour FuturisticBra...) est remplacee, comme pour les talons : GGTS veut l'objet de base.
      const isVariant = !!old && old.Asset?.Name !== asset.Name &&
        (new RegExp('^' + asset.Name + '\\d+$').test(old.Asset?.Name || '') ||
         (Array.isArray(action.replaceAllowed) && action.replaceAllowed.includes(old.Asset?.Name)));
      if (old && autoConfirm && !isVariant) {
        note(`${asset.Group.Name} occupé par ${old.Asset?.Name || 'un objet'} : clique sur Appliquer pour confirmer le remplacement.`);
        return false;
      }
      if (typeof window.InventoryAllow !== 'function' ||
          typeof window.InventoryWear !== 'function') {
        note('API d’équipement indisponible.'); return false;
      }
      if (!confirmEquip(`GGTS : équiper « ${asset.Name} » sur ${asset.Group.Name} ?`)) return false;
      try {
        if (!ensureClothingClear(player, asset)) return false;
        window.InventoryWear(player, asset.Name, asset.Group.Name);
        if (typeof window.ChatRoomCharacterUpdate === 'function') window.ChatRoomCharacterUpdate(player);
        note('Ordre d’équipement appliqué. Vérifie que le GGTS le reconnaît.'); return true;
      } catch (error) { console.error("[GGTS assistant] Exception", error?.stack || error); note('Échec équipement : ' + (error?.message || String(error))); return false; }
    }
    // Les contraintes en place ne sont jamais retirées par le script, même sur
    // confirmation : cadenas, permissions et exigences GGTS peuvent l'interdire.
    note('Retrait ou modification d’objet : effectue cette opération dans le jeu (vérification des cadenas requise).');
    return false;
  }

  // Compléter les vêtements ordinaires sans remplacer les articles portés.
  // Gestion existante de la tenue.
  function dressWithClothes(action) {
    if (!actionIdentityValid(action) || !canAutomate('equipment')) return false;
    const player = window.Player;
    if (!Array.isArray(player.Inventory) || !Array.isArray(player.Appearance)) return false;
    if (!confirmEquip('Compléter la tenue avec des vêtements aléatoires ?')) return false;
    const missing = [];
    let added = 0;
    try {
      for (const group of ['Bra', 'Panties', 'Cloth', 'ClothLower']) {
        if (!actionIdentityValid(action)) return false;
        if (player.Appearance.some(e => e?.Asset?.Group?.Name === group)) continue;
        const choices = player.Inventory.filter(e => e?.Asset?.Group?.Name === group &&
          window.InventoryAllow(player, e.Asset) === true);
        if (!choices.length) { missing.push(group); continue; }
        const asset = choices[Math.floor(Math.random() * choices.length)].Asset;
        window.InventoryWear(player, asset.Name, group);
        if (player.Appearance.some(e => e?.Asset?.Group?.Name === group && e.Asset.Name === asset.Name)) added++;
        else missing.push(group);
      }
    } catch (error) { console.error("[GGTS assistant] Exception", error?.stack || error); note('Tenue : ' + String(error)); return false; }
    finally { if (added && typeof window.ChatRoomCharacterUpdate === 'function') window.ChatRoomCharacterUpdate(player); }
    note(`Tenue : ${added} article(s) ajouté(s). ${missing.length ? 'Catégories indisponibles : ' + missing.join(', ') : 'Catégories complétées.'}`);
    return missing.length === 0;
  }

  // v4.9.1 : equipements automatiques. Quand l'ordre vient du GGTS (autoConfirm),
  // les confirmations d'equipement sont sautees ; un clic sur « Appliquer » les garde.
  let autoConfirm = false;
  const confirmEquip = message => autoConfirm || window.confirm(message);

  // Distribue la directive en attente vers son traitement.
  function executeAction({ ask = true } = {}) {
    const action = state.pendingAction;
    if (!action || action.kind === 'manual') return false;
    if (!actionIdentityValid(action)) { showAction(null); note('Action annulée : préfixe ou numéro incohérent.'); return false; }
    if (ask && action.kind === 'pose' && !window.confirm(`GGTS : ${action.label} ?`)) return false;
    autoConfirm = !ask;
    let ok = false;
    try {
      ok = action.kind === 'dress' ? dressWithClothes(action) : action.kind === 'pose' ? applyPose(action) :
        action.kind === 'activity' ? applyActivity(action) :
        action.kind === 'underwear' ? stripToUnderwear(action) :
        action.kind === 'naked' ? stripToNaked(action) : applyEquipment(action);
    } finally { autoConfirm = false; }
    if (ok) showAction(null);
    return ok;
  }

  // Enregistre et traite une directive reçue.
  function onDirective(profile, member, question) {
    state.lastProfile = profile;
    state.lastProfileMember = member;
    setPending(null, `Consigne GGTS : ${question}`);
    const action = { ...detectAction(question), profile, member, question, createdAt: Date.now() };
    showAction(action);
    if ((state.autoPoses && canAutomate('pose') && action.kind === 'pose') ||
        (state.autoActivities && canAutomate('activity') && action.kind === 'activity') ||
        (state.autoUnderwear && canAutomate('equipment') && action.kind === 'underwear') ||
        (state.autoNaked && canAutomate('equipment') && action.kind === 'naked') ||
        (canAutomate('equipment') && (action.kind === 'equipment' || action.kind === 'dress'))) {
      executeAction({ ask: false });
    } else {
      note(action.kind === 'dress' ? 'Tenue : clique sur Appliquer pour confirmer.' : action.kind === 'equipment' ? 'Matériel : confirmation manuelle nécessaire.' :
        action.kind === 'pose' ? 'Posture reconnue : clique sur Appliquer ou active les postures automatiques.' :
        action.kind === 'underwear' ? 'Tenue : clique sur Appliquer ou active le retrait automatique des couches extérieures.' :
        action.kind === 'naked' ? 'Get naked : clique sur Appliquer ou active le retrait intégral automatique.' :
        action.kind === 'activity' ? 'Activite native reconnue : clique sur Appliquer ou active les activites automatiques.' :
        'Consigne non automatisée : exécute-la dans le jeu.');
    }
  }

  // Recherche une réponse dans les règles connues.
  function findReply(profile, question) {
    // Un profil ne peut jamais heriter d'une autre famille de reponses.
    if (!Object.hasOwn(PROFILE_NAMES, profile)) {
      return { answer: '', verified: false, source: 'prefixe inconnu' };
    }
    const common = STANDARD.find(rule => rule.test.test(normalize(question)));
    // Source du jeu prioritaire sur les anciennes reponses stockees localement.
    if (!common) {
      const learned = state.learned[profile][normalize(question)];
      return learned ? { answer: learned, verified: true, source: 'apprise' }
        : { answer: '', verified: false, source: 'inconnue' };
    }
    // Les reponses qui varient selon GG/GSG ne doivent jamais etre mutualisees.
    if (common.answers) {
      const variant = common.answers[profile];
      return variant
        ? { answer: typeof variant === 'string' ? variant : variant.answer, verified: true, source: 'code GGTS (' + profile + ')' }
        : { answer: '', verified: false, source: 'inconnue pour ' + profile };
    }
    return { answer: common.answer, verified: common.verified !== false, source: 'code GGTS' };
  }

  // Transmet une réponse au chat.
  function post(answer) {
    if (secondsLeft()) { note('Envoi bloqué pendant la minute de silence.'); return false; }
    const input = document.getElementById('InputChat');
    if (!input || typeof ChatRoomSendChat !== 'function') {
      note('Champ de chat ou fonction d’envoi indisponible.'); return false;
    }
    if (clean(input.value)) {
      note('Le chat contient déjà un texte : je ne le remplace pas.'); return false;
    }
    try {
      input.value = answer;
      ChatRoomSendChat();
      if (input.value === answer) input.value = '';
      state.lastSent = Date.now();
      note('Envoyé : ' + answer + ' (en attente de confirmation du jeu).');
      return true;
    } catch (error) { console.error("[GGTS assistant] Exception", error?.stack || error);
      if (input.value === answer) input.value = '';
      note('Échec : ' + (error?.message || String(error)));
      return false;
    }
  }

  // Traite la réponse en attente.
  function sendPending() {
    const pending = state.pending;
    if (!pending) return;
    if (Date.now() - pending.createdAt >= QUESTION_MAX_AGE_MS) {
      setPending(null, 'Reponse annulee : le delai de la question est probablement depasse.');
      note('Question GGTS trop ancienne, aucune reponse tardive envoyee.');
      return;
    }
    // Controle de securite juste avant l'envoi, y compris en mode manuel :
    // la question doit viser NOTRE numero et le profil actuellement reconnu.
    if (!Object.hasOwn(PROFILE_NAMES, pending.profile) ||
        !sameMember(pending.member, getMemberNumber()) ||
        state.lastProfile !== pending.profile ||
        state.lastProfileMember !== pending.member) {
      setPending(null, 'Reponse annulee : profil GG/GSG/GS ou numero incoherent.');
      note('Envoi bloque : le prefixe ou le numero GGTS ne correspond plus.');
      return;
    }
    const answer = clean(ui.answer.value);
    if (!answer || secondsLeft()) return;
    if (post(answer)) {
      state.awaiting = { ...pending, answer, sentAt: Date.now() };
      setPending(null, `Réponse envoyée à ${pending.profile}-${pending.member}. Attente de validation GGTS.`);
    }
  }

  // Traite une question reconnue.
  function onQuestion(profile, member, question) {
    if (!Object.hasOwn(PROFILE_NAMES, profile) || !sameMember(member, getMemberNumber())) return;
    state.lastProfile = profile;
    state.lastProfileMember = member;
    if (secondsLeft()) { setPending(null, 'Consigne reçue pendant le silence : aucune réponse.'); return; }
    const reply = findReply(profile, question);
    const pending = { profile, member, question, answer: reply.answer, verified: reply.verified, createdAt: Date.now() };
    setPending(pending, `${profile} (${PROFILE_NAMES[profile]}) : ${question}` +
      (reply.verified ? ' → réponse vérifiée' : ' → réponse manuelle à confirmer'));
    if (state.enabled && canAutomate('chat') && reply.verified) {
      const remainingCooldown = Math.max(0, 1500 - (Date.now() - state.lastSent));
      if (remainingCooldown === 0) {
        sendPending();
      } else {
        // Avant cette version, une question survenant pendant les 1,5 s de
        // temporisation n'etait JAMAIS renvoyee en automatique.
        pendingRetryTimer = setTimeout(() => {
          pendingRetryTimer = null;
          if (state.pending === pending && state.enabled && canAutomate('chat')) sendPending();
        }, remainingCooldown + 20);
        note('Question reconnue : envoi automatique programme apres la temporisation.');
      }
    } else {
      note(reply.answer ? 'Réponse proposée : ' + reply.answer +
        (state.enabled ? ' (envoi non effectue : verifier version approuvee, silence ou champ de chat)' :
          ' (mode automatique desactive)') : 'Question inconnue : saisis une réponse.');
    }
  }

  // Traite un message de validation.
  function onPraise(profile, member) {
    const awaiting = state.awaiting;
    if (!awaiting || awaiting.profile !== profile || awaiting.member !== member) return;
    if (Date.now() - awaiting.sentAt > 30000) { state.awaiting = null; return; }
    state.learned[profile][normalize(awaiting.question)] = awaiting.answer;
    save();
    state.awaiting = null;
    note(`GGTS a confirmé : réponse mémorisée pour ${profile} (${PROFILE_NAMES[profile]}).`);
  }

  // L'interface R134 peut ajouter le texte a un message DOM DEJA existant.
  // Lire chaque message a chaque passage plutot que marquer les noeuds comme traites.
  // Une liste de signatures par noeud permet de reperer les nouveaux messages,
  // y compris si plusieurs messages GGTS sont regroupes dans un meme element.
  // Extrait le texte d’un élément du chat.
  function readChatText(element) {
    if (!element) return '';
    const content = element.querySelector?.('.chat-room-message-content, .ChatMessageContent');
    const contentText = content ? String(content.innerText || content.textContent || '') : '';
    const rootText = String(element.innerText || element.textContent || '');
    // Les messages systeme du GGTS ne sont pas forcement des contenus repondables.
    return /\[\s*GGTS\s*\]/i.test(contentText) ? contentText : rootText;
  }
  // Analyse une ligne de chat.
  function parseLine(raw) {
    const text = clean(raw);
    if (!/^\(?\s*\[\s*GGTS\s*\]/i.test(text)) return null;
    const timeout = /^\(?\s*\[\s*GGTS\s*\]\s*Time over\s+(GSG|GG|GS)-(\d+)\b/i.exec(text);
    if (timeout) return { type: 'timeout', profile: timeout[1].toUpperCase(), member: timeout[2] };
    const praise = /^\(?\s*\[\s*GGTS\s*\]\s*Good\s+(slave\s+girl|slave|girl)\s+(GSG|GG|GS)-(\d+)\b/i.exec(text);
    if (praise) {
      const profile = praise[2].toUpperCase();
      return { type: 'praise', profile, member: praise[3],
        validKind: praise[1].toLowerCase().replace(/\s+/g,' ') ===
          ({GG:'girl',GSG:'slave girl',GS:'slave'})[profile] };
    }
    const question = /^\(?\s*\[\s*GGTS\s*\]\s*(GSG|GG|GS)-(\d+)\s*[,\.]\s*(.+)$/i.exec(text);
    if (!question) return null;
    // Les metadonnees d'horodatage peuvent suivre la fermeture du texte GGTS.
    const body = clean(question[3].split(')')[0]);
    if (!body) return null;
    return { type:'question', profile:question[1].toUpperCase(), member:question[2], question:body };
  }
  // Extrait les lignes attribuées au GGTS.
  function extractGGTSLines(raw) {
    const text = String(raw ?? '').replace(/\u00a0/g, ' ');
    const pattern = /\(?\s*\[\s*GGTS\s*\]/gi;
    const matches = Array.from(text.matchAll(pattern));
    const found = [];
    for (let i=0;i<matches.length;i++) {
      const m = matches[i];
      // Refuser une citation GGTS ecrite par un autre joueur.
      // Avant le marqueur, seul un horodatage/n° ou l'etiquette GGTS est admis.
      const prior = text.slice(0, m.index);
      const before = prior.slice(Math.max(0, prior.lastIndexOf('\n') + 1, prior.lastIndexOf(')') + 1));
      const left = before.replace(/[\s\d():.\-]/g, '').replace(/^GGTS$/i, '');
      if (left) continue;
      const next = i+1<matches.length ? matches[i+1].index : text.length;
      const segment = text.slice(m.index, next);
      // Parenthese fermante = fin de l'ordre systeme, pas debut des metadonnees.
      const close = segment.indexOf(')');
      const line = close>=0 ? segment.slice(0,close+1) : segment.split(/[\r\n]/)[0];
      const parsed = parseLine(line);
      if (parsed) found.push({ line: clean(line), event: parsed });
    }
    return found;
  }
  const observedMessages = new WeakMap();
  const recent = new Map();
  let initialized = false;
  let observedLog = null;
  let chatObserver = null;
  let eventsDetected = 0;
  let rejectedMessages = 0;
  let lastGGTSMessage = '';
  // Collecte les entrées du chat.
  function entries() {
    const log = document.getElementById('TextAreaChatLog');
    if (!log) return null;
    const messages = Array.from(log.querySelectorAll('.ChatMessage'));
    if (messages.length) return messages;
    const byId = Array.from(log.querySelectorAll('[id^="ChatMessage"]'));
    if (byId.length) return byId;
    return log.children?.length ? Array.from(log.children) : [log];
  }
  // Actualise les indicateurs de détection.
  function updateDetectionInfo(nodeCount) {
    ui.detection.textContent = `Chat : ${nodeCount} élément(s) lus · ${eventsDetected} ordre(s) GGTS détecté(s)` +
      (rejectedMessages ? ` · ${rejectedMessages} ligne(s) GGTS non reconnue(s)` : '') +
      (lastGGTSMessage ? ` · dernier : ${lastGGTSMessage}` : ' · en attente');
  }
  // Distribue un événement reconnu.
  function handleEvent(event, raw) {
    if (event.type === 'praise' && !event.validKind) return;
    const currentMember = getMemberNumber();
    if (!currentMember || !sameMember(event.member,currentMember)) return;
    const key = `${event.type}:${event.profile}:${event.member}:${normalize(event.question || '')}`;
    const now = Date.now();
    if (now - (recent.get(key)||0) < 4000) return;
    recent.set(key,now);
    eventsDetected++;
    lastGGTSMessage = `${event.profile}-${event.member} : ${event.type==='question' ? event.question : event.type}`.slice(0,100);
    if (event.type==='praise') { onPraise(event.profile,event.member); return; }
    if (event.type==='timeout') {
      clearPendingRetry();
      state.awaiting=null;
      if (state.pending) setPending(null, `Time over ${event.profile}-${event.member} : question expiree.`);
      note(`GGTS : Time over ${event.profile}-${event.member}. Reponse annulee.`);
      return;
    }
    if (SILENCE.test(normalize(event.question))) {
      state.lastProfile=event.profile;
      state.lastProfileMember=event.member;
      state.silenceUntil=now+60000;
      setPending(null,`GGTS ${event.profile}-${event.member} : silence d'une minute.`);
      showAction(null);
      note('Silence 60 secondes : aucun message de chat automatique ou manuel.');
      return;
    }
    if (DIRECTIVE.test(normalize(event.question))) {
      onDirective(event.profile,event.member,event.question);
      return;
    }
    onQuestion(event.profile,event.member,event.question);
  }
  // Produit une clé de comparaison du message.
  function fingerprint(message) { return message.line; }
  // Compte les occurrences des messages.
  function counts(messages) {
    const map=new Map();
    for (const msg of messages) {
      const sig=fingerprint(msg);
      map.set(sig,(map.get(sig)||0)+1);
    }
    return map;
  }
  // Installe la surveillance des mutations du chat.
  function attachChatObserver() {
    if (typeof MutationObserver !== 'function') return;
    const log=document.getElementById('TextAreaChatLog');
    if (!log || observedLog===log) return;
    chatObserver?.disconnect();
    observedLog=log;
    chatObserver=new MutationObserver(() => scan());
    chatObserver.observe(log,{childList:true,subtree:true,characterData:true});
  }
  // Analyse les nouvelles entrées du chat.
  function scan() {
    const log=document.getElementById('TextAreaChatLog');
    if (!log) return;
    const nodes=entries();
    if (!nodes) return;
    if (!initialized || (observedLog && observedLog!==log)) {
      // Jamais rejouer l'historique present avant le chargement du script.
      // En cas de renouvellement complet du journal, refaire une base de reference.
      for (const node of nodes) observedMessages.set(node,counts(extractGGTSLines(readChatText(node))));
      initialized=true;
      observedLog=null;
      attachChatObserver();
      updateDetectionInfo(nodes.length);
      note('Journal suivi : les nouveaux messages GGTS seront lus, y compris si leur element HTML est reutilise.');
      return;
    }
    attachChatObserver();
    for (const node of nodes) {
      const raw=readChatText(node);
      const messages=extractGGTSLines(raw);
      const old=observedMessages.get(node) || new Map();
      const next=counts(messages);
      const seenThisPass=new Map();
      for (const msg of messages) {
        const sig=fingerprint(msg);
        const nth=(seenThisPass.get(sig)||0)+1;
        seenThisPass.set(sig,nth);
        if (nth>(old.get(sig)||0)) handleEvent(msg.event,msg.line);
      }
      observedMessages.set(node,next);
    }
    updateDetectionInfo(nodes.length);
  }

  ui.member.value = state.memberOverride;
  // Une unique écoute pour le bouton de diagnostic : ne pas attacher un nouvel
  // event listener à chaque refresh() (qui est appelé très fréquemment).
  ui.testRead.addEventListener('click', () => {
    const nodes = entries();
    if (!nodes) { note('Test lecture : journal introuvable (TextAreaChatLog).'); return; }
    let last = null, total = 0;
    for (const node of nodes.slice(-150)) {
      for (const msg of extractGGTSLines(readChatText(node))) {
        if (sameMember(msg.event.member, getMemberNumber())) { last = msg; total++; }
      }
    }
    if (!last) note(`Test lecture : ${nodes.length} éléments de chat inspectés, aucun message GGTS de ton personnage reconnu.`);
    else note(`Test lecture : ${total} message(s) GGTS reconnu(s) (historique, sans envoi). Dernier : ${last.line.slice(0, 150)}`);
  });

  ui.recheck.addEventListener('click', () => {
    const a = apiStatus();
    note(`Test de presence des API sur ${readGameVersion() || 'version inconnue'} : ` +
      `chat=${a.chat}, postures=${a.pose}, activites=${a.activity}, equipement=${a.equipment}. Aucun test d'execution effectue.`);
    refresh();
  });
  ui.approve.addEventListener('click', () => {
    const version = readGameVersion();
    const a = apiStatus();
    if (!version || !a.player || !a.chat) {
      note('Impossible d approuver : version introuvable, joueur ou API chat absente.');
      refresh();
      return;
    }
    if (!window.confirm(`Approuver ${version} pour ce script ?\n` +
        'Les fonctions ont ete detectees, mais cela ne garantit PAS leur fonctionnement. ' +
        'Tu restes responsable de tester le comportement dans le jeu.')) return;
    state.approvedGameVersion = version;
    save();
    note(`Version ${version} approuvee localement. Active les automatismes souhaites.`);
    refresh();
  });
  ui.actionRun.addEventListener('click', () => executeAction({ ask: true }));
  $('ggts-remove-futuristic').addEventListener('click', removeFuturisticGear);
  ui.member.addEventListener('change', () => {
    const number = clean(ui.member.value);
    if (number && !/^\d{1,10}$/.test(number)) {
      note('Saisir uniquement les chiffres du numéro du personnage.');
      ui.member.value = state.memberOverride;
      return;
    }
    state.memberOverride = number; // temporaire pour cette session seulement
    state.pending = null;
    showAction(null);
    state.awaiting = null;
    state.lastProfile = null;
    state.lastProfileMember = '';
    save();
    setPending(null, 'Numéro mis à jour. En attente des nouvelles questions.');
  });
  ui.answer.addEventListener('input', refresh);
  ui.send.addEventListener('click', sendPending);
  $('ggts-clear').addEventListener('click', () => { setPending(null, 'Aucune question en attente.'); showAction(null); });
  $('ggts-collapse').addEventListener('click', () => {
    const body = $('ggts-body');
    body.hidden = !body.hidden;
    $('ggts-collapse').textContent = body.hidden ? 'Afficher' : 'Réduire';
    keepPanelVisible();
  });

  refresh();
  scan();
  const scanTimer = setInterval(scan, 350);
  const uiTimer = setInterval(() => {
    if (state.awaiting && Date.now() - state.awaiting.sentAt > 30000) state.awaiting = null;
    refresh();
  }, 1000);
  window.addEventListener('pagehide', () => { clearInterval(scanTimer); clearInterval(uiTimer); chatObserver?.disconnect(); }, { once: true });
})();
