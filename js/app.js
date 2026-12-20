(function () {
  'use strict';

  const STORAGE_KEY = 'tt-berliner-turnier-v1';
  const SCORE_OPTIONS = [
    ['3:0', 3, 0],
    ['3:1', 3, 1],
    ['3:2', 3, 2],
    ['0:3', 0, 3],
    ['1:3', 1, 3],
    ['2:3', 2, 3],
  ];

  const defaultState = () => ({
    version: 1,
    name: '',
    format: 'berliner',
    formatOptions: {},
    roundsTotal: 5,
    started: false,
    finished: false,
    players: [],
    teams: [],
    matches: [],
    currentRound: 0,
    phase: 'main',
    groups: null,
    bracket: null,
    losersBracket: null,
    tierBrackets: [],
    ladder: null,
  });

  let state = load();
  let multiuserRole = null;
  let multiuserBusy = false;
  let multiuserPeers = { connected: 0, pending: 0 };
  let hostClient = null;
  let guestClient = null;
  let pendingInvite = null;
  let guestAnswerCode = '';
  let guestAnswerQrCode = '';
  let qrScanner = null;
  let qrScanTarget = null;
  let guestConnected = false;
  let guestHasState = false;
  let stateBeforeGuest = null;

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      if (!isValidState(parsed)) {
        return defaultState();
      }
      return normalizeState(parsed);
    } catch (e) {
      return defaultState();
    }
  }

  function normalizeState(candidate) {
    const normalized = Object.assign(defaultState(), candidate);
    if (!Formats.isValidFormat(normalized.format)) normalized.format = Formats.BERLINER;
    return normalized;
  }

  function save() {
    if (isReadOnly()) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    broadcastState();
  }

  function isValidState(candidate) {
    return !!candidate && candidate.version === 1 && Array.isArray(candidate.players) && Array.isArray(candidate.matches);
  }

  function isReadOnly() {
    return multiuserRole === 'guest';
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));
  }

  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 2600);
  }

  function broadcastState() {
    if (hostClient) hostClient.broadcast(state);
  }

  function multiuserConfig() {
    return {
      iceServers: Array.isArray(globalThis.TT_ICE_SERVERS) ? globalThis.TT_ICE_SERVERS : [],
      onError: (message) => toast(message),
    };
  }

  function multiuserApi() {
    if (!globalThis.Multiuser) {
      toast('WebRTC ist in diesem Browser nicht verfügbar.');
      return null;
    }
    return globalThis.Multiuser;
  }

  function startHostMode() {
    if (multiuserRole) return;
    closeQrScanner();
    if (!state.started) {
      toast('Bitte zuerst ein Turnier starten, bevor du es teilst.');
      return;
    }
    const api = multiuserApi();
    if (!api) return;
    if (hostClient) hostClient.close();
    multiuserRole = 'host';
    multiuserPeers = { connected: 0, pending: 0 };
    pendingInvite = null;
    const options = multiuserConfig();
    options.getState = () => state;
    options.onPeers = (connected, pending) => {
      multiuserPeers = { connected, pending };
      renderMeta();
      renderMultiuser();
      renderMultiuserStatus();
    };
    try {
      hostClient = api.createHost(options);
      broadcastState();
      render();
    } catch (error) {
      hostClient = null;
      multiuserRole = null;
      toast(error.message || 'Der Host-Modus konnte nicht gestartet werden.');
      render();
    }
  }

  function startGuestMode() {
    if (multiuserRole) return;
    closeQrScanner();
    const api = multiuserApi();
    if (!api) return;
    stateBeforeGuest = state;
    multiuserRole = 'guest';
    guestAnswerCode = '';
    guestAnswerQrCode = '';
    guestConnected = false;
    guestHasState = false;
    const options = multiuserConfig();
    options.onState = receiveGuestState;
    options.onStatus = (status) => {
      guestConnected = status.connected;
      renderMeta();
      renderMultiuser();
      renderMultiuserStatus();
    };
    try {
      guestClient = api.createGuest(options);
      render();
    } catch (error) {
      multiuserRole = null;
      guestClient = null;
      stateBeforeGuest = null;
      toast(error.message || 'Der Zuschauer-Modus konnte nicht gestartet werden.');
      render();
    }
  }

  function leaveMultiuser() {
    closeQrScanner();
    if (hostClient) {
      hostClient.close();
      hostClient = null;
    }
    if (guestClient) {
      guestClient.close();
      guestClient = null;
    }
    if (multiuserRole === 'guest' && stateBeforeGuest) state = stateBeforeGuest;
    multiuserRole = null;
    multiuserBusy = false;
    multiuserPeers = { connected: 0, pending: 0 };
    pendingInvite = null;
    guestAnswerCode = '';
    guestAnswerQrCode = '';
    guestConnected = false;
    guestHasState = false;
    stateBeforeGuest = null;
    render();
  }

  async function createInvite() {
    if (!hostClient || multiuserBusy) return;
    multiuserBusy = true;
    renderMultiuser();
    try {
      pendingInvite = await hostClient.createInvite();
    } catch (error) {
      toast(error.message || 'Der Verbindungscode konnte nicht erstellt werden.');
    } finally {
      multiuserBusy = false;
      renderMultiuser();
      renderMultiuserStatus();
    }
  }

  async function acceptInviteAnswer(codeOverride) {
    const input = document.getElementById('answerInput');
    const code = typeof codeOverride === 'string' ? codeOverride.trim() : input ? input.value.trim() : '';
    if (!hostClient || !pendingInvite || multiuserBusy) return;
    if (!code) {
      toast('Bitte den Antwortcode vom Handy einfügen.');
      return;
    }
    multiuserBusy = true;
    try {
      await hostClient.acceptAnswer(pendingInvite.id, code);
      pendingInvite = null;
      toast('Antwortcode übernommen — die Direktverbindung wird aufgebaut.');
    } catch (error) {
      toast(error.message || 'Der Antwortcode konnte nicht übernommen werden.');
    } finally {
      multiuserBusy = false;
      renderMultiuser();
      renderMultiuserStatus();
    }
  }

  function cancelInvite() {
    if (hostClient && pendingInvite) hostClient.cancelInvite(pendingInvite.id);
    pendingInvite = null;
    renderMultiuser();
    renderMultiuserStatus();
  }

  async function joinGuest(codeOverride) {
    const input = document.getElementById('offerInput');
    const code = typeof codeOverride === 'string' ? codeOverride.trim() : input ? input.value.trim() : '';
    if (!guestClient || multiuserBusy) return;
    if (!code) {
      toast('Bitte den Offer-Code vom Host einfügen.');
      return;
    }
    multiuserBusy = true;
    try {
      const result = typeof guestClient.joinWithQr === 'function'
        ? await guestClient.joinWithQr(code)
        : await guestClient.join(code);
      if (typeof result === 'string') {
        guestAnswerCode = result;
        guestAnswerQrCode = result;
      } else {
        guestAnswerCode = result.code;
        guestAnswerQrCode = result.qrCode || result.code;
      }
      toast('Antwort-QR erstellt — der Host kann ihn jetzt scannen.');
    } catch (error) {
      guestAnswerCode = '';
      guestAnswerQrCode = '';
      toast(error.message || 'Der Offer-Code konnte nicht verarbeitet werden.');
    } finally {
      multiuserBusy = false;
      renderMultiuser();
      renderMultiuserStatus();
    }
  }

  function receiveGuestState(incoming) {
    if (!isReadOnly() || !isValidState(incoming)) return;
    const firstState = !guestHasState;
    state = normalizeState(incoming);
    guestHasState = true;
    render();
    if (firstState) toast('Live-Daten vom Host empfangen. Du bist im Nur-ansehen-Modus.');
  }

  function copyCode(id) {
    const field = document.getElementById(id);
    if (!field) return;
    field.focus();
    if (typeof field.select === 'function') field.select();
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(field.value)
        .then(() => toast('Code kopiert.'))
        .catch(() => toast('Code ist markiert — bitte manuell kopieren.'));
    } else {
      toast('Code ist markiert — bitte manuell kopieren.');
    }
  }

  function mountQr(id, code) {
    const element = document.getElementById(id);
    if (!element || !code) return;
    if (!globalThis.QrView) {
      element.textContent = 'QR-Anzeige nicht verfügbar. Bitte Textcode verwenden.';
      if (element.classList) element.classList.add('qr-error');
      return;
    }
    try {
      globalThis.QrView.render(element, code);
    } catch (error) {
      element.textContent = 'QR-Code konnte nicht erstellt werden. Bitte Textcode verwenden.';
      if (element.classList) element.classList.add('qr-error');
    }
  }

  function setQrScannerStatus(message) {
    const element = document.getElementById('qrScannerStatus');
    if (element) element.textContent = message;
  }

  function stopQrScanner() {
    if (!qrScanner) return;
    try { qrScanner.stop(); } catch (error) {}
    qrScanner = null;
  }

  function closeQrScanner() {
    stopQrScanner();
    qrScanTarget = null;
    const element = document.getElementById('qrScannerModal');
    if (!element) return;
    if (globalThis.bootstrap && globalThis.bootstrap.Modal) {
      globalThis.bootstrap.Modal.getOrCreateInstance(element).hide();
      return;
    }
    if (element.classList) element.classList.remove('show');
    if (element.style) element.style.display = 'none';
    if (element.setAttribute) element.setAttribute('aria-hidden', 'true');
  }

  function openQrScanner(target) {
    if (multiuserBusy) return;
    if (target === 'answer' && (!hostClient || !pendingInvite)) {
      toast('Bitte zuerst einen Offer-QR für das Handy erstellen.');
      return;
    }
    if (target === 'offer' && (!guestClient || guestAnswerCode)) {
      toast('Der Zuschauer-Modus ist bereits gekoppelt oder verbunden.');
      return;
    }
    stopQrScanner();
    qrScanTarget = target;
    const title = document.getElementById('qrScannerTitle');
    if (title) title.textContent = target === 'offer' ? 'Offer-QR vom Host scannen' : 'Antwort-QR vom Handy scannen';
    setQrScannerStatus('Kamera wird gestartet …');
    const element = document.getElementById('qrScannerModal');
    if (!element) {
      qrScanTarget = null;
      toast('Kamera-Dialog ist nicht verfügbar.');
      return;
    }
    if (globalThis.bootstrap && globalThis.bootstrap.Modal) {
      globalThis.bootstrap.Modal.getOrCreateInstance(element).show();
      startQrScanner();
      return;
    }
    if (element.classList) element.classList.add('show');
    if (element.style) element.style.display = 'block';
    if (element.setAttribute) element.setAttribute('aria-hidden', 'false');
    startQrScanner();
  }

  function startQrScanner() {
    stopQrScanner();
    const target = qrScanTarget;
    if (!target) return;
    if (!globalThis.QrScanner) {
      setQrScannerStatus('QR-Scanner ist nicht verfügbar. Bitte Textcode verwenden.');
      return;
    }
    try {
      qrScanner = globalThis.QrScanner.createScanner({
        video: document.getElementById('qrVideo'),
        canvas: document.getElementById('qrCanvas'),
        onStatus: setQrScannerStatus,
        onError: (message) => {
          setQrScannerStatus(message);
          toast(message);
        },
        onCode: (code) => handleQrCode(target, code),
      });
      const starting = qrScanner.start();
      if (starting && typeof starting.catch === 'function') {
        starting.catch((error) => {
          setQrScannerStatus(error.message || 'Kamera konnte nicht gestartet werden.');
        });
      }
    } catch (error) {
      setQrScannerStatus(error.message || 'Kamera konnte nicht gestartet werden.');
    }
  }

  function handleQrCode(target, code) {
    stopQrScanner();
    closeQrScanner();
    if (target === 'offer') joinGuest(code);
    else if (target === 'answer') acceptInviteAnswer(code);
  }

  function playerById(id) {
    if (state.format === Formats.DOUBLES) {
      const team = state.teams.find((t) => t.id === id);
      return team || { id, name: '?' };
    }
    return state.players.find((p) => p.id === id) || { id, name: '?' };
  }

  function activeEntities() {
    return state.format === Formats.DOUBLES ? state.teams : state.players;
  }

  function makeId() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function standings() {
    switch (state.format) {
      case Formats.SWISS:
        return globalThis.Swiss.computeSwissStandings(state.players, state.matches);
      case Formats.SINGLE_ELIMINATION:
      case Formats.DOUBLE_ELIMINATION:
        return globalThis.Knockout.computeKnockoutStandings(state.players, state.matches, state.format);
      case Formats.GROUPS_KNOCKOUT:
      case Formats.GROUP_MEDALS:
        if (state.groups && state.groups.groups) {
          return globalThis.Groups.computeOverallStandings(state.groups, state.matches);
        }
        return Berliner.computeStandings(state.players, state.matches);
      case Formats.GIANT_RR_BRACKETS:
      case Formats.GIANT_RR_GROUPS:
        return Berliner.computeStandings(state.players, state.matches);
      case Formats.LADDER:
        if (state.ladder) {
          return globalThis.Ladder.computeLadderStandings(state.ladder);
        }
        return [];
      case Formats.DOUBLES:
        return globalThis.Doubles.computeTeamStandings(state.teams, state.matches);
      default:
        return Berliner.computeStandings(state.players, state.matches);
    }
  }

  function roundMatches(round) {
    return state.matches
      .map((m, idx) => ({ m, idx }))
      .filter((x) => x.m.round === round);
  }

  function isMatchComplete(m) {
    return m.winner !== null || m.bye === true;
  }

  function roundComplete(round) {
    const matches = roundMatches(round);
    if (matches.length === 0) return false;
    return matches.every((x) => isMatchComplete(x.m) || x.m.pending === true);
  }

  function playableRoundComplete(round) {
    const matches = roundMatches(round).filter((x) => !x.m.pending);
    if (matches.length === 0) return false;
    return matches.every((x) => isMatchComplete(x.m));
  }

  function generatePairings() {
    switch (state.format) {
      case Formats.ROUND_ROBIN:
        generateRoundRobinPairings();
        break;
      case Formats.SWISS:
        generateSwissPairings();
        break;
      case Formats.SINGLE_ELIMINATION:
        generateSingleEliminationPairings();
        break;
      case Formats.DOUBLE_ELIMINATION:
        generateDoubleEliminationPairings();
        break;
      case Formats.GROUPS_KNOCKOUT:
      case Formats.GROUP_MEDALS:
        generateGroupsPairings();
        break;
      case Formats.GIANT_RR_BRACKETS:
      case Formats.GIANT_RR_GROUPS:
        generateGiantRrPairings();
        break;
      case Formats.LADDER:
        break;
      case Formats.SINGLE_MATCH:
        generateSingleMatchPairings();
        break;
      case Formats.DOUBLES:
        generateDoublesPairings();
        break;
      default:
        generateBerlinerPairings();
    }
    save();
  }

  function generateBerlinerPairings() {
    const { pairs, freilosPlayer } = Berliner.createPairing(state.players, state.matches);
    for (const { p1, p2 } of pairs) {
      state.matches.push({ round: state.currentRound, p1: p1.id, p2: p2.id, winner: null, sets: null });
    }
    if (freilosPlayer) {
      state.matches.push({
        round: state.currentRound,
        p1: freilosPlayer.id,
        p2: null,
        winner: freilosPlayer.id,
        sets: [3, 0],
      });
    }
  }

  function generateRoundRobinPairings() {
    const { pairs, freilosPlayer } = Formats.createRoundRobinPairing(state.players, state.currentRound);
    for (const { p1, p2 } of pairs) {
      state.matches.push({ round: state.currentRound, p1: p1.id, p2: p2.id, winner: null, sets: null });
    }
    if (freilosPlayer) {
      state.matches.push({
        round: state.currentRound,
        p1: freilosPlayer.id,
        p2: null,
        winner: null,
        sets: null,
        bye: true,
      });
    }
  }

  function generateSwissPairings() {
    const { pairs, freilosPlayer } = globalThis.Swiss.createSwissPairing(state.players, state.matches);
    for (const { p1, p2 } of pairs) {
      state.matches.push({ round: state.currentRound, p1: p1.id, p2: p2.id, winner: null, sets: null });
    }
    if (freilosPlayer) {
      state.matches.push({
        round: state.currentRound,
        p1: freilosPlayer.id,
        p2: null,
        winner: freilosPlayer.id,
        sets: null,
        bye: true,
      });
    }
  }

  function generateSingleEliminationPairings() {
    if (state.currentRound === 1 && !state.bracket) {
      const bracket = globalThis.Knockout.createSingleEliminationBracket(state.players, state.formatOptions);
      state.bracket = bracket;
      for (let r = 0; r < bracket.rounds.length; r++) {
        for (const match of bracket.rounds[r]) {
          if (match.p1 && match.p2) {
            state.matches.push({
              round: r + 1,
              p1: match.p1.id,
              p2: match.p2.id,
              winner: match.bye ? match.winner : null,
              sets: null,
              bye: match.bye || false,
              bracket: 'main',
              bracketRound: r,
              slot: match.slot,
            });
          } else if (match.bye) {
            state.matches.push({
              round: r + 1,
              p1: match.p1.id,
              p2: null,
              winner: match.winner,
              sets: null,
              bye: true,
              bracket: 'main',
              bracketRound: r,
              slot: match.slot,
            });
          } else {
            state.matches.push({
              round: r + 1,
              p1: null,
              p2: null,
              winner: null,
              sets: null,
              pending: true,
              bracket: 'main',
              bracketRound: r,
              slot: match.slot,
            });
          }
        }
      }
      state.roundsTotal = bracket.totalRounds;
    }
    advanceBracket();
  }

  function appendBracketMatches(bracket, bracketName, roundOffset, tier) {
    for (let r = 0; r < bracket.rounds.length; r++) {
      for (const match of bracket.rounds[r]) {
        const appended = {
          round: roundOffset + r + 1,
          p1: match.p1 ? match.p1.id : null,
          p2: match.p2 ? match.p2.id : null,
          winner: match.winner || null,
          sets: match.sets || null,
          bye: match.bye === true,
          pending: match.pending === true,
          bracket: bracketName,
          bracketRound: r,
          slot: match.slot,
        };
        if (tier !== undefined) appended.tier = tier;
        state.matches.push(appended);
      }
    }
  }

  function generateDoubleEliminationPairings() {
    if (state.currentRound === 1 && !state.bracket) {
      const doubleBracket = globalThis.Knockout.createDoubleEliminationBracket(state.players);
      state.bracket = doubleBracket.winners;
      state.losersBracket = null;
      state.phase = 'winners';
      state.roundsTotal = Formats.roundsFor(Formats.DOUBLE_ELIMINATION, state.players.length);
      appendBracketMatches(state.bracket, 'winners', 0);
    }
    advanceDoubleElimination();
  }

  function advanceBracket() {
    if (!state.bracket) return;
    if (state.format === Formats.SINGLE_ELIMINATION) {
      advanceSingleEliminationBracket();
    } else if (state.format === Formats.DOUBLE_ELIMINATION) {
      advanceDoubleElimination();
    }
  }

  function advanceBracketRounds(bracket, bracketName, tier) {
    if (!bracket || !bracket.rounds) return;
    const bracketMatches = state.matches.filter((m) =>
      m.bracket === bracketName && (tier === undefined || m.tier === tier)
    );
    for (let r = 0; r < bracket.rounds.length - 1; r++) {
      const currentMatches = bracketMatches.filter((m) => m.bracketRound === r);
      const nextMatches = bracketMatches.filter((m) => m.bracketRound === r + 1);
      for (const nextMatch of nextMatches) {
        if (nextMatch.p1 && nextMatch.p2) {
          nextMatch.pending = false;
          continue;
        }
        const source1 = currentMatches.find((m) => m.slot === nextMatch.slot * 2);
        const source2 = currentMatches.find((m) => m.slot === nextMatch.slot * 2 + 1);
        const w1 = source1 ? getMatchWinner(source1) : null;
        const w2 = source2 ? getMatchWinner(source2) : null;
        if (w1 && !nextMatch.p1) nextMatch.p1 = w1;
        if (w2 && !nextMatch.p2) nextMatch.p2 = w2;
        nextMatch.pending = !(nextMatch.p1 && nextMatch.p2);
      }
    }
  }

  function advanceSingleEliminationBracket() {
    advanceBracketRounds(state.bracket, 'main');
  }

  function advanceDoubleElimination() {
    if (state.phase === 'winners') {
      advanceBracketRounds(state.bracket, 'winners');
    } else if (state.phase === 'losers' && state.losersBracket) {
      advanceBracketRounds(state.losersBracket, 'losers');
    }
  }

  function getMatchWinner(match) {
    if (match.bye) return match.p1;
    if (match.winner === null) return null;
    return match.winner;
  }

  function startDoubleGrandFinal(loserId) {
    const finalRound = state.bracket.totalRounds - 1;
    const winnersFinal = state.matches.find((m) => m.bracket === 'winners' && m.bracketRound === finalRound);
    const winnerId = winnersFinal ? getMatchWinner(winnersFinal) : null;
    if (!winnerId || !loserId) return false;
    const round = state.currentRound + 1;
    state.phase = 'grandFinal';
    state.matches.push({
      round,
      p1: winnerId,
      p2: loserId,
      winner: null,
      sets: null,
      bracket: 'grandFinal',
      slot: 0,
      pending: false,
      reset: false,
    });
    state.currentRound = round;
    state.roundsTotal = round;
    save();
    render();
    toast('Das Finale steht fest.');
    return true;
  }

  function advanceDoubleEliminationPhase() {
    if (state.phase === 'winners' && state.currentRound >= state.bracket.totalRounds) {
      const losers = state.matches
        .filter((m) => m.bracket === 'winners' && m.p2 && m.winner !== null && !m.bye)
        .map((m) => {
          const loserId = m.winner === m.p1 ? m.p2 : m.p1;
          const player = state.players.find((p) => p.id === loserId);
          return Object.assign({}, player, { eliminationRound: m.bracketRound + 1 });
        });
      if (losers.length > 1) {
        const offset = state.bracket.totalRounds;
        state.losersBracket = globalThis.Knockout.createDoubleEliminationLosersBracket(losers);
        state.phase = 'losers';
        appendBracketMatches(state.losersBracket, 'losers', offset);
        state.currentRound = offset + 1;
        state.roundsTotal = offset + state.losersBracket.totalRounds + 1;
        save();
        render();
        toast('Gewinner-Baum beendet — Verlierer-Baum startet.');
        return true;
      }
      return startDoubleGrandFinal(losers.length === 1 ? losers[0].id : null);
    }
    if (state.phase === 'losers' && state.losersBracket) {
      const lastRound = state.bracket.totalRounds + state.losersBracket.totalRounds;
      if (state.currentRound >= lastRound) {
        const finalRound = state.losersBracket.totalRounds - 1;
        const losersFinal = state.matches.find((m) => m.bracket === 'losers' && m.bracketRound === finalRound);
        return startDoubleGrandFinal(losersFinal ? getMatchWinner(losersFinal) : null);
      }
    }
    if (state.phase === 'grandFinal') {
      const finalMatch = state.matches.find((m) => m.round === state.currentRound && m.bracket === 'grandFinal' && !m.reset);
      if (finalMatch && finalMatch.winner === finalMatch.p2) {
        const round = state.currentRound + 1;
        state.phase = 'reset';
        state.matches.push({
          round,
          p1: finalMatch.p1,
          p2: finalMatch.p2,
          winner: null,
          sets: null,
          bracket: 'grandFinal',
          slot: 0,
          pending: false,
          reset: true,
        });
        state.currentRound = round;
        state.roundsTotal = round;
        save();
        render();
        toast('Beide Finalisten haben eine Niederlage — Reset-Match startet.');
        return true;
      }
    }
    return false;
  }

  function generateGroupsPairings() {
    if (state.currentRound === 1 && !state.groups) {
      const groupStage = globalThis.Groups.createGroupStage(state.players, state.formatOptions);
      state.groups = groupStage;
      state.phase = 'group';
      for (const group of groupStage.groups) {
        for (const match of group.matches) {
          state.matches.push({
            round: match.round,
            p1: match.p1,
            p2: match.p2,
            winner: null,
            sets: null,
            group: group.index,
            bracket: 'group',
          });
        }
      }
      state.roundsTotal = groupStage.totalGroupRounds;
      if (state.format === Formats.GROUPS_KNOCKOUT) {
        const qualifiers = state.formatOptions.qualifiersPerGroup || 1;
        const finalists = groupStage.groupCount * qualifiers;
        state.roundsTotal += Math.ceil(Math.log2(Formats.nextPowerOfTwo(finalists)));
      }
      return;
    }
    if (state.format === Formats.GROUPS_KNOCKOUT && state.phase === 'finals') {
      advanceFinalsBracket();
    }
  }

  function generateFinalsFromGroups() {
    const groupStandings = globalThis.Groups.computeAllGroupStandings(state.groups, state.matches);
    const qualifiersPerGroup = state.formatOptions.qualifiersPerGroup || 1;
    const qualifiers = globalThis.Groups.selectQualifiers(groupStandings, qualifiersPerGroup);
    const bracket = globalThis.Knockout.createSingleEliminationBracket(qualifiers, state.formatOptions);
    state.bracket = bracket;
    const roundOffset = state.groups.totalGroupRounds;
    for (let r = 0; r < bracket.rounds.length; r++) {
      for (const match of bracket.rounds[r]) {
        if (match.p1 && match.p2) {
          state.matches.push({
            round: roundOffset + r + 1,
            p1: match.p1.id,
            p2: match.p2.id,
            winner: match.bye ? match.winner : null,
            sets: null,
            bye: match.bye || false,
            bracket: 'finals',
            bracketRound: r,
            slot: match.slot,
          });
        } else if (match.bye) {
          state.matches.push({
            round: roundOffset + r + 1,
            p1: match.p1.id,
            p2: null,
            winner: match.winner,
            sets: null,
            bye: true,
            bracket: 'finals',
            bracketRound: r,
            slot: match.slot,
          });
        } else {
          state.matches.push({
            round: roundOffset + r + 1,
            p1: null,
            p2: null,
            winner: null,
            sets: null,
            pending: true,
            bracket: 'finals',
            bracketRound: r,
            slot: match.slot,
          });
        }
      }
    }
    state.currentRound = roundOffset + 1;
  }

  function advanceFinalsBracket() {
    advanceBracketRounds(state.bracket, 'finals');
  }

  function generateGiantRrPairings() {
    if (state.currentRound === 1 && !state.groups) {
      const poolRounds = state.players.length % 2 === 0 ? state.players.length - 1 : state.players.length;
      state.formatOptions.poolRounds = poolRounds;
      state.roundsTotal = poolRounds;
      state.phase = 'pool';
      state.groups = { type: 'pool', totalGroupRounds: poolRounds, groups: [] };
    }
    if (state.phase === 'pool') {
      const { pairs, freilosPlayer } = Formats.createRoundRobinPairing(state.players, state.currentRound);
      for (const { p1, p2 } of pairs) {
        state.matches.push({
          round: state.currentRound,
          p1: p1.id,
          p2: p2.id,
          winner: null,
          sets: null,
          bracket: 'pool',
        });
      }
      if (freilosPlayer) {
        state.matches.push({
          round: state.currentRound,
          p1: freilosPlayer.id,
          p2: null,
          winner: null,
          sets: null,
          bye: true,
          bracket: 'pool',
        });
      }
    }
    if (state.phase === 'tier' && state.format === Formats.GIANT_RR_BRACKETS) {
      advanceTierBrackets();
    }
  }

  function generateTierPhase() {
    const overallStandings = Berliner.computeStandings(state.players, state.matches);
    const tierSize = state.formatOptions.tierSize || 4;
    const tiers = globalThis.Groups.selectTierPlayers(overallStandings, tierSize);
    const poolRounds = state.formatOptions.poolRounds;
    let maxTierRounds = 0;
    if (state.format === Formats.GIANT_RR_BRACKETS) state.tierBrackets = [];
    for (let t = 0; t < tiers.length; t++) {
      const tierPlayers = tiers[t];
      if (tierPlayers.length < 2) continue;
      if (state.format === Formats.GIANT_RR_BRACKETS) {
        const bracket = globalThis.Knockout.createSingleEliminationBracket(tierPlayers);
        state.tierBrackets[t] = bracket;
        appendBracketMatches(bracket, 'tier', poolRounds, t);
        maxTierRounds = Math.max(maxTierRounds, bracket.totalRounds);
      } else {
        const groupStage = globalThis.Groups.createGroupStage(tierPlayers, { groupCount: 1 });
        for (const match of groupStage.groups[0].matches) {
          state.matches.push({
            round: poolRounds + match.round,
            p1: match.p1,
            p2: match.p2,
            winner: null,
            sets: null,
            bracket: 'tier',
            tier: t,
          });
        }
        maxTierRounds = Math.max(maxTierRounds, groupStage.totalGroupRounds);
      }
    }
    state.roundsTotal = poolRounds + maxTierRounds;
    state.currentRound = poolRounds + 1;
  }

  function advanceTierBrackets() {
    for (let t = 0; t < state.tierBrackets.length; t++) {
      advanceBracketRounds(state.tierBrackets[t], 'tier', t);
    }
  }

  function generateSingleMatchPairings() {
    if (state.players.length >= 2) {
      state.matches.push({
        round: 1,
        p1: state.players[0].id,
        p2: state.players[1].id,
        winner: null,
        sets: null,
      });
      state.roundsTotal = 1;
    }
  }

  function generateDoublesPairings() {
    const baseFormat = state.formatOptions.baseFormat || Formats.ROUND_ROBIN;
    if (baseFormat === Formats.ROUND_ROBIN) {
      const { pairs, freilosPlayer } = Formats.createRoundRobinPairing(state.teams, state.currentRound);
      for (const { p1, p2 } of pairs) {
        state.matches.push({ round: state.currentRound, p1: p1.id, p2: p2.id, winner: null, sets: null });
      }
      if (freilosPlayer) {
        state.matches.push({
          round: state.currentRound,
          p1: freilosPlayer.id,
          p2: null,
          winner: null,
          sets: null,
          bye: true,
        });
      }
    } else {
      const { pairs, freilosPlayer } = Berliner.createPairing(state.teams, state.matches);
      for (const { p1, p2 } of pairs) {
        state.matches.push({ round: state.currentRound, p1: p1.id, p2: p2.id, winner: null, sets: null });
      }
      if (freilosPlayer) {
        state.matches.push({
          round: state.currentRound,
          p1: freilosPlayer.id,
          p2: null,
          winner: freilosPlayer.id,
          sets: [3, 0],
        });
      }
    }
  }

  function render() {
    renderFormatBadge();
    renderMeta();
    renderTurnier();
    renderTabelle();
    renderVerlauf();
    renderMultiuser();
    renderMultiuserStatus();
  }

  function renderFormatBadge() {
    const el = document.getElementById('formatBadge');
    if (el) el.textContent = state.started ? Formats.label(state.format) : Formats.ALL_FORMATS.length + ' Turnierformate';
  }

  function renderMeta() {
    const el = document.getElementById('tournamentMeta');
    if (isReadOnly() && !guestHasState) {
      el.textContent = 'Zuschauer · warte auf Turnierdaten';
      return;
    }
    if (!state.started) {
      el.textContent = 'Kein Turnier gestartet';
      return;
    }
    const name = state.name ? state.name + ' · ' : '';
    let status;
    if (state.finished) {
      status = 'beendet';
    } else if (state.format === Formats.LADDER) {
      status = 'laufend';
    } else {
      status = 'Runde ' + state.currentRound + ' von ' + state.roundsTotal;
    }
    const entityLabel = state.format === Formats.DOUBLES ? 'Teams' : 'Spieler';
    const role = multiuserRole === 'host'
      ? ' · Host'
      : isReadOnly()
        ? ' · Live, nur ansehen'
        : '';
    el.textContent = name + status + ' · ' + activeEntities().length + ' ' + entityLabel + role;
  }

  function scoreLabel(m) {
    if (m.pending === true) return '—';
    if (m.bye === true) return 'Freilos';
    if (m.winner === null) return '';
    if (m.p2 === null) return 'Freilos';
    return m.sets ? m.sets[0] + ':' + m.sets[1] : '';
  }

  function resultText(m) {
    return scoreLabel(m) || 'offen';
  }

  function resultSelect(idx, m) {
    if (m.pending === true) {
      return '<span class="result-open">wartet auf Vorgänger</span>';
    }
    if (m.p2 === null) {
      return '<span class="freilos-cell">' + (m.bye === true ? 'Freilos (pausiert)' : 'Freilos (3:0)') + '</span>';
    }
    if (state.finished || isReadOnly()) {
      const className = m.winner === null ? 'result-open' : 'result-done';
      return '<span class="' + className + '">' + esc(resultText(m)) + '</span>';
    }
    const current = m.sets ? m.sets[0] + ':' + m.sets[1] : '';
    let options = '<option value=""' + (current === '' ? ' selected' : '') + '>offen</option>';
    for (const [label] of SCORE_OPTIONS) {
      options += '<option value="' + label + '"' + (current === label ? ' selected' : '') + '>' + label + '</option>';
    }
    return (
      '<select class="score-select form-select" data-result="' + idx + '">' +
      options +
      '</select>'
    );
  }

  function matchTableRows(round, editable) {
    return roundMatches(round)
      .map((x, i) => {
        const { m, idx } = x;
        if (m.pending === true) {
          return (
            '<tr class="match-row pending-row"><td class="table-no">Tisch ' + (i + 1) + '</td>' +
            '<td class="player-name" colspan="3">wartet auf vorherige Runde</td>' +
            '<td>' + resultSelect(idx, m) + '</td></tr>'
          );
        }
        if (m.p2 === null) {
          return (
            '<tr class="match-row"><td class="table-no">Tisch ' + (i + 1) + '</td>' +
            '<td class="player-name">' + esc(playerById(m.p1).name) + '</td>' +
            '<td class="vs">–</td>' +
            '<td class="freilos-cell">Freilos</td>' +
            '<td>' + (editable ? resultSelect(idx, m) : esc(resultText(m))) + '</td></tr>'
          );
        }
        const groupLabel = m.group !== undefined ? '<span class="badge rounded-pill group-badge">Gruppe ' + String.fromCharCode(65 + m.group) + '</span> ' : '';
        const bracketLabel = m.bracket && m.bracket !== 'main' && m.bracket !== 'group' && m.bracket !== 'pool'
          ? '<span class="badge rounded-pill bracket-badge">' + bracketLabelText(m.bracket) + '</span> '
          : '';
        return (
          '<tr class="match-row"><td class="table-no">Tisch ' + (i + 1) + '</td>' +
          '<td class="player-name">' + groupLabel + bracketLabel + esc(playerById(m.p1).name) + '</td>' +
          '<td class="vs">:</td>' +
          '<td class="player-name">' + esc(playerById(m.p2).name) + '</td>' +
          '<td>' + (editable ? resultSelect(idx, m) : esc(resultText(m))) + '</td></tr>'
        );
      })
      .join('');
  }

  function bracketLabelText(bracket) {
    const labels = {
      winners: 'Gewinner',
      losers: 'Verlierer',
      grandFinal: 'Finale',
      finals: 'Finalrunde',
      consolation: 'Trostrunde',
      tier: 'Stufe',
      ladder: 'Leiter',
    };
    return labels[bracket] || bracket;
  }

  function renderTurnier() {
    const el = document.getElementById('tab-turnier');
    if (isReadOnly() && !guestHasState) {
      el.innerHTML = '<div class="card"><h2>Warte auf den Host</h2><p class="hint">Sobald die Direktverbindung steht und der Host Daten sendet, erscheinen hier die aktuelle Runde und die Tabelle.</p></div>';
      return;
    }
    if (!state.started) {
      el.innerHTML = isReadOnly()
        ? '<div class="card"><h2>Noch kein Turnier gestartet</h2><p class="hint">Der Host hat noch kein Turnier freigegeben. Diese Ansicht aktualisiert sich automatisch.</p></div>'
        : setupHtml();
      return;
    }

    if (state.format === Formats.LADDER) {
      renderLadderTurnier(el);
      return;
    }

    let html = '';
    if (state.finished) {
      const st = standings();
      const champion = st[0] ? esc((st[0].player || st[0].team || {}).name || '') : '';
      html +=
        '<div class="card winner-banner"><h2>🏆 Turnier beendet</h2>' +
        '<p class="hint">Turniersieger: <strong>' + champion + '</strong> — die Endtabelle findest du im Tab „Tabelle“.</p></div>';
    } else {
      const done = roundMatches(state.currentRound).filter((x) => isMatchComplete(x.m) && !x.m.pending).length;
      const total = roundMatches(state.currentRound).filter((x) => !x.m.pending).length;
      const complete = total > 0 && done === total;
      const isLast = state.currentRound === state.roundsTotal;
      const closeControl = isReadOnly()
        ? '<span class="read-only-badge badge rounded-pill">Nur ansehen</span>'
        : '<button id="btnCloseRound" class="btn btn-primary"' + (complete ? '' : ' disabled') + '>' +
          (isLast ? 'Runde abschließen & Turnier beenden' : 'Runde abschließen & nächste auslosen') +
          '</button>';
      const hint = isReadOnly()
        ? 'Die Ergebnisse werden vom Host live übertragen.'
        : 'Ergebnis eintragen: 3:0–3:2 = Sieg Spieler 1, 0:3–2:3 = Sieg Spieler 2.';
      const phaseLabel = state.phase && state.phase !== 'main' ? ' · ' + phaseLabelText(state.phase) : '';
      html +=
        '<div class="card round-card"><div class="round-nav">' +
        '<div class="round-heading"><span class="card-kicker">Aktuelles Match</span>' +
        '<span class="round-title">Runde ' + state.currentRound + ' von ' + state.roundsTotal + phaseLabel + '</span></div>' +
        '<span class="round-progress">' + done + ' von ' + total + ' Spielen eingetragen</span>' +
        closeControl + '</div>' +
        '<div class="table-scroll table-responsive"><table class="table table-hover align-middle"><thead><tr><th></th><th>Spieler 1</th><th></th><th>Spieler 2</th><th>Ergebnis</th></tr></thead>' +
        '<tbody>' + matchTableRows(state.currentRound, !isReadOnly()) + '</tbody></table></div>' +
        '<p class="hint" style="margin-top:12px">' + hint + '</p>' +
        '</div>';
    }

    if (!state.finished && !isReadOnly() && Formats.supportsLateJoin(state.format)) {
      html +=
        '<div class="card"><h2>Spieler nachmelden</h2>' +
        '<p class="hint">Neue Spieler starten mit 0 Punkten und spielen ab der nächsten Runde mit.</p>' +
        '<div class="add-player row g-2 align-items-end">' +
        '<div class="col-12 col-sm-8 col-md-6 col-lg-4"><label class="form-label" for="addName">Name</label>' +
        '<input type="text" class="form-control" id="addName" placeholder="Vor- und Nachname"></div>' +
        '<div class="col-12 col-sm-4 col-md-auto"><button id="btnAddPlayer" class="btn btn-primary w-100">Hinzufügen</button></div></div></div>';
    }

    if (state.groups && state.groups.groups && state.groups.groups.length > 0) {
      html += renderGroupTables();
    }

    html += '<div class="card standings-card"><span class="card-kicker">Live-Wertung</span><h2>Aktuelle Tabelle</h2>' + standingsTable(standings()) + '</div>';
    el.innerHTML = html;
  }

  function phaseLabelText(phase) {
    const labels = {
      group: 'Gruppenphase',
      finals: 'Finalrunde',
      pool: 'Vorrunde',
      tier: 'Finalrunde',
      winners: 'Gewinner-Baum',
      losers: 'Verlierer-Baum',
      grandFinal: 'Finale',
      reset: 'Reset-Match',
    };
    return labels[phase] || phase;
  }

  function renderGroupTables() {
    if (!state.groups || !state.groups.groups) return '';
    let html = '<div class="card"><h2>Gruppen</h2><div class="row g-3">';
    for (const group of state.groups.groups) {
      const groupStandings = globalThis.Groups.computeGroupStandings(group, state.matches);
      html += '<div class="col-12 col-md-6 col-xl-4"><div class="card h-100"><h3>Gruppe ' + group.name + '</h3>';
      html += '<div class="table-scroll table-responsive"><table class="table table-sm table-hover align-middle"><thead><tr><th>Pl.</th><th>Name</th><th class="num">Pkt</th><th class="num">Sätze</th></tr></thead><tbody>';
      for (const row of groupStandings) {
        html += '<tr><td>' + row.rank + '</td><td>' + esc(row.player.name) + '</td><td class="num">' + row.matchPoints + '</td><td class="num">' + row.setsWon + ':' + row.setsLost + '</td></tr>';
      }
      html += '</tbody></table></div></div></div>';
    }
    html += '</div></div>';
    return html;
  }

  function renderLadderTurnier(el) {
    if (!state.ladder) {
      state.ladder = globalThis.Ladder.createLadder(state.players);
    }
    const ladderStandings = globalThis.Ladder.computeLadderStandings(state.ladder);
    let html = '<div class="card"><h2>Leiter</h2>' +
      '<p class="hint">Fordere einen Spieler in deiner Nähe heraus. Der Gewinner tauscht bei einem Sieg den Platz mit dem Verlierer (Kings Table).</p>';
    html += '<div class="table-scroll table-responsive"><table class="table table-hover align-middle"><thead><tr><th class="num">Pos.</th><th>Name</th><th class="num">Siege</th><th class="num">Niederl.</th><th class="num">Serie</th></tr></thead><tbody>';
    for (const row of ladderStandings) {
      const streakBadge = row.streak > 0
        ? '<span class="badge rounded-pill bg-success">' + row.streak + '× Sieg</span>'
        : row.streak < 0
          ? '<span class="badge rounded-pill bg-danger">' + Math.abs(row.streak) + '× Niederl.</span>'
          : '';
      html += '<tr><td class="num"><strong>' + row.position + '</strong></td><td>' + esc(row.player.name) + '</td><td class="num">' + row.wins + '</td><td class="num">' + row.losses + '</td><td class="num">' + streakBadge + '</td></tr>';
    }
    html += '</tbody></table></div></div>';

    if (!isReadOnly() && !state.finished) {
      html += '<div class="card"><h2>Ergebnis eintragen</h2>' +
        '<div class="row g-3 align-items-end">' +
        '<div class="col-12 col-md-4"><label class="form-label" for="ladderWinner">Sieger</label><select class="form-select" id="ladderWinner">' +
        state.players.map((p) => '<option value="' + p.id + '">' + esc(p.name) + '</option>').join('') +
        '</select></div>' +
        '<div class="col-12 col-md-4"><label class="form-label" for="ladderLoser">Verlierer</label><select class="form-select" id="ladderLoser">' +
        state.players.map((p) => '<option value="' + p.id + '">' + esc(p.name) + '</option>').join('') +
        '</select></div>' +
        '<div class="col-12 col-md-4"><button id="btnRecordLadder" class="btn btn-primary w-100">Ergebnis eintragen</button></div>' +
        '</div></div>';
    }

    el.innerHTML = html;
  }

  function formatDescription(format) {
    return Formats.description(format);
  }

  function formatHelperHtml() {
    return (
      '<div class="card format-helper-card"><span class="card-kicker">Format-Finder</span><h2>Welches Format passt?</h2>' +
      '<p class="hint">Gib Spielerzahl und verfügbare Zeit an. Die Schätzung berücksichtigt Tische und Spieldauer: Reicht die Zeit für alle Paarungen, wird „Jeder gegen jeden“ empfohlen, sonst das Berliner System mit passender Rundenzahl.</p>' +
      '<div class="row g-3 align-items-end">' +
      '<div class="col-6 col-md-3"><label class="form-label" for="helperPlayers">Spieler</label><input type="number" class="form-control" id="helperPlayers" min="3" value="' + (state.players.length || 8) + '"></div>' +
      '<div class="col-6 col-md-3"><label class="form-label" for="helperMinutes">Zeit in Minuten</label><input type="number" class="form-control" id="helperMinutes" min="1" value="60"></div>' +
      '<div class="col-6 col-md-3"><label class="form-label" for="helperTables">Tische</label><input type="number" class="form-control" id="helperTables" min="1" value="1"></div>' +
      '<div class="col-6 col-md-3"><label class="form-label" for="helperMatchMinutes">Minuten pro Spiel</label><input type="number" class="form-control" id="helperMatchMinutes" min="1" value="15"></div>' +
      '<div class="col-12 col-md-auto"><button type="button" id="btnRecommend" class="btn btn-outline-primary w-100">Empfehlung berechnen</button></div>' +
      '</div><div id="recommendation" class="mt-3" aria-live="polite"></div></div>'
    );
  }

  function formatOptionsHtml(format) {
    switch (format) {
      case Formats.SINGLE_ELIMINATION:
        return (
          '<div class="col-12 col-md-6 col-xl-4 format-opt"><label class="form-check-label" for="optConsolation">' +
          '<input type="checkbox" class="form-check-input" id="optConsolation"> Trostrunde für Erstrunden-Verlierer</label></div>'
        );
      case Formats.GROUPS_KNOCKOUT:
        return (
          '<div class="col-6 col-md-3 format-opt"><label class="form-label" for="optGroupCount">Gruppen (auto = leer)</label>' +
          '<input type="number" class="form-control" id="optGroupCount" min="2" max="8" placeholder="auto"></div>' +
          '<div class="col-6 col-md-3 format-opt"><label class="form-label" for="optQualifiers">Qualifikanten/Gruppe</label>' +
          '<select class="form-select" id="optQualifiers"><option value="1">1 (Gruppensieger)</option><option value="2">2 (Sieger + Zweiter)</option></select></div>' +
          '<div class="col-6 col-md-3 format-opt"><label class="form-label" for="optSeeding">Setzliste</label>' +
          '<select class="form-select" id="optSeeding"><option value="snake">Schlange</option><option value="rank">Nach Rang</option><option value="random">Zufall</option></select></div>'
        );
      case Formats.GROUP_MEDALS:
        return (
          '<div class="col-6 col-md-3 format-opt"><label class="form-label" for="optGroupCount">Gruppen (auto = leer)</label>' +
          '<input type="number" class="form-control" id="optGroupCount" min="2" max="8" placeholder="auto"></div>' +
          '<div class="col-6 col-md-3 format-opt"><label class="form-label" for="optSeeding">Setzliste</label>' +
          '<select class="form-select" id="optSeeding"><option value="snake">Schlange</option><option value="rank">Nach Rang</option><option value="random">Zufall</option></select></div>'
        );
      case Formats.GIANT_RR_BRACKETS:
      case Formats.GIANT_RR_GROUPS:
        return (
          '<div class="col-6 col-md-3 format-opt"><label class="form-label" for="optTierSize">Stufengröße</label>' +
          '<input type="number" class="form-control" id="optTierSize" min="2" max="8" value="4"></div>'
        );
      case Formats.DOUBLES:
        return (
          '<div class="col-12 col-md-6 format-opt"><label class="form-label" for="optBaseFormat">Zugrundeliegendes Format</label>' +
          '<select class="form-select" id="optBaseFormat"><option value="roundRobin">Jeder gegen jeden</option><option value="berliner">Berliner System</option></select></div>'
        );
      default:
        return '';
    }
  }

  function setupHtml() {
    const formatOptions = Formats.ALL_FORMATS.map((f) =>
      '<option value="' + f + '"' + (state.format === f ? ' selected' : '') + '>' + Formats.label(f) + '</option>'
    ).join('');
    const needsRounds = Formats.hasFixedRounds(state.format) && state.format !== Formats.ROUND_ROBIN;
    const isDoubles = state.format === Formats.DOUBLES;
    const playerLabel = isDoubles ? 'Teams (ein Team pro Zeile, Spieler mit = getrennt)' : 'Spieler (ein Name pro Zeile, Reihenfolge = Setzliste)';
    const playerPlaceholder = isDoubles ? 'Anna Müller=Berta Schmidt&#10;Clara Neu=David Alt&#10;...' : 'Max Mustermann&#10;Erika Musterfrau&#10;...';
    const playerValue = isDoubles
      ? esc((state.teams || []).map((t) => t.players.map((p) => p.name).join('=')).join('\n'))
      : esc((state.players || []).map((p) => p.name).join('\n'));

    return (
      formatHelperHtml() +
      '<div class="card setup-card"><span class="card-kicker">Dein nächstes Turnier</span><h2>Turnier anlegen</h2>' +
      '<p class="hint">Namen eintragen, Format wählen und direkt die erste Runde auslosen.</p>' +
      '<div class="form-grid row g-3 align-items-end">' +
      '<div class="col-12"><label class="form-label" for="tName">Turniername</label><input type="text" class="form-control" id="tName" placeholder="z. B. Vereinsturnier Sommersaison" value="' + esc(state.name) + '"></div>' +
      '<div class="col-12 col-md-6 col-xl-4"><label class="form-label" for="tFormat">Format</label><select class="form-select" id="tFormat">' + formatOptions + '</select></div>' +
      '<div class="col-12 col-md-6 col-xl-4" id="tRoundsGroup"' + (needsRounds ? '' : ' hidden') + '><label class="form-label" for="tRounds">Runden</label><input type="number" class="form-control" id="tRounds" min="1" max="30" value="' + state.roundsTotal + '"></div>' +
      '<div id="formatOptionsContainer" class="contents">' + formatOptionsHtml(state.format) + '</div>' +
      '<div class="col-12 col-md-auto"><button id="btnStart" class="btn btn-primary w-100">Turnier starten</button></div>' +
      '</div>' +
      '<p id="tFormatDescription" class="hint mt-3">' + formatDescription(state.format) + '</p>' +
      '<div class="mt-3"><label class="form-label" for="tPlayers" id="tPlayersLabel">' + playerLabel + '</label>' +
      '<textarea class="form-control" id="tPlayers" rows="7" placeholder="' + playerPlaceholder + '">' + playerValue + '</textarea></div>' +
      '<p class="hint mb-0 mt-2" id="tPlayerHint">Mindestens 3 Spieler. Die Rundenzahl ergibt sich je nach Format aus der Spielerzahl oder wird manuell festgelegt.</p>' +
      '</div>'
    );
  }

  function updateSetupFormatVisibility() {
    const formatInput = document.getElementById('tFormat');
    const roundsGroup = document.getElementById('tRoundsGroup');
    if (!formatInput || !roundsGroup) return;
    const format = formatInput.value;
    const needsRounds = Formats.hasFixedRounds(format) && format !== Formats.ROUND_ROBIN;
    roundsGroup.hidden = !needsRounds;
    document.getElementById('tFormatDescription').textContent = formatDescription(format);
    const optionsContainer = document.getElementById('formatOptionsContainer');
    if (optionsContainer) {
      optionsContainer.innerHTML = formatOptionsHtml(format);
    }
    const isDoubles = format === Formats.DOUBLES;
    const playerLabel = document.getElementById('tPlayersLabel');
    if (playerLabel) {
      playerLabel.textContent = isDoubles
        ? 'Teams (ein Team pro Zeile, Spieler mit = getrennt)'
        : 'Spieler (ein Name pro Zeile, Reihenfolge = Setzliste)';
    }
    const playerInput = document.getElementById('tPlayers');
    if (playerInput) {
      playerInput.placeholder = isDoubles
        ? 'Anna Müller=Berta Schmidt\nClara Neu=David Alt\n...'
        : 'Max Mustermann\nErika Musterfrau\n...';
    }
  }

  function recommendFormat() {
    const playerCount = Number(document.getElementById('helperPlayers').value);
    const availableMinutes = Number(document.getElementById('helperMinutes').value);
    const tables = Number(document.getElementById('helperTables').value);
    const matchMinutes = Number(document.getElementById('helperMatchMinutes').value);
    try {
      const result = Formats.recommendFormat(playerCount, availableMinutes, tables, matchMinutes);
      const el = document.getElementById('recommendation');
      el.dataset.format = result.format || '';
      el.dataset.rounds = String(result.rounds);
      if (!result.format) {
        el.innerHTML = '<div class="alert alert-warning mb-0"><strong>Kein Format passt in die verfügbare Zeit.</strong><br>Jeder gegen jeden benötigt ca. ' + result.roundRobinMinutes + ' Minuten, schon eine Runde im Berliner System ca. ' + result.berlinerRoundMinutes + ' Minuten. Bitte mehr Zeit oder Tische einplanen.</div>';
        return;
      }
      const rounds = result.rounds + (result.rounds === 1 ? ' Runde' : ' Runden');
      const explanation = result.format === Formats.ROUND_ROBIN
        ? 'Alle Spieler spielen einmal gegeneinander; die verfügbare Zeit reicht aus.'
        : 'Jeder gegen jeden benötigt ca. ' + result.roundRobinMinutes + ' Minuten und passt daher nicht in die verfügbare Zeit.';
      el.innerHTML = '<div class="alert alert-success"><strong>Empfehlung: ' + Formats.label(result.format) + ' mit ' + rounds + '</strong><br>Ca. ' + result.estimatedMinutes + ' Minuten. ' + explanation + '<br><button type="button" id="btnApplyRecommendation" class="btn btn-sm btn-primary mt-2">Empfehlung übernehmen</button></div>';
    } catch (error) {
      toast('Bitte gültige Angaben zu Spielern, Zeit, Tischen und Spieldauer machen.');
    }
  }

  function applyRecommendation() {
    const recommendation = document.getElementById('recommendation');
    if (!recommendation.dataset.format) return;
    document.getElementById('tFormat').value = recommendation.dataset.format;
    document.getElementById('tRounds').value = recommendation.dataset.rounds;
    updateSetupFormatVisibility();
    toast('Empfehlung übernommen.');
  }

  function standingsTable(rows) {
    const body = rows
      .map((r) => {
        const freilosBadge = r.freilos > 0 ? '<span class="badge-freilos badge rounded-pill">' + r.freilos + '× Freilos</span>' : '';
        const rowClass = r.rank === 1 ? ' class="leader"' : '';
        const name = r.player ? r.player.name : (r.team ? r.team.name : '?');
        const eliminatedBadge = r.eliminated ? '<span class="badge rounded-pill bg-secondary">ausgeschieden</span>' : '';
        return (
          '<tr' + rowClass + '>' +
          '<td class="standing-pos">' + r.rank + '</td>' +
          '<td class="player-cell">' + esc(name) + freilosBadge + eliminatedBadge + '</td>' +
          '<td class="num"><strong>' + r.points + '</strong></td>' +
          '<td class="num">' + (r.buchholz !== undefined ? r.buchholz : '–') + '</td>' +
          '<td class="num">' + r.setsWon + ':' + r.setsLost + '</td>' +
          '<td class="num">' + r.wins + '</td>' +
          '<td class="num">' + r.losses + '</td>' +
          '</tr>'
        );
      })
      .join('');
    return (
      '<div class="table-scroll table-responsive"><table class="table table-hover align-middle"><thead><tr>' +
      '<th class="num">Pl.</th><th>Name</th><th class="num">Punkte</th><th class="num">Buchholz</th>' +
      '<th class="num">Sätze</th><th class="num">Siege</th><th class="num">Niederl.</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table></div>'
    );
  }

  function renderTabelle() {
    const el = document.getElementById('tab-tabelle');
    if (isReadOnly() && !guestHasState) {
      el.innerHTML = '<div class="card"><h2>Tabelle</h2><p class="hint">Warte auf die Live-Daten vom Host.</p></div>';
      return;
    }
    if (!state.started) {
      el.innerHTML = '<div class="card"><h2>Tabelle</h2><p class="hint">' + (isReadOnly() ? 'Der Host hat noch kein Turnier gestartet.' : 'Bitte zuerst ein Turnier starten.') + '</p></div>';
      return;
    }

    if (state.format === Formats.LADDER && state.ladder) {
      const ladderStandings = globalThis.Ladder.computeLadderStandings(state.ladder);
      let html = '<div class="card"><h2>Leiter' + (state.finished ? ' (Endstand)' : '') + '</h2>';
      html += '<div class="table-scroll table-responsive"><table class="table table-hover align-middle"><thead><tr><th class="num">Pos.</th><th>Name</th><th class="num">Siege</th><th class="num">Niederl.</th><th class="num">Sätze</th><th class="num">Serie</th></tr></thead><tbody>';
      for (const row of ladderStandings) {
        const streakText = row.streak > 0 ? '+' + row.streak : String(row.streak);
        html += '<tr><td class="num"><strong>' + row.position + '</strong></td><td>' + esc(row.player.name) + '</td><td class="num">' + row.wins + '</td><td class="num">' + row.losses + '</td><td class="num">' + row.setsWon + ':' + row.setsLost + '</td><td class="num">' + streakText + '</td></tr>';
      }
      html += '</tbody></table></div></div>';
      el.innerHTML = html;
      return;
    }

    if (state.groups && state.groups.groups && state.groups.groups.length > 0) {
      let html = '<div class="card"><h2>Gruppen' + (state.finished ? ' (Endstand)' : '') + '</h2>';
      html += '<p class="hint">Rangfolge in der Gruppe: Matchpunkte (Sieg = 2, Niederlage = 1) · direkter Vergleich · Satzdifferenz · Setzposition.</p><div class="row g-3">';
      for (const group of state.groups.groups) {
        const groupStandings = globalThis.Groups.computeGroupStandings(group, state.matches);
        html += '<div class="col-12 col-md-6 col-xl-4"><div class="card h-100"><h3>Gruppe ' + group.name + '</h3>';
        html += '<div class="table-scroll table-responsive"><table class="table table-sm table-hover align-middle"><thead><tr><th>Pl.</th><th>Name</th><th class="num">MP</th><th class="num">Sätze</th><th class="num">S/N</th></tr></thead><tbody>';
        for (const row of groupStandings) {
          const medal = state.format === Formats.GROUP_MEDALS && state.finished
            ? row.rank === 1 ? '🥇 ' : row.rank === 2 ? '🥈 ' : row.rank === 3 ? '🥉 ' : ''
            : '';
          html += '<tr><td>' + medal + row.rank + '</td><td>' + esc(row.player.name) + '</td><td class="num">' + row.matchPoints + '</td><td class="num">' + row.setsWon + ':' + row.setsLost + '</td><td class="num">' + row.wins + '/' + row.losses + '</td></tr>';
        }
        html += '</tbody></table></div></div></div>';
      }
      html += '</div></div>';
      el.innerHTML = html;
      return;
    }

    el.innerHTML = '<div class="card standings-card"><span class="card-kicker">Alle Platzierungen</span><h2>Tabelle' + (state.finished ? ' (Endstand)' : '') + '</h2>' +
      '<p class="hint">Rangfolge: Punkte · Buchholz (Punkte der Gegner) · Satzverhältnis · Setzposition.</p>' +
      standingsTable(standings()) + '</div>';
  }

  function renderVerlauf() {
    const el = document.getElementById('tab-verlauf');
    if (isReadOnly() && !guestHasState) {
      el.innerHTML = '<div class="card"><h2>Verlauf</h2><p class="hint">Warte auf die Live-Daten vom Host.</p></div>';
      return;
    }
    if (!state.started) {
      el.innerHTML = '<div class="card"><h2>Verlauf</h2><p class="hint">' + (isReadOnly() ? 'Der Host hat noch kein Turnier gestartet.' : 'Bitte zuerst ein Turnier starten.') + '</p></div>';
      return;
    }
    const rounds = [];
    for (const m of state.matches) {
      if (!rounds.includes(m.round)) rounds.push(m.round);
    }
    rounds.sort((a, b) => a - b);
    let html = '<div class="card history-card"><span class="card-kicker">Jeder Ballwechsel</span><h2>Verlauf</h2>' +
      '<p class="hint">' + (isReadOnly() ? 'Live-Verlauf vom Host — im Zuschauer-Modus nicht veränderbar.' : 'Abgeschlossene Ergebnisse können hier korrigiert werden — Tabelle und Buchholz rechnen sofort neu.') + '</p>';
    for (const r of rounds) {
      const label = r === state.currentRound && !state.finished
        ? 'Runde ' + r + ' (läuft)'
        : 'Runde ' + r;
      html += '<div class="history-round"><h3>' + label + '</h3>' +
        '<div class="table-scroll table-responsive"><table class="table table-hover align-middle"><thead><tr><th></th><th>Spieler 1</th><th></th><th>Spieler 2</th><th>Ergebnis</th></tr></thead>' +
        '<tbody>' + matchTableRows(r, !isReadOnly() && (!state.finished || r !== state.currentRound)) + '</tbody></table></div></div>';
    }
    html += '</div>';
    el.innerHTML = html;
  }

  function renderMultiuserStatus() {
    const el = document.getElementById('multiuserStatus');
    const importButton = document.getElementById('btnImport');
    const resetButton = document.getElementById('btnReset');
    const waitingForGuest = isReadOnly() && !guestHasState;
    if (importButton) importButton.hidden = isReadOnly();
    if (resetButton) resetButton.hidden = isReadOnly();
    for (const id of ['btnExport', 'btnCsv', 'btnPrint']) {
      const button = document.getElementById(id);
      if (button) button.disabled = waitingForGuest;
    }
    if (!multiuserRole) {
      el.hidden = true;
      el.textContent = '';
      el.className = 'connection-status badge rounded-pill';
      return;
    }
    el.hidden = false;
    if (multiuserRole === 'host') {
      const pending = multiuserPeers.pending > 0 ? ' · ' + multiuserPeers.pending + ' Kopplung aktiv' : '';
      el.textContent = 'Host · ' + multiuserPeers.connected + ' Zuschauer live' + pending;
      el.className = 'connection-status badge rounded-pill ' + (multiuserPeers.connected > 0 ? 'connected' : 'pending');
      return;
    }
    const status = guestConnected
      ? guestHasState ? 'Live · nur ansehen' : 'Verbunden · warte auf Daten'
      : guestHasState
        ? 'Verbindung getrennt · letzter Stand'
        : guestAnswerCode ? 'Antwort-QR bereit · warte auf Host' : 'Zuschauer · nicht verbunden';
    el.textContent = status;
    el.className = 'connection-status badge rounded-pill ' + (guestConnected ? 'connected' : 'pending');
  }

  function renderMultiuser() {
    const el = document.getElementById('tab-multiuser');
    if (!multiuserRole) {
      el.innerHTML =
        '<div class="card"><h2>Multiuser · QR & serverlos</h2>' +
        '<p class="hint">Verbinde das Erfassungsgerät direkt mit den Handys. Die Turnierdaten laufen per WebRTC von Gerät zu Gerät; ein Account oder Signaling-Server ist nicht nötig.</p>' +
        '<div class="role-actions">' +
        '<button id="btnHostMode" class="btn btn-primary">Turnier teilen (Host)</button>' +
        '<button id="btnGuestMode" class="btn btn-outline-primary">Als Zuschauer verbinden</button>' +
        '</div></div>' +
        '<div class="card"><h2>So funktioniert die QR-Kopplung</h2>' +
        '<ol class="steps"><li>Am Host ein Turnier starten, „Turnier teilen“ und danach „Handy per QR koppeln“ wählen.</li>' +
        '<li>Auf dem Handy „Als Zuschauer verbinden“ und „QR-Code scannen“ wählen. Den Offer-QR vom Host scannen.</li>' +
        '<li>Das Handy zeigt einen Antwort-QR. Am Host „Antwort-QR scannen“ wählen und diesen Code scannen.</li>' +
        '<li>Sobald die Direktverbindung steht, erscheinen neue Ergebnisse automatisch auf dem Handy.</li></ol>' +
        '<p class="hint">Für jedes Handy wird eine eigene Kopplung mit zwei QR-Codes erstellt. Kamera-Zugriff benötigt HTTPS oder localhost. Alternativ kannst du weiterhin Textcodes verwenden. Am besten funktioniert die Verbindung im selben WLAN; der Host muss eingeschaltet bleiben und diesen Tab geöffnet lassen.</p></div>';
      return;
    }
    if (multiuserRole === 'host') {
      renderHostPanel(el);
      return;
    }
    renderGuestPanel(el);
  }

  function renderHostPanel(el) {
    const busy = multiuserBusy ? ' disabled' : '';
    const inviteDisabled = multiuserBusy || pendingInvite ? ' disabled' : '';
    let html =
      '<div class="card"><div class="panel-heading"><h2>Host · zentrale Erfassung</h2>' +
      '<span class="read-only-badge badge rounded-pill">Nur du änderst Ergebnisse</span></div>' +
      '<p class="hint">Die Ergebnisse werden nach jeder Änderung an alle verbundenen Zuschauer gesendet.</p>' +
      '<p class="connection-line"><strong>' + multiuserPeers.connected + '</strong> Zuschauer verbunden' +
      (multiuserPeers.pending ? ' · ' + multiuserPeers.pending + ' Kopplung(en) aktiv' : '') + '</p>' +
      '<div class="role-actions">' +
      '<button id="btnNewInvite" class="btn btn-primary"' + inviteDisabled + '>' +
      (multiuserBusy ? 'QR-Code wird erstellt …' : pendingInvite ? 'Kopplung aktiv' : 'Handy per QR koppeln') + '</button>' +
      '<button id="btnLeaveMultiuser" class="btn btn-outline-secondary">Multiuser beenden</button></div></div>';
    if (pendingInvite) {
      html +=
        '<div class="card"><h2>1. Offer-QR auf dem Handy scannen</h2>' +
        '<p class="hint">Auf dem Handy „Als Zuschauer verbinden“ und „QR-Code scannen“ wählen. Dann diesen Code mit der Kamera scannen.</p>' +
        '<div id="offerQr" class="qr-code mx-auto" role="img" aria-label="Offer-QR-Code"></div>' +
        '<details class="text-code-details"><summary>Offer-Textcode stattdessen</summary>' +
        '<label class="form-label" for="offerCode">Offer-Code für dieses Handy</label>' +
        '<textarea class="signal-code form-control" autocapitalize="off" autocomplete="off" spellcheck="false" id="offerCode" readonly>' + esc(pendingInvite.code) + '</textarea>' +
        '<div class="role-actions"><button data-copy-target="offerCode" class="btn btn-outline-secondary">Offer-Textcode kopieren</button></div></details></div>' +
        '<div class="card"><h2>2. Antwort-QR vom Handy scannen</h2>' +
        '<p class="hint">Das Handy zeigt nach dem ersten Scan einen Antwort-QR. Diesen Code jetzt mit dieser Kamera scannen.</p>' +
        '<div class="role-actions">' +
        '<button id="btnScanAnswerQr" class="btn btn-primary"' + busy + '>Antwort-QR scannen</button>' +
        '<button id="btnCancelInvite" class="btn btn-outline-secondary">Kopplung abbrechen</button></div>' +
        '<details class="text-code-details"><summary>Antwort-Textcode stattdessen</summary>' +
        '<label class="form-label" for="answerInput">Antwortcode vom Handy</label>' +
        '<textarea class="signal-code form-control" autocapitalize="off" autocomplete="off" spellcheck="false" id="answerInput" placeholder="Antwortcode hier einfügen"></textarea>' +
        '<div class="role-actions"><button id="btnAcceptAnswer" class="btn btn-primary"' + busy + '>Antwort-Textcode übernehmen</button></div></details></div>';
    } else {
      html +=
        '<div class="card"><h2>Nächstes Handy</h2>' +
        '<p class="hint">Sobald eine Kopplung abgeschlossen ist, kannst du mit „Handy per QR koppeln“ ein weiteres Gerät hinzufügen.</p></div>';
    }
    el.innerHTML = html;
    if (pendingInvite) mountQr('offerQr', pendingInvite.qrCode || pendingInvite.code);
  }

  function renderGuestPanel(el) {
    const status = guestConnected
      ? guestHasState ? 'Live verbunden · alle Änderungen kommen vom Host.' : 'Direktverbindung steht · warte auf die ersten Turnierdaten.'
      : guestHasState
        ? 'Verbindung getrennt · der letzte empfangene Stand bleibt sichtbar.'
        : guestAnswerCode ? 'Antwort-QR erstellt · der Host scannt ihn jetzt.' : 'Noch nicht mit einem Host verbunden.';
    let html =
      '<div class="card"><div class="panel-heading"><h2>Zuschauer · Live auf dem Handy</h2>' +
      '<span class="read-only-badge badge rounded-pill">Nur ansehen</span></div>' +
      '<p class="hint">Du kannst Runde, Tabelle und Verlauf verfolgen, aber keine Ergebnisse oder Spieler ändern.</p>' +
      '<p class="connection-line">' + status + '</p>' +
      '<div class="role-actions"><button id="btnLeaveMultiuser" class="btn btn-outline-secondary">Zurück zum lokalen Modus</button></div></div>';
    if (guestHasState) {
      html += guestConnected
        ? '<div class="card"><h2>Live-Ansicht aktiv</h2><p class="hint">Wechsle oben zu „Turnier“, „Tabelle“ oder „Verlauf“. Neue Host-Daten werden automatisch übernommen.</p></div>'
        : '<div class="card"><h2>Letzter empfangener Stand</h2><p class="hint">Die Verbindung ist getrennt. Für weitere Updates bitte den Multiuser-Modus verlassen und neu koppeln.</p></div>';
    } else if (guestAnswerCode) {
      html +=
        '<div class="card"><h2>Antwort-QR dem Host zeigen</h2>' +
        '<p class="hint">Am Host jetzt „Antwort-QR scannen“ wählen und diesen Code mit der Kamera scannen. Danach wird die Direktverbindung aufgebaut.</p>' +
        '<div id="answerQr" class="qr-code mx-auto" role="img" aria-label="Antwort-QR-Code"></div>' +
        '<details class="text-code-details"><summary>Antwort-Textcode stattdessen</summary>' +
        '<label class="form-label" for="answerCode">Dein Antwortcode</label>' +
        '<textarea class="signal-code form-control" autocapitalize="off" autocomplete="off" spellcheck="false" id="answerCode" readonly>' + esc(guestAnswerCode) + '</textarea>' +
        '<div class="role-actions"><button data-copy-target="answerCode" class="btn btn-outline-secondary">Antwort-Textcode kopieren</button></div></details></div>';
    } else {
      html +=
        '<div class="card"><h2>Mit QR-Code verbinden</h2>' +
        '<p class="hint">Scanne den Offer-QR, den der Host unter „Handy per QR koppeln“ anzeigt. Danach erscheint hier dein Antwort-QR.</p>' +
        '<div class="role-actions"><button id="btnScanOfferQr" class="btn btn-primary btn-lg"' + (multiuserBusy ? ' disabled' : '') + '>QR-Code scannen</button></div>' +
        '<details class="text-code-details"><summary>Mit Textcode verbinden</summary>' +
        '<label class="form-label" for="offerInput">Offer-Code vom Host</label>' +
        '<textarea class="signal-code form-control" autocapitalize="off" autocomplete="off" spellcheck="false" id="offerInput" placeholder="Offer-Code hier einfügen"></textarea>' +
        '<div class="role-actions"><button id="btnJoin" class="btn btn-primary"' + (multiuserBusy ? ' disabled' : '') + '>' +
        (multiuserBusy ? 'Antwortcode wird erstellt …' : 'Antwortcode erstellen') + '</button></div></details></div>';
    }
    el.innerHTML = html;
    if (guestAnswerCode && !guestHasState) mountQr('answerQr', guestAnswerQrCode || guestAnswerCode);
  }

  function parsePlayers(text) {
    const names = text
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    return names.map((name, i) => ({ id: makeId(), name, seed: i + 1 }));
  }

  function parseTeams(text) {
    const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
    return lines.map((line, i) => {
      const parts = line.split('=').map((s) => s.trim()).filter(Boolean);
      const players = parts.map((name, pi) => ({
        id: makeId() + '_' + pi,
        name,
        seed: i * 2 + pi + 1,
      }));
      return {
        id: 'team_' + (i + 1) + '_' + makeId(),
        name: players.map((p) => p.name).join(' / '),
        players,
        seed: i + 1,
      };
    });
  }

  function collectFormatOptions(format) {
    const options = {};
    switch (format) {
      case Formats.SINGLE_ELIMINATION: {
        const consolation = document.getElementById('optConsolation');
        options.consolation = consolation ? consolation.checked : false;
        break;
      }
      case Formats.GROUPS_KNOCKOUT:
      case Formats.GROUP_MEDALS: {
        const groupCount = document.getElementById('optGroupCount');
        const qualifiers = document.getElementById('optQualifiers');
        const seeding = document.getElementById('optSeeding');
        if (groupCount && groupCount.value) options.groupCount = parseInt(groupCount.value, 10);
        if (qualifiers) options.qualifiersPerGroup = parseInt(qualifiers.value, 10);
        if (seeding) options.seeding = seeding.value;
        break;
      }
      case Formats.GIANT_RR_BRACKETS:
      case Formats.GIANT_RR_GROUPS: {
        const tierSize = document.getElementById('optTierSize');
        if (tierSize && tierSize.value) options.tierSize = parseInt(tierSize.value, 10);
        break;
      }
      case Formats.DOUBLES: {
        const baseFormat = document.getElementById('optBaseFormat');
        if (baseFormat) options.baseFormat = baseFormat.value;
        break;
      }
    }
    return options;
  }

  function startTournament() {
    if (isReadOnly()) return;
    const name = document.getElementById('tName').value.trim();
    const format = document.getElementById('tFormat').value || Formats.BERLINER;
    const rounds = parseInt(document.getElementById('tRounds').value, 10);
    const formatOptions = collectFormatOptions(format);

    if (!Formats.isValidFormat(format)) {
      toast('Bitte ein gültiges Turnierformat auswählen.');
      return;
    }

    if (format === Formats.DOUBLES) {
      const teams = parseTeams(document.getElementById('tPlayers').value);
      if (teams.length < 2) {
        toast('Mindestens 2 Teams werden benötigt.');
        return;
      }
      state = defaultState();
      state.name = name;
      state.format = format;
      state.formatOptions = formatOptions;
      state.teams = teams;
      state.players = teams.flatMap((t) => t.players);
      state.roundsTotal = Formats.roundsFor(formatOptions.baseFormat || Formats.ROUND_ROBIN, teams.length);
      state.started = true;
      state.currentRound = 1;
      generatePairings();
      toast('Turnier gestartet — Runde 1 wurde ausgelost.');
      render();
      return;
    }

    if (format === Formats.SINGLE_MATCH) {
      const players = parsePlayers(document.getElementById('tPlayers').value);
      if (players.length < 2) {
        toast('Genau 2 Spieler werden benötigt.');
        return;
      }
      state = defaultState();
      state.name = name;
      state.format = format;
      state.players = players.slice(0, 2);
      state.roundsTotal = 1;
      state.started = true;
      state.currentRound = 1;
      generatePairings();
      toast('Einzelspiel gestartet.');
      render();
      return;
    }

    const players = parsePlayers(document.getElementById('tPlayers').value);
    const minPlayers = format === Formats.SINGLE_ELIMINATION || format === Formats.DOUBLE_ELIMINATION ? 2 : 3;
    if (players.length < minPlayers) {
      toast('Mindestens ' + minPlayers + ' Spieler werden benötigt.');
      return;
    }

    if (Formats.hasFixedRounds(format) && format !== Formats.ROUND_ROBIN && format !== Formats.LADDER) {
      if (!Number.isInteger(rounds) || rounds < 1 || rounds > 30) {
        toast('Rundenzahl muss zwischen 1 und 30 liegen.');
        return;
      }
    }

    state = defaultState();
    state.name = name;
    state.format = format;
    state.formatOptions = formatOptions;
    state.players = players;

    if (format === Formats.LADDER) {
      state.roundsTotal = 0;
      state.ladder = globalThis.Ladder.createLadder(players);
      state.started = true;
      state.currentRound = 0;
      save();
      toast('Leiter gestartet — ' + players.length + ' Spieler eingetragen.');
      render();
      return;
    }

    state.roundsTotal = Formats.hasFixedRounds(format) && format !== Formats.ROUND_ROBIN
      ? rounds
      : Formats.roundsFor(format, players.length, formatOptions);
    state.started = true;
    state.currentRound = 1;
    generatePairings();
    toast('Turnier gestartet — Runde 1 wurde ausgelost.');
    render();
  }

  function closeRound() {
    if (isReadOnly()) return;
    if (!playableRoundComplete(state.currentRound)) {
      toast('Es sind noch nicht alle Ergebnisse eingetragen.');
      return;
    }

    if (state.format === Formats.SINGLE_ELIMINATION || state.format === Formats.DOUBLE_ELIMINATION) {
      advanceBracket();
    }

    if (state.format === Formats.DOUBLE_ELIMINATION && advanceDoubleEliminationPhase()) return;

    if (state.format === Formats.GIANT_RR_BRACKETS && state.phase === 'tier') {
      advanceTierBrackets();
    }

    if (state.format === Formats.GROUPS_KNOCKOUT && state.phase === 'group') {
      const groupRounds = state.groups.totalGroupRounds;
      if (state.currentRound >= groupRounds) {
        state.phase = 'finals';
        generateFinalsFromGroups();
        save();
        render();
        toast('Gruppenphase beendet — Finalrunde startet.');
        return;
      }
    }

    if (state.format === Formats.GIANT_RR_BRACKETS || state.format === Formats.GIANT_RR_GROUPS) {
      if (state.phase === 'pool' && state.currentRound >= state.formatOptions.poolRounds) {
        state.phase = 'tier';
        generateTierPhase();
        save();
        render();
        toast('Vorrunde beendet — Finalrunde startet.');
        return;
      }
    }

    if (state.currentRound >= state.roundsTotal) {
      state.finished = true;
      save();
      toast('Turnier beendet!');
    } else {
      state.currentRound += 1;
      generatePairings();
      toast('Runde ' + state.currentRound + ' wurde ausgelost.');
    }
    render();
  }

  function setResult(idx, value) {
    if (isReadOnly()) return;
    const m = state.matches[idx];
    if (!m || m.p2 === null || m.pending === true) return;
    const opt = SCORE_OPTIONS.find(([label]) => label === value);
    if (!opt) {
      m.winner = null;
      m.sets = null;
    } else {
      const [, s1, s2] = opt;
      m.sets = [s1, s2];
      m.winner = s1 > s2 ? m.p1 : m.p2;
    }
    if (state.format === Formats.SINGLE_ELIMINATION || state.format === Formats.DOUBLE_ELIMINATION) {
      advanceBracket();
    }
    if (state.format === Formats.GROUPS_KNOCKOUT && state.phase === 'finals') {
      advanceFinalsBracket();
    }
    if (state.format === Formats.GIANT_RR_BRACKETS && state.phase === 'tier') {
      advanceTierBrackets();
    }
    save();
    render();
  }

  function addPlayer() {
    if (isReadOnly() || !Formats.supportsLateJoin(state.format)) return;
    const input = document.getElementById('addName');
    const name = input.value.trim();
    if (!name) {
      toast('Bitte einen Namen eingeben.');
      return;
    }
    const newPlayer = { id: makeId(), name, seed: state.players.length + 1 };
    state.players.push(newPlayer);
    if (state.format === Formats.LADDER && state.ladder) {
      globalThis.Ladder.addPlayerToLadder(state.ladder, newPlayer);
    }
    save();
    toast(name + ' wurde hinzugefügt.');
    render();
    const newInput = document.getElementById('addName');
    if (newInput) newInput.focus();
  }

  function recordLadderMatch() {
    if (isReadOnly() || state.format !== Formats.LADDER) return;
    const winnerId = document.getElementById('ladderWinner').value;
    const loserId = document.getElementById('ladderLoser').value;
    if (winnerId === loserId) {
      toast('Sieger und Verlierer müssen unterschiedlich sein.');
      return;
    }
    if (!state.ladder) {
      state.ladder = globalThis.Ladder.createLadder(state.players);
    }
    globalThis.Ladder.recordLadderMatch(state.ladder, winnerId, loserId, [3, 0]);
    state.matches.push({
      round: state.matches.length + 1,
      p1: winnerId,
      p2: loserId,
      winner: winnerId,
      sets: [3, 0],
      bracket: 'ladder',
    });
    save();
    toast('Ergebnis eingetragen — Leiter aktualisiert.');
    render();
  }

  function download(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function slug() {
    return (state.name || 'tischtennis-turnier')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'tischtennis-turnier';
  }

  function exportJson() {
    if (isReadOnly() && !guestHasState) {
      toast('Noch keine Live-Daten vom Host empfangen.');
      return;
    }
    download(slug() + '.json', JSON.stringify(state, null, 2), 'application/json');
  }

  function exportCsv() {
    if (isReadOnly() && !guestHasState) {
      toast('Noch keine Live-Daten vom Host empfangen.');
      return;
    }
    if (!state.started) {
      toast('Kein aktives Turnier.');
      return;
    }
    const sep = ';';
    const lines = [
      ['Pl.', 'Name', 'Punkte', 'Buchholz', 'Saetze', 'Siege', 'Niederlagen', 'Freilose'].join(sep),
    ];
    for (const r of standings()) {
      const name = r.player ? r.player.name : (r.team ? r.team.name : '?');
      lines.push([
        r.rank,
        '"' + name.replace(/"/g, '""') + '"',
        r.points,
        r.buchholz !== undefined ? r.buchholz : '',
        r.setsWon + ':' + r.setsLost,
        r.wins,
        r.losses,
        r.freilos || 0,
      ].join(sep));
    }
    download(slug() + '-tabelle.csv', '\ufeff' + lines.join('\r\n'), 'text/csv');
  }

  function importJson(file) {
    if (isReadOnly()) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!isValidState(parsed)) {
          throw new Error('ungültiges Format');
        }
        state = normalizeState(parsed);
        save();
        toast('Turnier importiert.');
        render();
      } catch (e) {
        toast('Import fehlgeschlagen: keine gültige Turnierdatei.');
      }
    };
    reader.readAsText(file);
  }

  function resetTournament() {
    if (isReadOnly()) return;
    if (state.started && !confirm('Turnier wirklich löschen und neu anlegen?')) return;
    state = defaultState();
    localStorage.removeItem(STORAGE_KEY);
    broadcastState();
    render();
  }

  document.getElementById('tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab');
    if (!btn) return;
    document.querySelectorAll('.tab').forEach((t) => {
      const active = t === btn;
      t.classList.toggle('active', active);
      if (active) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });
    const hero = document.getElementById('hero');
    if (hero) hero.hidden = btn.dataset.tab !== 'turnier';
    for (const id of ['turnier', 'tabelle', 'verlauf', 'multiuser']) {
      document.getElementById('tab-' + id).hidden = id !== btn.dataset.tab;
    }
  });

  document.addEventListener('click', (e) => {
    const t = e.target;
    const copyTarget = t.dataset && t.dataset.copyTarget;
    if (copyTarget) {
      copyCode(copyTarget);
    } else if (t.id === 'btnStart') startTournament();
    else if (t.id === 'btnRecommend') recommendFormat();
    else if (t.id === 'btnApplyRecommendation') applyRecommendation();
    else if (t.id === 'btnCloseRound') closeRound();
    else if (t.id === 'btnAddPlayer') addPlayer();
    else if (t.id === 'btnRecordLadder') recordLadderMatch();
    else if (t.id === 'btnExport') exportJson();
    else if (t.id === 'btnCsv') exportCsv();
    else if (t.id === 'btnPrint') window.print();
    else if (t.id === 'btnReset') resetTournament();
    else if (t.id === 'btnImport') document.getElementById('importFile').click();
    else if (t.id === 'btnHostMode') startHostMode();
    else if (t.id === 'btnGuestMode') startGuestMode();
    else if (t.id === 'btnLeaveMultiuser') leaveMultiuser();
    else if (t.id === 'btnNewInvite') createInvite();
    else if (t.id === 'btnAcceptAnswer') acceptInviteAnswer();
    else if (t.id === 'btnCancelInvite') cancelInvite();
    else if (t.id === 'btnJoin') joinGuest();
    else if (t.id === 'btnScanOfferQr') openQrScanner('offer');
    else if (t.id === 'btnScanAnswerQr') openQrScanner('answer');
    else if (t.id === 'btnQrScannerCancel') closeQrScanner();
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.result !== undefined) {
      setResult(parseInt(t.dataset.result, 10), t.value);
    } else if (t.id === 'tFormat') {
      updateSetupFormatVisibility();
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id !== 'tPlayers') return;
    const count = e.target.value.split('\n').map((name) => name.trim()).filter(Boolean).length;
    if (count > 0) document.getElementById('helperPlayers').value = String(count);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !state.started) {
      if (e.target.id === 'tName' || e.target.id === 'tRounds') startTournament();
    }
    if (e.key === 'Enter' && e.target.id === 'addName') addPlayer();
  });

  const qrModalElement = document.getElementById('qrScannerModal');
  if (qrModalElement) {
    qrModalElement.addEventListener('hidden.bs.modal', () => {
      stopQrScanner();
      qrScanTarget = null;
    });
  }

  document.getElementById('importFile').addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) importJson(e.target.files[0]);
    e.target.value = '';
  });

  render();
})();
