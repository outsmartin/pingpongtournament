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
    roundsTotal: 5,
    started: false,
    finished: false,
    players: [],
    matches: [],
    currentRound: 0,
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
      return parsed;
    } catch (e) {
      return defaultState();
    }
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
    state = incoming;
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
    return state.players.find((p) => p.id === id) || { id, name: '?' };
  }

  function makeId() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function standings() {
    return Berliner.computeStandings(state.players, state.matches);
  }

  function roundMatches(round) {
    return state.matches
      .map((m, idx) => ({ m, idx }))
      .filter((x) => x.m.round === round);
  }

  function roundComplete(round) {
    return roundMatches(round).every((x) => x.m.winner !== null);
  }

  function generatePairings() {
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
    save();
  }

  function render() {
    renderMeta();
    renderTurnier();
    renderTabelle();
    renderVerlauf();
    renderMultiuser();
    renderMultiuserStatus();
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
    const status = state.finished
      ? 'beendet'
      : 'Runde ' + state.currentRound + ' von ' + state.roundsTotal;
    const role = multiuserRole === 'host'
      ? ' · Host'
      : isReadOnly()
        ? ' · Live, nur ansehen'
        : '';
    el.textContent = name + status + ' · ' + state.players.length + ' Spieler' + role;
  }

  function scoreLabel(m) {
    if (m.winner === null) return '';
    if (m.p2 === null) return 'Freilos';
    return m.sets ? m.sets[0] + ':' + m.sets[1] : '';
  }

  function resultText(m) {
    return scoreLabel(m) || 'offen';
  }

  function resultSelect(idx, m) {
    if (m.p2 === null) {
      return '<span class="freilos-cell">Freilos (3:0)</span>';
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
        if (m.p2 === null) {
          return (
            '<tr class="match-row"><td class="table-no">Tisch ' + (i + 1) + '</td>' +
            '<td class="player-name">' + esc(playerById(m.p1).name) + '</td>' +
            '<td class="vs">–</td>' +
            '<td class="freilos-cell">Freilos</td>' +
            '<td>' + (editable ? resultSelect(idx, m) : esc(resultText(m))) + '</td></tr>'
          );
        }
        return (
          '<tr class="match-row"><td class="table-no">Tisch ' + (i + 1) + '</td>' +
          '<td class="player-name">' + esc(playerById(m.p1).name) + '</td>' +
          '<td class="vs">:</td>' +
          '<td class="player-name">' + esc(playerById(m.p2).name) + '</td>' +
          '<td>' + (editable ? resultSelect(idx, m) : esc(resultText(m))) + '</td></tr>'
        );
      })
      .join('');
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
    let html = '';
    if (state.finished) {
      const st = standings();
      const champion = st[0] ? esc(st[0].player.name) : '';
      html +=
        '<div class="card winner-banner"><h2>🏆 Turnier beendet</h2>' +
        '<p class="hint">Turniersieger: <strong>' + champion + '</strong> — die Endtabelle findest du im Tab „Tabelle“.</p></div>';
    } else {
      const done = roundMatches(state.currentRound).filter((x) => x.m.winner !== null).length;
      const total = roundMatches(state.currentRound).length;
      const complete = done === total && total > 0;
      const isLast = state.currentRound === state.roundsTotal;
      const closeControl = isReadOnly()
        ? '<span class="read-only-badge badge rounded-pill">Nur ansehen</span>'
        : '<button id="btnCloseRound" class="btn btn-primary"' + (complete ? '' : ' disabled') + '>' +
          (isLast ? 'Runde abschließen & Turnier beenden' : 'Runde abschließen & nächste auslosen') +
          '</button>';
      const hint = isReadOnly()
        ? 'Die Ergebnisse werden vom Host live übertragen.'
        : 'Ergebnis eintragen: 3:0–3:2 = Sieg Spieler 1, 0:3–2:3 = Sieg Spieler 2.';
      html +=
        '<div class="card"><div class="round-nav">' +
        '<span class="round-title">Runde ' + state.currentRound + ' von ' + state.roundsTotal + '</span>' +
        '<span class="progress">' + done + ' von ' + total + ' Spielen eingetragen</span>' +
        closeControl + '</div>' +
        '<div class="table-scroll table-responsive"><table class="table table-hover align-middle"><thead><tr><th></th><th>Spieler 1</th><th></th><th>Spieler 2</th><th>Ergebnis</th></tr></thead>' +
        '<tbody>' + matchTableRows(state.currentRound, !isReadOnly()) + '</tbody></table></div>' +
        '<p class="hint" style="margin-top:12px">' + hint + '</p>' +
        '</div>';
    }
    if (!state.finished && !isReadOnly()) {
      html +=
        '<div class="card"><h2>Spieler nachmelden</h2>' +
        '<p class="hint">Neue Spieler starten mit 0 Punkten und spielen ab der nächsten Runde mit.</p>' +
        '<div class="add-player row g-2 align-items-end">' +
        '<div class="col-12 col-sm-8 col-md-6 col-lg-4"><label class="form-label" for="addName">Name</label>' +
        '<input type="text" class="form-control" id="addName" placeholder="Vor- und Nachname"></div>' +
        '<div class="col-12 col-sm-4 col-md-auto"><button id="btnAddPlayer" class="btn btn-primary w-100">Hinzufügen</button></div></div></div>';
    }
    html += '<div class="card"><h2>Aktuelle Tabelle</h2>' + standingsTable(standings()) + '</div>';
    el.innerHTML = html;
  }

  function setupHtml() {
    return (
      '<div class="card"><h2>Turnier anlegen</h2>' +
      '<p class="hint">Berliner System: Nach jeder Runde werden Spieler mit gleichen Punkten untereinander per Los gepaart. ' +
      'Gegner treffen nicht zweimal aufeinander, bei ungeradem Feld erhält der schwächste Spieler ein Freilos (3:0-Sätze, zählt als Sieg).</p>' +
      '<div class="form-grid row g-3 align-items-end">' +
      '<div class="col-12 col-md-8 col-xl-9"><label class="form-label" for="tName">Turniername</label><input type="text" class="form-control" id="tName" placeholder="z. B. Vereinsturnier Sommersaison" value="' + esc(state.name) + '"></div>' +
      '<div class="col-12 col-md-4 col-xl-3"><label class="form-label" for="tRounds">Runden</label><input type="number" class="form-control" id="tRounds" min="1" max="15" value="' + state.roundsTotal + '"></div>' +
      '<div class="col-12 col-md-auto"><button id="btnStart" class="btn btn-primary w-100">Turnier starten</button></div>' +
      '</div>' +
      '<div class="mt-3"><label class="form-label" for="tPlayers">Spieler (ein Name pro Zeile, Reihenfolge = Setzliste)</label>' +
      '<textarea class="form-control" id="tPlayers" rows="7" placeholder="Max Mustermann&#10;Erika Musterfrau&#10;...">' + esc((state.players || []).map((p) => p.name).join('\n')) + '</textarea></div>' +
      '<p class="hint mb-0 mt-2">Mindestens 3 Spieler. Empfohlene Rundenzahl: etwa die Hälfte der Spielerzahl (z. B. 5 Runden bei 8–12 Spielern).</p>' +
      '</div>'
    );
  }

  function standingsTable(rows) {
    const body = rows
      .map((r) => {
        const freilosBadge = r.freilos > 0 ? '<span class="badge-freilos badge rounded-pill">' + r.freilos + '× Freilos</span>' : '';
        const rowClass = r.rank === 1 ? ' class="leader"' : '';
        return (
          '<tr' + rowClass + '>' +
          '<td class="standing-pos">' + r.rank + '</td>' +
          '<td class="player-cell">' + esc(r.player.name) + freilosBadge + '</td>' +
          '<td class="num"><strong>' + r.points + '</strong></td>' +
          '<td class="num">' + r.buchholz + '</td>' +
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
    el.innerHTML = '<div class="card"><h2>Tabelle' + (state.finished ? ' (Endstand)' : '') + '</h2>' +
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
    let html = '<div class="card"><h2>Verlauf</h2>' +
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

  function startTournament() {
    if (isReadOnly()) return;
    const name = document.getElementById('tName').value.trim();
    const rounds = parseInt(document.getElementById('tRounds').value, 10);
    const players = parsePlayers(document.getElementById('tPlayers').value);
    if (players.length < 3) {
      toast('Mindestens 3 Spieler werden benötigt.');
      return;
    }
    if (!Number.isInteger(rounds) || rounds < 1 || rounds > 15) {
      toast('Rundenzahl muss zwischen 1 und 15 liegen.');
      return;
    }
    state = defaultState();
    state.name = name;
    state.roundsTotal = rounds;
    state.players = players;
    state.started = true;
    state.currentRound = 1;
    generatePairings();
    toast('Turnier gestartet — Runde 1 wurde ausgelost.');
    render();
  }

  function closeRound() {
    if (isReadOnly()) return;
    if (!roundComplete(state.currentRound)) {
      toast('Es sind noch nicht alle Ergebnisse eingetragen.');
      return;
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
    if (!m || m.p2 === null) return;
    const opt = SCORE_OPTIONS.find(([label]) => label === value);
    if (!opt) {
      m.winner = null;
      m.sets = null;
    } else {
      const [, s1, s2] = opt;
      m.sets = [s1, s2];
      m.winner = s1 > s2 ? m.p1 : m.p2;
    }
    save();
    render();
  }

  function addPlayer() {
    if (isReadOnly()) return;
    const input = document.getElementById('addName');
    const name = input.value.trim();
    if (!name) {
      toast('Bitte einen Namen eingeben.');
      return;
    }
    state.players.push({ id: makeId(), name, seed: state.players.length + 1 });
    save();
    toast(name + ' wurde für die nächste Runde gemeldet.');
    render();
    const newInput = document.getElementById('addName');
    if (newInput) newInput.focus();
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
      lines.push([
        r.rank,
        '"' + r.player.name.replace(/"/g, '""') + '"',
        r.points,
        r.buchholz,
        r.setsWon + ':' + r.setsLost,
        r.wins,
        r.losses,
        r.freilos,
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
        state = parsed;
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
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === btn));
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
    else if (t.id === 'btnCloseRound') closeRound();
    else if (t.id === 'btnAddPlayer') addPlayer();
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
    }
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
