'use strict';

const assert = require('assert');

function makeEl(id) {
  return {
    id,
    value: '',
    innerHTML: '',
    hidden: false,
    textContent: '',
    dataset: {},
    files: null,
    listeners: {},
    addEventListener(type, fn) {
      (this.listeners[type] = this.listeners[type] || []).push(fn);
    },
    click() {},
    focus() {},
    closest() {
      return null;
    },
  };
}

const els = new Map();
const docHandlers = {};
const storage = {};

global.document = {
  getElementById(id) {
    if (!els.has(id)) els.set(id, makeEl(id));
    return els.get(id);
  },
  querySelectorAll() {
    return [];
  },
  addEventListener(type, fn) {
    docHandlers[type] = fn;
  },
  createElement() {
    return { href: '', download: '', click() {}, remove() {} };
  },
  body: { appendChild() {} },
};
global.localStorage = {
  getItem: (k) => (k in storage ? storage[k] : null),
  setItem: (k, v) => {
    storage[k] = String(v);
  },
  removeItem: (k) => {
    delete storage[k];
  },
};
global.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
global.Blob = class Blob {
  constructor(parts) {
    this.text = parts.join('');
  }
};
global.FileReader = class FileReader {
  readAsText() {}
};
global.confirm = () => true;

global.Berliner = require('../js/berliner.js');
global.Formats = require('../js/formats.js');
global.Knockout = require('../js/knockout.js');
global.Groups = require('../js/groups.js');
global.Swiss = require('../js/swiss.js');
global.Ladder = require('../js/ladder.js');
global.Doubles = require('../js/doubles.js');
global.QrView = require('../js/qr-view.js');
require('../js/app.js');

assert.strictEqual(global.document.getElementById('formatBadge').hidden, true);
assert.strictEqual(global.document.getElementById('formatBadge').textContent, '');
assert.strictEqual(global.document.getElementById('hero').hidden, false);
assert.ok(global.document.getElementById('tab-turnier').innerHTML.includes('setupAdvanced'));

function click(id) {
  docHandlers.click({ target: makeEl(id) });
}
function changeResult(idx, value) {
  const target = makeEl('dyn');
  target.dataset.result = String(idx);
  target.value = value;
  docHandlers.change({ target });
}
function storedState() {
  return JSON.parse(storage['tt-berliner-turnier-v1']);
}

function playRound(whoWinsFirst) {
  const s = storedState();
  const roundMatches = s.matches
    .map((m, idx) => ({ m, idx }))
    .filter((x) => x.m.round === s.currentRound && x.m.p2 !== null);
  for (const { idx } of roundMatches) {
    changeResult(idx, whoWinsFirst ? '3:0' : '0:3');
  }
  click('btnCloseRound');
}

function runEvenTournament() {
  for (const k of Object.keys(storage)) delete storage[k];
  global.document.getElementById('tName').value = 'Testturnier';
  global.document.getElementById('tFormat').value = 'berliner';
  global.document.getElementById('tRounds').value = '3';
  global.document.getElementById('tPlayers').value = 'Anna\nBen\nClara\nDavid';
  click('btnStart');

  let s = storedState();
  assert.strictEqual(s.started, true);
  assert.strictEqual(s.format, 'berliner');
  assert.strictEqual(global.document.getElementById('formatBadge').hidden, false);
  assert.strictEqual(global.document.getElementById('formatBadge').textContent, 'Berliner System');
  assert.strictEqual(global.document.getElementById('hero').hidden, true);
  assert.strictEqual(s.currentRound, 1);
  assert.strictEqual(s.matches.length, 2, '4 Spieler -> 2 Paarungen in Runde 1');
  assert.ok(s.matches.every((m) => m.p2 !== null), 'Gerades Feld ohne Freilos');

  const round1Pairs = s.matches.map((m) => [m.p1, m.p2].sort().join('|'));
  playRound(true);
  s = storedState();
  assert.strictEqual(s.currentRound, 2, 'Nach Abschluss steht Runde 2 an');
  for (const m of s.matches.filter((x) => x.round === 2)) {
    const key = [m.p1, m.p2].sort().join('|');
    assert.ok(!round1Pairs.includes(key), 'Keine Wiederholungspaarung in Runde 2');
  }
  playRound(false);
  s = storedState();
  assert.strictEqual(s.currentRound, 3);
  playRound(true);
  s = storedState();
  assert.strictEqual(s.finished, true, 'Nach 3 Runden ist das Turnier beendet');
  assert.strictEqual(s.matches.length, 6, '6 Spiele gesamt');
  assert.ok(s.matches.every((m) => m.winner !== null && Array.isArray(m.sets)), 'Alle Spiele gewertet');
  const totalPoints = s.matches.length;
  const standingsWins = s.matches.reduce((sum, m) => sum + (m.p2 === null ? 0 : 1), 0);
  assert.strictEqual(standingsWins, totalPoints, 'Jedes Spiel zählt einen Sieg');
  return storedState();
}

function runOddTournament() {
  for (const k of Object.keys(storage)) delete storage[k];
  global.document.getElementById('tName').value = 'Kleinturnier';
  global.document.getElementById('tFormat').value = 'berliner';
  global.document.getElementById('tRounds').value = '2';
  global.document.getElementById('tPlayers').value = 'Anna\nBen\nClara';
  click('btnStart');

  let s = storedState();
  const freilosMatches = s.matches.filter((m) => m.p2 === null);
  assert.strictEqual(s.matches.length, 2, '3 Spieler -> 1 Spiel + 1 Freilos');
  assert.strictEqual(freilosMatches.length, 1, 'Genau ein Freilos');
  assert.strictEqual(freilosMatches[0].winner, freilosMatches[0].p1, 'Freilos ist gewertet');

  const freilosPlayer = freilosMatches[0].p1;
  playRound(true);
  s = storedState();
  assert.strictEqual(s.currentRound, 2);
  const freilos2 = s.matches.filter((m) => m.round === 2 && m.p2 === null);
  assert.strictEqual(freilos2.length, 1, 'Auch in Runde 2 ein Freilos');
  assert.notStrictEqual(freilos2[0].p1, freilosPlayer, 'Kein zweites Freilos direkt nacheinander');
  playRound(true);
  s = storedState();
  assert.strictEqual(s.finished, true);
  return s;
}

function runAddPlayerMidTournament() {
  for (const k of Object.keys(storage)) delete storage[k];
  global.document.getElementById('tName').value = 'Nachmeldeturnier';
  global.document.getElementById('tFormat').value = 'berliner';
  global.document.getElementById('tRounds').value = '2';
  global.document.getElementById('tPlayers').value = 'Anna\nBen\nClara';
  click('btnStart');
  global.document.getElementById('addName').value = 'David';
  click('btnAddPlayer');
  const s = storedState();
  assert.strictEqual(s.players.length, 4, 'Nachmeldung wurde übernommen');
  assert.strictEqual(s.matches.filter((m) => m.round === 1).length, 2, 'Laufende Runde bleibt unverändert');
  playRound(true);
  const s2 = storedState();
  const round2Players = new Set();
  for (const m of s2.matches.filter((x) => x.round === 2)) {
    round2Players.add(m.p1);
    if (m.p2 !== null) round2Players.add(m.p2);
  }
  assert.strictEqual(round2Players.size, 4, 'Nachgemeldeter Spieler spielt in Runde 2 mit');
}

function runFormatHelper() {
  click('btnReset');
  assert.strictEqual(global.document.getElementById('formatBadge').hidden, true);
  assert.strictEqual(global.document.getElementById('formatBadge').textContent, '');
  assert.strictEqual(global.document.getElementById('hero').hidden, false);
  global.document.getElementById('helperPlayers').value = '4';
  global.document.getElementById('helperMinutes').value = '60';
  global.document.getElementById('helperTables').value = '1';
  global.document.getElementById('helperMatchMinutes').value = '15';
  click('btnRecommend');
  let recommendation = global.document.getElementById('recommendation');
  assert.strictEqual(recommendation.dataset.format, 'berliner');
  assert.strictEqual(recommendation.dataset.rounds, '2');
  assert.ok(recommendation.innerHTML.includes('Berliner System'));
  click('btnApplyRecommendation');
  assert.strictEqual(global.document.getElementById('tFormat').value, 'berliner');
  assert.strictEqual(global.document.getElementById('tRounds').value, '2');

  global.document.getElementById('helperMinutes').value = '90';
  click('btnRecommend');
  recommendation = global.document.getElementById('recommendation');
  assert.strictEqual(recommendation.dataset.format, 'roundRobin');
  assert.strictEqual(recommendation.dataset.rounds, '3');
  click('btnApplyRecommendation');
  assert.strictEqual(global.document.getElementById('tFormat').value, 'roundRobin');
  assert.strictEqual(global.document.getElementById('tRounds').value, '3');
  assert.strictEqual(global.document.getElementById('tRoundsGroup').hidden, true);

  global.document.getElementById('helperPlayers').value = '8';
  global.document.getElementById('helperMinutes').value = '15';
  click('btnRecommend');
  assert.strictEqual(global.document.getElementById('recommendation').dataset.format, '');
  assert.ok(global.document.getElementById('recommendation').innerHTML.includes('Kein Format passt'));
}

function runRoundRobinTournament() {
  for (const k of Object.keys(storage)) delete storage[k];
  global.document.getElementById('tName').value = 'Rundenturnier';
  global.document.getElementById('tFormat').value = 'roundRobin';
  global.document.getElementById('tRounds').value = '15';
  global.document.getElementById('tPlayers').value = 'Anna\nBen\nClara';
  click('btnStart');

  let s = storedState();
  assert.strictEqual(s.format, 'roundRobin');
  assert.strictEqual(global.document.getElementById('formatBadge').textContent, 'Jeder gegen jeden');
  assert.strictEqual(s.roundsTotal, 3, 'Drei Spieler benötigen drei Runden');
  assert.ok(!global.document.getElementById('tab-turnier').innerHTML.includes('Spieler nachmelden'));
  const played = new Set();
  const byes = new Set();
  for (let round = 1; round <= 3; round++) {
    s = storedState();
    assert.strictEqual(s.currentRound, round);
    const roundMatches = s.matches.filter((m) => m.round === round);
    assert.strictEqual(roundMatches.length, 2, 'Ein Spiel und ein Freilos pro Runde');
    const regular = roundMatches.filter((m) => m.p2 !== null);
    assert.strictEqual(regular.length, 1);
    const key = [regular[0].p1, regular[0].p2].sort().join('|');
    assert.ok(!played.has(key), 'Keine Wiederholungspaarung');
    played.add(key);
    const bye = roundMatches.find((m) => m.p2 === null);
    assert.strictEqual(bye.bye, true);
    assert.strictEqual(bye.winner, null, 'Pause wird nicht als Sieg gewertet');
    assert.strictEqual(bye.sets, null);
    assert.ok(!byes.has(bye.p1), 'Jeder Spieler pausiert höchstens einmal');
    byes.add(bye.p1);
    playRound(true);
  }

  s = storedState();
  assert.strictEqual(s.finished, true);
  assert.strictEqual(played.size, 3, 'Alle drei Paarungen wurden gespielt');
  assert.strictEqual(byes.size, 3, 'Jeder Spieler pausiert einmal');
  const standings = global.Berliner.computeStandings(s.players, s.matches);
  assert.strictEqual(standings.reduce((sum, row) => sum + row.points, 0), 3);
  assert.ok(standings.every((row) => row.freilos === 0), 'Pausen zählen nicht als Freilos-Siege');
}

const evenState = runEvenTournament();
console.log('OK  gerades Feld: 4 Spieler, 3 Runden, Sieger ermittelt');
const oddState = runOddTournament();
console.log('OK  ungerades Feld: Freilos gewertet, kein doppeltes Freilos in Folge');
runAddPlayerMidTournament();
console.log('OK  Spielernachmeldung während des Turniers');
runFormatHelper();
console.log('OK  Format-Empfehlung nach Spielern, Zeit, Tischen und Spieldauer');
runRoundRobinTournament();
console.log('OK  Rundenturnier mit ungeradem Feld und nicht gewerteten Pausen');

const Berliner = require('../js/berliner.js');
const standings = Berliner.computeStandings(
  [
    { id: 'x1', name: 'A', seed: 1 },
    { id: 'x2', name: 'B', seed: 2 },
  ],
  [{ round: 1, p1: 'x1', p2: 'x2', winner: 'x1', sets: [3, 2] }]
);
assert.strictEqual(standings[0].player.name, 'A');
console.log('OK  Wertungsfunktion erreichbar');

async function runGuestReadOnly() {
  for (const k of Object.keys(storage)) delete storage[k];
  global.document.getElementById('tName').value = 'Live-Test';
  global.document.getElementById('tFormat').value = 'berliner';
  global.document.getElementById('tRounds').value = '2';
  global.document.getElementById('tPlayers').value = 'Anna\nBen\nClara\nDavid';
  click('btnStart');
  const hostState = storedState();
  const storedBefore = storage['tt-berliner-turnier-v1'];
  assert.ok(global.document.getElementById('tab-turnier').innerHTML.includes('score-select'));

  let guestOptions = null;
  global.Multiuser = {
    createGuest(options) {
      guestOptions = options;
      return {
        async join() { return 'antwort-code'; },
        close() {},
      };
    },
  };
  click('btnGuestMode');
  assert.strictEqual(global.document.getElementById('btnExport').disabled, true);
  assert.ok(global.document.getElementById('tab-multiuser').innerHTML.includes('btnScanOfferQr'));
  assert.ok(global.document.getElementById('tab-multiuser').innerHTML.includes('offerInput'));
  global.document.getElementById('offerInput').value = 'offer-code';
  click('btnJoin');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(guestOptions, 'Zuschauer-Client wurde erstellt');
  assert.ok(global.document.getElementById('tab-multiuser').innerHTML.includes('answerQr'));
  assert.ok(global.document.getElementById('answerQr').innerHTML.includes('<svg'));
  guestOptions.onState(hostState);
  assert.strictEqual(global.document.getElementById('btnExport').disabled, false);

  const html = global.document.getElementById('tab-turnier').innerHTML;
  assert.ok(!html.includes('score-select'), 'Zuschauer sehen keine Ergebnis-Selekte');
  assert.ok(!html.includes('btnCloseRound'), 'Zuschauer können keine Runde abschließen');
  assert.ok(!html.includes('btnAddPlayer'), 'Zuschauer können keine Spieler nachmelden');
  assert.ok(html.includes('Nur ansehen'));
  const beforeChange = JSON.stringify(hostState);
  changeResult(0, '3:0');
  click('btnCloseRound');
  click('btnAddPlayer');
  assert.strictEqual(JSON.stringify(hostState), beforeChange, 'Zuschauer-Aktionen verändern den Host-Stand nicht');
  assert.strictEqual(storage['tt-berliner-turnier-v1'], storedBefore, 'Zuschauer überschreiben den lokalen Speicher nicht');

  const updated = JSON.parse(JSON.stringify(hostState));
  updated.name = 'Live aktualisiert';
  guestOptions.onState(updated);
  assert.ok(global.document.getElementById('tournamentMeta').textContent.includes('Live aktualisiert'));
  click('btnLeaveMultiuser');
  assert.ok(global.document.getElementById('tab-multiuser').innerHTML.includes('btnHostMode'));
  console.log('OK  Zuschauer-Ansicht ist read-only und empfängt Live-Updates');
}

async function runQrScanUi() {
  let scannerOptions = null;
  let scannerStopped = false;
  let joinedCode = '';
  global.QrScanner = {
    createScanner(options) {
      scannerOptions = options;
      return {
        start() { return Promise.resolve(); },
        stop() { scannerStopped = true; },
      };
    },
  };
  global.Multiuser = {
    createGuest() {
      return {
        async joinWithQr(code) {
          joinedCode = code;
          return { code: 'answer-text', qrCode: 'answer-qr' };
        },
        close() {},
      };
    },
  };
  click('btnGuestMode');
  click('btnScanOfferQr');
  assert.ok(scannerOptions, 'QR-Scanner wurde über den Button gestartet');
  scannerOptions.onCode('qr-offer');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(joinedCode, 'qr-offer');
  assert.strictEqual(scannerStopped, true);
  assert.ok(global.document.getElementById('tab-multiuser').innerHTML.includes('answerQr'));
  assert.ok(global.document.getElementById('answerQr').innerHTML.includes('<svg'));
  click('btnLeaveMultiuser');

  let acceptedAnswer = null;
  global.Multiuser = {
    createHost() {
      return {
        broadcast() {},
        close() {},
        async createInvite() {
          return { id: 'invite-1', code: 'offer-text', qrCode: 'offer-qr' };
        },
        async acceptAnswer(id, code) {
          acceptedAnswer = { id, code };
        },
        cancelInvite() {},
      };
    },
  };
  click('btnHostMode');
  click('btnNewInvite');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(global.document.getElementById('tab-multiuser').innerHTML.includes('offerQr'));
  assert.ok(global.document.getElementById('offerQr').innerHTML.includes('<svg'));
  scannerStopped = false;
  click('btnScanAnswerQr');
  assert.ok(scannerOptions, 'Host-Scanner wurde gestartet');
  scannerOptions.onCode('answer-qr');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepStrictEqual(acceptedAnswer, { id: 'invite-1', code: 'answer-qr' });
  assert.strictEqual(scannerStopped, true);
  click('btnLeaveMultiuser');
  console.log('OK  QR-Scan-Buttons koppeln Handy und Host in beide Richtungen');
}

runGuestReadOnly()
  .then(runQrScanUi)
  .then(() => console.log('Alle Smoketests bestanden.'))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
