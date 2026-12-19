'use strict';

const assert = require('assert');
const Swiss = require('../js/swiss.js');

function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'p' + (i + 1),
    name: 'Spieler ' + (i + 1),
    seed: i + 1,
  }));
}

function testSwissStandingsBasic() {
  const players = makePlayers(4);
  const matches = [
    { round: 1, p1: 'p1', p2: 'p2', winner: 'p1', sets: [3, 0] },
    { round: 1, p1: 'p3', p2: 'p4', winner: 'p3', sets: [3, 1] },
  ];
  const standings = Swiss.computeSwissStandings(players, matches);
  assert.strictEqual(standings.length, 4);
  assert.strictEqual(standings[0].points, 1);
  assert.strictEqual(standings[1].points, 1);
  assert.strictEqual(standings[2].points, 0);
  assert.strictEqual(standings[3].points, 0);
}

function testSwissStandingsBye() {
  const players = makePlayers(3);
  const matches = [
    { round: 1, p1: 'p1', p2: null, winner: 'p1', sets: null, bye: true },
    { round: 1, p1: 'p2', p2: 'p3', winner: 'p2', sets: [3, 0] },
  ];
  const standings = Swiss.computeSwissStandings(players, matches);
  const p1 = standings.find((s) => s.player.id === 'p1');
  assert.strictEqual(p1.points, 1, 'Freilos gibt 1 Punkt im Schweizer System');
  assert.strictEqual(p1.byes, 1);
}

function testSwissPairingFirstRound() {
  const players = makePlayers(6);
  const { pairs, freilosPlayer } = Swiss.createSwissPairing(players, []);
  assert.strictEqual(pairs.length, 3);
  assert.strictEqual(freilosPlayer, null);
  const seen = new Set();
  for (const { p1, p2 } of pairs) {
    assert.ok(!seen.has(p1.id) && !seen.has(p2.id));
    seen.add(p1.id);
    seen.add(p2.id);
  }
  assert.strictEqual(seen.size, 6);
}

function testSwissPairingOddField() {
  const players = makePlayers(5);
  const { pairs, freilosPlayer } = Swiss.createSwissPairing(players, []);
  assert.strictEqual(pairs.length, 2);
  assert.ok(freilosPlayer, 'Ungerades Feld hat Freilos');
  const seen = new Set([freilosPlayer.id]);
  for (const { p1, p2 } of pairs) {
    assert.ok(!seen.has(p1.id) && !seen.has(p2.id));
    seen.add(p1.id);
    seen.add(p2.id);
  }
  assert.strictEqual(seen.size, 5);
}

function testSwissPairingNoRematch() {
  const players = makePlayers(4);
  const matches = [
    { round: 1, p1: 'p1', p2: 'p2', winner: 'p1', sets: [3, 0] },
    { round: 1, p1: 'p3', p2: 'p4', winner: 'p3', sets: [3, 0] },
  ];
  const { pairs } = Swiss.createSwissPairing(players, matches);
  assert.strictEqual(pairs.length, 2);
  for (const { p1, p2 } of pairs) {
    const key = Swiss.pairKey(p1.id, p2.id);
    assert.ok(key !== 'p1|p2', 'Keine Wiederholung p1-p2');
    assert.ok(key !== 'p3|p4', 'Keine Wiederholung p3-p4');
  }
}

function testSwissPairingByScoreGroups() {
  const players = makePlayers(8);
  const matches = [
    { round: 1, p1: 'p1', p2: 'p2', winner: 'p1', sets: [3, 0] },
    { round: 1, p1: 'p3', p2: 'p4', winner: 'p3', sets: [3, 0] },
    { round: 1, p1: 'p5', p2: 'p6', winner: 'p5', sets: [3, 0] },
    { round: 1, p1: 'p7', p2: 'p8', winner: 'p7', sets: [3, 0] },
  ];
  const { pairs } = Swiss.createSwissPairing(players, matches);
  assert.strictEqual(pairs.length, 4);

  const standings = Swiss.computeSwissStandings(players, matches);
  const pointsOf = new Map(standings.map((s) => [s.player.id, s.points]));
  for (const { p1, p2 } of pairs) {
    assert.strictEqual(
      pointsOf.get(p1.id),
      pointsOf.get(p2.id),
      'Paarung innerhalb gleicher Punktgruppe: ' + p1.id + ' vs ' + p2.id
    );
  }
}

function testSwissPairingOddScoreGroupPlaysDown() {
  const players = makePlayers(6);
  const matches = [
    { round: 1, p1: 'p1', p2: 'p2', winner: 'p1', sets: [3, 0] },
    { round: 1, p1: 'p3', p2: 'p4', winner: 'p3', sets: [3, 0] },
    { round: 1, p1: 'p5', p2: 'p6', winner: 'p5', sets: [3, 0] },
  ];
  const { pairs } = Swiss.createSwissPairing(players, matches);
  assert.strictEqual(pairs.length, 3);

  const standings = Swiss.computeSwissStandings(players, matches);
  const pointsOf = new Map(standings.map((s) => [s.player.id, s.points]));
  let crossGroupPairs = 0;
  for (const { p1, p2 } of pairs) {
    if (pointsOf.get(p1.id) !== pointsOf.get(p2.id)) crossGroupPairs++;
  }
  assert.ok(crossGroupPairs <= 1, 'Höchstens eine gruppenübergreifende Paarung bei ungeraden Gruppen');
}

function testSwissSonnebornBerger() {
  const players = makePlayers(4);
  const matches = [
    { round: 1, p1: 'p1', p2: 'p2', winner: 'p1', sets: [3, 0] },
    { round: 1, p1: 'p3', p2: 'p4', winner: 'p3', sets: [3, 0] },
    { round: 2, p1: 'p1', p2: 'p3', winner: 'p1', sets: [3, 0] },
    { round: 2, p1: 'p2', p2: 'p4', winner: 'p2', sets: [3, 0] },
  ];
  const standings = Swiss.computeSwissStandings(players, matches);
  for (const row of standings) {
    assert.ok(typeof row.sonnebornBerger === 'number', 'Sonneborn-Berger berechnet');
    assert.ok(typeof row.buchholz === 'number', 'Buchholz berechnet');
  }
}

function testSwissFullTournament() {
  const players = makePlayers(8);
  const matches = [];
  for (let round = 1; round <= 3; round++) {
    const { pairs, freilosPlayer } = Swiss.createSwissPairing(players, matches);
    assert.strictEqual(pairs.length, 4, 'Runde ' + round + ': 4 Paarungen bei 8 Spielern');
    assert.strictEqual(freilosPlayer, null, 'Runde ' + round + ': kein Freilos bei geradem Feld');
    for (const { p1, p2 } of pairs) {
      const p1Wins = Math.random() < 0.5;
      matches.push({
        round,
        p1: p1.id,
        p2: p2.id,
        winner: p1Wins ? p1.id : p2.id,
        sets: p1Wins ? [3, 1] : [1, 3],
      });
    }
  }
  const played = new Set();
  for (const m of matches) {
    const key = Swiss.pairKey(m.p1, m.p2);
    assert.ok(!played.has(key), 'Keine Wiederholungspaarung: ' + key);
    played.add(key);
  }
  const standings = Swiss.computeSwissStandings(players, matches);
  assert.strictEqual(standings.length, 8);
  assert.strictEqual(standings[0].points >= standings[7].points, true);
}

const tests = [
  testSwissStandingsBasic,
  testSwissStandingsBye,
  testSwissPairingFirstRound,
  testSwissPairingOddField,
  testSwissPairingNoRematch,
  testSwissPairingByScoreGroups,
  testSwissPairingOddScoreGroupPlaysDown,
  testSwissSonnebornBerger,
  testSwissFullTournament,
];

for (const test of tests) {
  for (let i = 0; i < 10; i++) test();
  console.log('OK  ' + test.name);
}
console.log('Alle Swiss-Tests bestanden.');
