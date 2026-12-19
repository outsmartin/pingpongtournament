'use strict';

const assert = require('assert');
const Berliner = require('../js/berliner.js');

function makePlayers(n) {
  const firstNames = ['Anna', 'Ben', 'Clara', 'David', 'Ela', 'Finn', 'Greta', 'Hans', 'Ida', 'Jan', 'Kira', 'Lars', 'Mia', 'Noah', 'Otto', 'Paula', 'Quirin', 'Rita', 'Sven', 'Tina', 'Uwe', 'Vera', 'Willi', 'Xenia', 'Yusuf', 'Zoe', 'Adele', 'Boris', 'Cem', 'Dana', 'Emil', 'Frida'];
  const players = [];
  for (let i = 0; i < n; i++) {
    players.push({ id: 'p' + (i + 1), name: firstNames[i % firstNames.length] + ' ' + String.fromCharCode(65 + (i % 26)) + i, seed: i + 1 });
  }
  return players;
}

function playTournament(n, rounds) {
  const players = makePlayers(n);
  const matches = [];
  for (let r = 1; r <= rounds; r++) {
    const { pairs, freilosPlayer } = Berliner.createPairing(players, matches);
    const active = players.length;
    const expectedPairs = Math.floor(active / 2);
    assert.strictEqual(pairs.length, expectedPairs, 'Runde ' + r + ': falsche Paaranzahl bei ' + active + ' Spielern');
    assert.strictEqual(!!freilosPlayer, active % 2 === 1, 'Runde ' + r + ': Freilos-Regel verletzt');
    const seen = new Set();
    for (const { p1, p2 } of pairs) {
      assert.ok(!seen.has(p1.id) && !seen.has(p2.id), 'Runde ' + r + ': Spieler doppelt gepaart');
      seen.add(p1.id);
      seen.add(p2.id);
    }
    if (freilosPlayer) {
      assert.ok(!seen.has(freilosPlayer.id), 'Runde ' + r + ': Freilos-Spieler auch gepaart');
      seen.add(freilosPlayer.id);
    }
    assert.strictEqual(seen.size, active, 'Runde ' + r + ': nicht alle Spieler gesetzt');
    for (const { p1, p2 } of pairs) {
      const p1Wins = Math.random() < 0.5;
      matches.push({
        round: r,
        p1: p1.id,
        p2: p2.id,
        winner: p1Wins ? p1.id : p2.id,
        sets: p1Wins ? [3, Math.floor(Math.random() * 3)] : [Math.floor(Math.random() * 3), 3],
      });
    }
    if (freilosPlayer) {
      matches.push({ round: r, p1: freilosPlayer.id, p2: null, winner: freilosPlayer.id, sets: [3, 0] });
    }
  }
  return { players, matches };
}

function testEvenField() {
  const { players, matches } = playTournament(8, 5);
  const standings = Berliner.computeStandings(players, matches);
  assert.strictEqual(standings.length, 8);
  assert.strictEqual(standings[0].points >= standings[7].points, true);
  const totalPoints = standings.reduce((s, r) => s + r.points, 0);
  assert.strictEqual(totalPoints, 20, 'Gesamtpunktzahl muss Spielanzahl entsprechen');
  for (const row of standings) {
    assert.strictEqual(row.freilos, 0, 'Gerades Feld darf kein Freilos haben');
  }
}

function testOddFieldNoRepeatAndFairFreilos() {
  const { players, matches } = playTournament(7, 6);
  const played = new Map();
  for (const m of matches) {
    if (m.p2 === null) continue;
    const key = Berliner.pairKey(m.p1, m.p2);
    assert.ok(!played.has(key), 'Wiederholungspaarung: ' + key);
    played.set(key, true);
  }
  const standings = Berliner.computeStandings(players, matches);
  const freilosCounts = standings.map((r) => r.freilos).sort((a, b) => a - b);
  const totalFreilos = freilosCounts.reduce((s, c) => s + c, 0);
  assert.strictEqual(totalFreilos, 6, 'Jede Runde mit ungeradem Feld hat genau ein Freilos');
  assert.ok(freilosCounts[freilosCounts.length - 1] <= 2, 'Zu viele Freilose für einen Spieler: ' + freilosCounts.join(','));
  assert.ok(freilosCounts.filter((c) => c === 0).length <= 2, 'Zu viele Spieler ohne Freilos: ' + freilosCounts.join(','));
}

function testScoreGroupPairing() {
  const players = makePlayers(12);
  const matches = [];
  for (let r = 1; r <= 2; r++) {
    const { pairs, freilosPlayer } = Berliner.createPairing(players, matches);
    for (const { p1, p2 } of pairs) {
      matches.push({ round: r, p1: p1.id, p2: p2.id, winner: Math.random() < 0.5 ? p1.id : p2.id, sets: [3, 1] });
    }
    if (freilosPlayer) matches.push({ round: r, p1: freilosPlayer.id, p2: null, winner: freilosPlayer.id, sets: [3, 0] });
  }
  const standings = Berliner.computeStandings(players, matches);
  const pointsOf = new Map(standings.map((s) => [s.player.id, s.points]));
  const groupCount = new Set(standings.map((s) => s.points)).size;
  const { pairs } = Berliner.createPairing(players, matches);
  const crossPairs = pairs.filter((p) => pointsOf.get(p.p1.id) !== pointsOf.get(p.p2.id));
  assert.ok(
    crossPairs.length <= groupCount - 1,
    'Zu viele Paare aus unterschiedlichen Punktgruppen: ' + crossPairs.length + ' bei ' + groupCount + ' Gruppen'
  );
}

function testAllSamePointsPairable() {
  const players = makePlayers(6);
  const { pairs, freilosPlayer } = Berliner.createPairing(players, []);
  assert.strictEqual(pairs.length, 3);
  assert.strictEqual(freilosPlayer, null);
  const ids = new Set();
  for (const { p1, p2 } of pairs) {
    ids.add(p1.id);
    ids.add(p2.id);
  }
  assert.strictEqual(ids.size, 6);
}

function testTwoPlayersAlreadyPlayed() {
  const players = makePlayers(2);
  const matches = [{ round: 1, p1: players[0].id, p2: players[1].id, winner: players[0].id, sets: [3, 0] }];
  const { pairs } = Berliner.createPairing(players, matches);
  assert.strictEqual(pairs.length, 1, 'Zwei Spieler ohne Alternative müssen erneut gepaart werden');
}

function testBuchholzTiebreak() {
  const players = makePlayers(4);
  const [a, b, c, d] = players;
  const matches = [
    { round: 1, p1: a.id, p2: d.id, winner: a.id, sets: [3, 0] },
    { round: 1, p1: b.id, p2: c.id, winner: b.id, sets: [3, 0] },
    { round: 2, p1: a.id, p2: b.id, winner: b.id, sets: [3, 2] },
    { round: 2, p1: c.id, p2: d.id, winner: c.id, sets: [3, 0] },
  ];
  const standings = Berliner.computeStandings(players, matches);
  assert.strictEqual(standings[0].player.id, b.id, 'B (2 Punkte) muss vorne liegen');
  assert.strictEqual(standings[1].player.id, a.id, 'A (1 Punkt, Gegner mit 3 Punkten Buchholz) vor C');
  assert.strictEqual(standings[2].player.id, c.id);
}

function testOpenMatchesAreIgnored() {
  const players = makePlayers(4);
  const [a, b, c, d] = players;
  const matches = [
    { round: 1, p1: a.id, p2: b.id, winner: a.id, sets: [3, 1] },
    { round: 1, p1: c.id, p2: d.id, winner: c.id, sets: [3, 0] },
    { round: 2, p1: a.id, p2: c.id, winner: null, sets: null },
    { round: 2, p1: b.id, p2: d.id, winner: null, sets: null },
  ];
  const standings = Berliner.computeStandings(players, matches);
  const byId = new Map(standings.map((row) => [row.player.id, row]));
  const actual = [a, b, c, d].map((player) => {
    const row = byId.get(player.id);
    return [row.points, row.wins, row.losses, row.setsWon, row.setsLost, row.buchholz];
  });
  assert.deepStrictEqual(actual, [
    [1, 1, 0, 3, 1, 0],
    [0, 0, 1, 1, 3, 1],
    [1, 1, 0, 3, 0, 0],
    [0, 0, 1, 0, 3, 1],
  ], 'Offene Spiele dürfen Punkte, Sätze und Buchholz nicht verändern');
}

function testFreilosCountsAsWin() {
  const players = makePlayers(3);
  const matches = [{ round: 1, p1: players[0].id, p2: null, winner: players[0].id, sets: [3, 0] }];
  const standings = Berliner.computeStandings(players, matches);
  assert.strictEqual(standings[0].points, 1);
  assert.strictEqual(standings[0].freilos, 1);
}

const tests = [
  testEvenField,
  testOddFieldNoRepeatAndFairFreilos,
  testScoreGroupPairing,
  testAllSamePointsPairable,
  testTwoPlayersAlreadyPlayed,
  testBuchholzTiebreak,
  testOpenMatchesAreIgnored,
  testFreilosCountsAsWin,
];

for (const t of tests) {
  for (let i = 0; i < 25; i++) t();
  console.log('OK  ' + t.name);
}
console.log('Alle Tests bestanden.');
