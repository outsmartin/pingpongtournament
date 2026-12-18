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

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.players) || !Array.isArray(parsed.matches)) {
        return defaultState();
      }
      return parsed;
    } catch (e) {
      return defaultState();
    }
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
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
  }

  function renderMeta() {
    const el = document.getElementById('tournamentMeta');
    if (!state.started) {
      el.textContent = 'Kein Turnier gestartet';
      return;
    }
    const name = state.name ? state.name + ' · ' : '';
    const status = state.finished
      ? 'beendet'
      : 'Runde ' + state.currentRound + ' von ' + state.roundsTotal;
    el.textContent = name + status + ' · ' + state.players.length + ' Spieler';
  }

  function scoreLabel(m) {
    if (m.winner === null) return '';
    if (m.p2 === null) return 'Freilos';
    return m.sets ? m.sets[0] + ':' + m.sets[1] : '';
  }

  function resultSelect(idx, m) {
    if (m.p2 === null) {
      return '<span class="freilos-cell">Freilos (3:0)</span>';
    }
    if (state.finished) {
      return '<span class="result-done">' + esc(scoreLabel(m)) + '</span>';
    }
    const current = m.sets ? m.sets[0] + ':' + m.sets[1] : '';
    let options = '<option value=""' + (current === '' ? ' selected' : '') + '>offen</option>';
    for (const [label] of SCORE_OPTIONS) {
      options += '<option value="' + label + '"' + (current === label ? ' selected' : '') + '>' + label + '</option>';
    }
    return (
      '<select class="score-select" data-result="' + idx + '">' +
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
            '<td>' + (editable ? resultSelect(idx, m) : esc(scoreLabel(m))) + '</td></tr>'
          );
        }
        return (
          '<tr class="match-row"><td class="table-no">Tisch ' + (i + 1) + '</td>' +
          '<td class="player-name">' + esc(playerById(m.p1).name) + '</td>' +
          '<td class="vs">:</td>' +
          '<td class="player-name">' + esc(playerById(m.p2).name) + '</td>' +
          '<td>' + (editable ? resultSelect(idx, m) : esc(scoreLabel(m))) + '</td></tr>'
        );
      })
      .join('');
  }

  function renderTurnier() {
    const el = document.getElementById('tab-turnier');
    if (!state.started) {
      el.innerHTML = setupHtml();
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
      html +=
        '<div class="card"><div class="round-nav">' +
        '<span class="round-title">Runde ' + state.currentRound + ' von ' + state.roundsTotal + '</span>' +
        '<span class="progress">' + done + ' von ' + total + ' Spielen eingetragen</span>' +
        '<button id="btnCloseRound" class="primary"' + (complete ? '' : ' disabled') + '>' +
        (isLast ? 'Runde abschließen & Turnier beenden' : 'Runde abschließen & nächste auslosen') +
        '</button></div>' +
        '<table><thead><tr><th></th><th>Spieler 1</th><th></th><th>Spieler 2</th><th>Ergebnis</th></tr></thead>' +
        '<tbody>' + matchTableRows(state.currentRound, true) + '</tbody></table>' +
        '<p class="hint" style="margin-top:12px">Ergebnis eintragen: 3:0–3:2 = Sieg Spieler 1, 0:3–2:3 = Sieg Spieler 2.</p>' +
        '</div>';
    }
    if (!state.finished) {
      html +=
        '<div class="card"><h2>Spieler nachmelden</h2>' +
        '<p class="hint">Neue Spieler starten mit 0 Punkten und spielen ab der nächsten Runde mit.</p>' +
        '<div class="add-player"><div><label for="addName">Name</label>' +
        '<input type="text" id="addName" placeholder="Vor- und Nachname"></div>' +
        '<button id="btnAddPlayer" class="primary">Hinzufügen</button></div></div>';
    }
    html += '<div class="card"><h2>Aktuelle Tabelle</h2>' + standingsTable(standings()) + '</div>';
    el.innerHTML = html;
  }

  function setupHtml() {
    return (
      '<div class="card"><h2>Turnier anlegen</h2>' +
      '<p class="hint">Berliner System: Nach jeder Runde werden Spieler mit gleichen Punkten untereinander per Los gepaart. ' +
      'Gegner treffen nicht zweimal aufeinander, bei ungeradem Feld erhält der schwächste Spieler ein Freilos (2:0-Sätze, zählt als Sieg).</p>' +
      '<div class="form-grid">' +
      '<div><label for="tName">Turniername</label><input type="text" id="tName" placeholder="z. B. Vereinsturnier Sommersaison" value="' + esc(state.name) + '"></div>' +
      '<div><label for="tRounds">Runden</label><input type="number" id="tRounds" min="1" max="15" value="' + state.roundsTotal + '"></div>' +
      '<div><button id="btnStart" class="primary">Turnier starten</button></div>' +
      '</div>' +
      '<label for="tPlayers">Spieler (ein Name pro Zeile, Reihenfolge = Setzliste)</label>' +
      '<textarea id="tPlayers" placeholder="Max Mustermann&#10;Erika Musterfrau&#10;...">' + esc((state.players || []).map((p) => p.name).join('\n')) + '</textarea>' +
      '<p class="hint" style="margin-top:8px">Mindestens 3 Spieler. Empfohlene Rundenzahl: etwa die Hälfte der Spielerzahl (z. B. 5 Runden bei 8–12 Spielern).</p>' +
      '</div>'
    );
  }

  function standingsTable(rows) {
    const body = rows
      .map((r) => {
        const freilosBadge = r.freilos > 0 ? '<span class="badge-freilos">' + r.freilos + '× Freilos</span>' : '';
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
      '<table><thead><tr>' +
      '<th class="num">Pl.</th><th>Name</th><th class="num">Punkte</th><th class="num">Buchholz</th>' +
      '<th class="num">Sätze</th><th class="num">Siege</th><th class="num">Niederl.</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table>'
    );
  }

  function renderTabelle() {
    const el = document.getElementById('tab-tabelle');
    if (!state.started) {
      el.innerHTML = '<div class="card"><h2>Tabelle</h2><p class="hint">Bitte zuerst ein Turnier starten.</p></div>';
      return;
    }
    el.innerHTML = '<div class="card"><h2>Tabelle' + (state.finished ? ' (Endstand)' : '') + '</h2>' +
      '<p class="hint">Rangfolge: Punkte · Buchholz (Punkte der Gegner) · Satzverhältnis · Setzposition.</p>' +
      standingsTable(standings()) + '</div>';
  }

  function renderVerlauf() {
    const el = document.getElementById('tab-verlauf');
    if (!state.started) {
      el.innerHTML = '<div class="card"><h2>Verlauf</h2><p class="hint">Bitte zuerst ein Turnier starten.</p></div>';
      return;
    }
    const rounds = [];
    for (const m of state.matches) {
      if (!rounds.includes(m.round)) rounds.push(m.round);
    }
    rounds.sort((a, b) => a - b);
    let html = '<div class="card"><h2>Verlauf</h2>' +
      '<p class="hint">Abgeschlossene Ergebnisse können hier korrigiert werden — Tabelle und Buchholz rechnen sofort neu.</p>';
    for (const r of rounds) {
      const label = r === state.currentRound && !state.finished
        ? 'Runde ' + r + ' (läuft)'
        : 'Runde ' + r;
      html += '<div class="history-round"><h3>' + label + '</h3>' +
        '<table><thead><tr><th></th><th>Spieler 1</th><th></th><th>Spieler 2</th><th>Ergebnis</th></tr></thead>' +
        '<tbody>' + matchTableRows(r, !state.finished || r !== state.currentRound) + '</tbody></table></div>';
    }
    html += '</div>';
    el.innerHTML = html;
  }

  function parsePlayers(text) {
    const names = text
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    return names.map((name, i) => ({ id: makeId(), name, seed: i + 1 }));
  }

  function startTournament() {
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
    download(slug() + '.json', JSON.stringify(state, null, 2), 'application/json');
  }

  function exportCsv() {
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
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.players) || !Array.isArray(parsed.matches)) {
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
    if (state.started && !confirm('Turnier wirklich löschen und neu anlegen?')) return;
    state = defaultState();
    localStorage.removeItem(STORAGE_KEY);
    render();
  }

  document.getElementById('tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab');
    if (!btn) return;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === btn));
    for (const id of ['turnier', 'tabelle', 'verlauf']) {
      document.getElementById('tab-' + id).hidden = id !== btn.dataset.tab;
    }
  });

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.id === 'btnStart') startTournament();
    else if (t.id === 'btnCloseRound') closeRound();
    else if (t.id === 'btnAddPlayer') addPlayer();
    else if (t.id === 'btnExport') exportJson();
    else if (t.id === 'btnCsv') exportCsv();
    else if (t.id === 'btnPrint') window.print();
    else if (t.id === 'btnReset') resetTournament();
    else if (t.id === 'btnImport') document.getElementById('importFile').click();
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

  document.getElementById('importFile').addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) importJson(e.target.files[0]);
    e.target.value = '';
  });

  render();
})();
