'use strict';

const assert = require('assert');
const Berliner = require('../js/berliner.js');
const Formats = require('../js/formats.js');

function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'p' + (i + 1),
    name: 'Spieler ' + (i + 1),
    seed: i + 1,
  }));
}

function testRoundRobinEven() {
  for (const n of [2, 4, 6, 8]) {
    const players = makePlayers(n);
    const played = new Set();
    const totalRounds = Formats.roundsFor(Formats.ROUND_ROBIN, n);
    assert.strictEqual(totalRounds, n - 1);
    for (let round = 1; round <= totalRounds; round++) {
      const { pairs, freilosPlayer } = Formats.createRoundRobinPairing(players, round);
      assert.strictEqual(pairs.length, n / 2);
      assert.strictEqual(freilosPlayer, null);
      const seen = new Set();
      for (const { p1, p2 } of pairs) {
        assert.ok(!seen.has(p1.id) && !seen.has(p2.id), 'Spieler doppelt gepaart');
        seen.add(p1.id);
        seen.add(p2.id);
        const key = Berliner.pairKey(p1.id, p2.id);
        assert.ok(!played.has(key), 'Wiederholungspaarung: ' + key);
        played.add(key);
      }
      assert.strictEqual(seen.size, n);
    }
    assert.strictEqual(played.size, n * (n - 1) / 2);
  }
}

function testRoundRobinOdd() {
  for (const n of [3, 5, 7]) {
    const players = makePlayers(n);
    const played = new Set();
    const byes = new Set();
    const totalRounds = Formats.roundsFor(Formats.ROUND_ROBIN, n);
    assert.strictEqual(totalRounds, n);
    for (let round = 1; round <= totalRounds; round++) {
      const { pairs, freilosPlayer } = Formats.createRoundRobinPairing(players, round);
      assert.strictEqual(pairs.length, Math.floor(n / 2));
      assert.ok(freilosPlayer, 'Freilos fehlt');
      assert.ok(!byes.has(freilosPlayer.id), 'Spieler hat zweimal pausiert');
      byes.add(freilosPlayer.id);
      const seen = new Set([freilosPlayer.id]);
      for (const { p1, p2 } of pairs) {
        assert.ok(!seen.has(p1.id) && !seen.has(p2.id), 'Spieler doppelt gesetzt');
        seen.add(p1.id);
        seen.add(p2.id);
        const key = Berliner.pairKey(p1.id, p2.id);
        assert.ok(!played.has(key), 'Wiederholungspaarung: ' + key);
        played.add(key);
      }
      assert.strictEqual(seen.size, n);
    }
    assert.strictEqual(byes.size, n);
    assert.strictEqual(played.size, n * (n - 1) / 2);
  }
}

function testRoundRobinByeDoesNotScore() {
  const players = makePlayers(3);
  const standings = Berliner.computeStandings(players, [
    { round: 1, p1: players[0].id, p2: null, winner: null, sets: null, bye: true },
  ]);
  for (const row of standings) {
    assert.strictEqual(row.points, 0);
    assert.strictEqual(row.wins, 0);
    assert.strictEqual(row.losses, 0);
    assert.strictEqual(row.setsWon, 0);
    assert.strictEqual(row.setsLost, 0);
    assert.strictEqual(row.freilos, 0);
    assert.strictEqual(row.buchholz, 0);
  }
}

function testRecommendation() {
  const roundRobin = Formats.recommendFormat(4, 90, 1, 15);
  assert.strictEqual(roundRobin.format, Formats.ROUND_ROBIN);
  assert.strictEqual(roundRobin.rounds, 3);
  assert.strictEqual(roundRobin.estimatedMinutes, 90);

  const berliner = Formats.recommendFormat(4, 60, 1, 15);
  assert.strictEqual(berliner.format, Formats.BERLINER);
  assert.strictEqual(berliner.rounds, 2);
  assert.strictEqual(berliner.estimatedMinutes, 60);
  assert.strictEqual(berliner.roundRobinMinutes, 90);

  const parallelTables = Formats.recommendFormat(8, 60, 4, 15);
  assert.strictEqual(parallelTables.format, Formats.BERLINER);
  assert.strictEqual(parallelTables.rounds, 4);
  assert.strictEqual(parallelTables.estimatedMinutes, 60);

  const oddField = Formats.recommendFormat(3, 45, 1, 15);
  assert.strictEqual(oddField.format, Formats.ROUND_ROBIN);
  assert.strictEqual(oddField.rounds, 3);

  const noFit = Formats.recommendFormat(8, 15, 1, 15);
  assert.strictEqual(noFit.format, null);
  assert.strictEqual(noFit.berlinerRoundMinutes, 60);

  const largeField = Formats.recommendFormat(32, 240, 16, 15);
  assert.strictEqual(largeField.format, Formats.BERLINER);
  assert.strictEqual(largeField.rounds, 15, 'Empfehlung respektiert das Rundenlimit');
  assert.throws(() => Formats.recommendFormat(1, 60, 1, 15), /Ungültige Angaben/);
}

const tests = [
  testRoundRobinEven,
  testRoundRobinOdd,
  testRoundRobinByeDoesNotScore,
  testRecommendation,
];

for (const test of tests) {
  test();
  console.log('OK  ' + test.name);
}
console.log('Alle Format-Tests bestanden.');
