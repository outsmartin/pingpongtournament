'use strict';

const assert = require('assert');
const Knockout = require('../js/knockout.js');
const Formats = require('../js/formats.js');

function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'p' + (i + 1),
    name: 'Spieler ' + (i + 1),
    seed: i + 1,
  }));
}

function testNextPowerOfTwo() {
  assert.strictEqual(Knockout.nextPowerOfTwo(2), 2);
  assert.strictEqual(Knockout.nextPowerOfTwo(3), 4);
  assert.strictEqual(Knockout.nextPowerOfTwo(4), 4);
  assert.strictEqual(Knockout.nextPowerOfTwo(5), 8);
  assert.strictEqual(Knockout.nextPowerOfTwo(8), 8);
  assert.strictEqual(Knockout.nextPowerOfTwo(16), 16);
}

function testSeedOrder() {
  const order2 = Knockout.seedOrder(2);
  assert.deepStrictEqual(order2, [1, 2]);

  const order4 = Knockout.seedOrder(4);
  assert.deepStrictEqual(order4, [1, 4, 3, 2]);

  const order8 = Knockout.seedOrder(8);
  assert.deepStrictEqual(order8, [1, 8, 5, 4, 3, 6, 7, 2]);

  const order16 = Knockout.seedOrder(16);
  assert.strictEqual(order16.length, 16);
  assert.strictEqual(order16[0], 1);
  assert.strictEqual(order16[1], 16);
}

function testSingleEliminationBracketPowerOfTwo() {
  const players = makePlayers(8);
  const bracket = Knockout.createSingleEliminationBracket(players);
  assert.strictEqual(bracket.bracketSize, 8);
  assert.strictEqual(bracket.totalRounds, 3);
  assert.strictEqual(bracket.rounds.length, 3);
  assert.strictEqual(bracket.rounds[0].length, 4);
  assert.strictEqual(bracket.rounds[1].length, 2);
  assert.strictEqual(bracket.rounds[2].length, 1);

  for (const match of bracket.rounds[0]) {
    assert.ok(match.p1, 'Erstrunden-Match hat Spieler 1');
    assert.ok(match.p2, 'Erstrunden-Match hat Spieler 2');
    assert.ok(!match.bye, 'Bei 8 Spielern kein Freilos');
  }
}

function testSingleEliminationBracketWithByes() {
  const players = makePlayers(5);
  const bracket = Knockout.createSingleEliminationBracket(players);
  assert.strictEqual(bracket.bracketSize, 8);
  assert.strictEqual(bracket.totalRounds, 3);

  const byes = bracket.rounds[0].filter((m) => m.bye);
  assert.strictEqual(byes.length, 3, '5 Spieler in 8er-Bracket = 3 Freilose');

  const byePlayerIds = byes.map((m) => m.p1.id);
  assert.ok(byePlayerIds.includes('p1'), 'Seed 1 bekommt Freilos');
  assert.ok(byePlayerIds.includes('p2'), 'Seed 2 bekommt Freilos');
}

function testSingleEliminationAdvancement() {
  const players = makePlayers(4);
  const bracket = Knockout.createSingleEliminationBracket(players);

  const matches = [];
  for (let r = 0; r < bracket.rounds.length; r++) {
    for (const match of bracket.rounds[r]) {
      if (match.p1 && match.p2) {
        matches.push({
          round: r + 1,
          p1: match.p1.id,
          p2: match.p2.id,
          winner: null,
          sets: null,
          bracket: 'main',
          bracketRound: r,
          slot: match.slot,
        });
      } else if (match.bye) {
        matches.push({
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
        matches.push({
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

  const round0 = matches.filter((m) => m.bracketRound === 0);
  for (const m of round0) {
    if (!m.bye) {
      m.winner = m.p1;
      m.sets = [3, 0];
    }
  }

  const round1 = matches.filter((m) => m.bracketRound === 1);
  for (const nextMatch of round1) {
    const source1 = round0.find((m) => m.slot === nextMatch.slot * 2);
    const source2 = round0.find((m) => m.slot === nextMatch.slot * 2 + 1);
    if (source1 && source1.winner) nextMatch.p1 = source1.winner;
    if (source2 && source2.winner) nextMatch.p2 = source2.winner;
    if (nextMatch.p1 && nextMatch.p2) nextMatch.pending = false;
  }

  for (const m of round1) {
    assert.ok(m.p1, 'Halbfinal-Match hat Spieler 1 nach advancement');
    assert.ok(m.p2, 'Halbfinal-Match hat Spieler 2 nach advancement');
    assert.ok(!m.pending, 'Halbfinal-Match ist nicht mehr pending');
  }
}

function testConsolationBracket() {
  const losers = makePlayers(4);
  const bracket = Knockout.createConsolationBracket(losers);
  assert.strictEqual(bracket.bracketSize, 4);
  assert.strictEqual(bracket.totalRounds, 2);
  assert.strictEqual(bracket.rounds[0].length, 2);
  assert.strictEqual(bracket.rounds[1].length, 1);
}

function testConsolationBracketOdd() {
  const losers = makePlayers(3);
  const bracket = Knockout.createConsolationBracket(losers);
  assert.strictEqual(bracket.bracketSize, 4);
  const byes = bracket.rounds[0].filter((m) => m.bye);
  assert.strictEqual(byes.length, 1, '3 Spieler = 1 Freilos in Trostrunde');
}

function testDoubleEliminationBracket() {
  const players = makePlayers(8);
  const bracket = Knockout.createDoubleEliminationBracket(players);
  assert.ok(bracket.winners, 'Gewinner-Bracket vorhanden');
  assert.ok(bracket.losers, 'Verlierer-Bracket vorhanden');
  assert.ok(bracket.grandFinal, 'Grand Final vorhanden');
  assert.strictEqual(bracket.winners.totalRounds, 3);
  assert.strictEqual(bracket.losers.totalRounds, 3);
}

function testDoubleEliminationLosersBracket() {
  const losers = [
    Object.assign(makePlayers(1)[0], { eliminationRound: 1 }),
    Object.assign(makePlayers(2)[1], { eliminationRound: 1 }),
    Object.assign(makePlayers(3)[2], { eliminationRound: 2 }),
  ];
  const bracket = Knockout.createDoubleEliminationLosersBracket(losers);
  assert.strictEqual(bracket.totalRounds, 2);
  assert.strictEqual(bracket.bracketSize, 4);
  assert.strictEqual(bracket.rounds[0][0].p1.id, 'p3', 'Später ausgeschiedene Spieler werden höher gesetzt');
  assert.strictEqual(bracket.rounds[0][0].bye, true);
}

function testKnockoutStandings() {
  const players = makePlayers(4);
  const matches = [
    { round: 1, p1: 'p1', p2: 'p4', winner: 'p1', sets: [3, 0], bracket: 'main' },
    { round: 1, p1: 'p2', p2: 'p3', winner: 'p2', sets: [3, 1], bracket: 'main' },
    { round: 2, p1: 'p1', p2: 'p2', winner: 'p1', sets: [3, 2], bracket: 'main' },
  ];
  const standings = Knockout.computeKnockoutStandings(players, matches, 'singleElimination');
  assert.strictEqual(standings.length, 4);
  assert.strictEqual(standings[0].player.id, 'p1', 'Sieger ist auf Platz 1');
  assert.strictEqual(standings[0].eliminated, false);
  assert.strictEqual(standings[1].player.id, 'p2', 'Finalverlierer ist auf Platz 2');
  assert.strictEqual(standings[2].eliminated, true, 'Halbfinal-Verlierer sind ausgeschieden');
  assert.strictEqual(standings[3].eliminated, true);
}

function testDoubleEliminationStandings() {
  const players = makePlayers(4);
  const matches = [
    { round: 1, p1: 'p1', p2: 'p4', winner: 'p1', sets: [3, 0], bracket: 'winners' },
    { round: 1, p1: 'p2', p2: 'p3', winner: 'p2', sets: [3, 1], bracket: 'winners' },
    { round: 2, p1: 'p4', p2: 'p3', winner: 'p4', sets: [3, 0], bracket: 'losers' },
    { round: 2, p1: 'p1', p2: 'p2', winner: 'p2', sets: [3, 2], bracket: 'winners' },
    { round: 3, p1: 'p1', p2: 'p4', winner: 'p1', sets: [3, 0], bracket: 'losers' },
  ];
  const standings = Knockout.computeKnockoutStandings(players, matches, 'doubleElimination');
  const p3 = standings.find((s) => s.player.id === 'p3');
  assert.strictEqual(p3.eliminated, true, 'Spieler mit 2 Niederlagen ist ausgeschieden');
  assert.strictEqual(p3.losses, 2);
  const p4 = standings.find((s) => s.player.id === 'p4');
  assert.strictEqual(p4.eliminated, true, 'Spieler mit 2 Niederlagen ist ausgeschieden');
  const p1 = standings.find((s) => s.player.id === 'p1');
  assert.strictEqual(p1.losses, 1, 'Spieler mit 1 Niederlage ist noch nicht ausgeschieden');
}

function testFormatsRoundsForKnockout() {
  assert.strictEqual(Formats.roundsFor(Formats.SINGLE_ELIMINATION, 8), 3);
  assert.strictEqual(Formats.roundsFor(Formats.SINGLE_ELIMINATION, 5), 3);
  assert.strictEqual(Formats.roundsFor(Formats.SINGLE_ELIMINATION, 16), 4);
  assert.strictEqual(Formats.roundsFor(Formats.DOUBLE_ELIMINATION, 8), 7);
  assert.strictEqual(Formats.roundsFor(Formats.DOUBLE_ELIMINATION, 2), 2);
  assert.strictEqual(Formats.roundsFor(Formats.SINGLE_MATCH, 2), 1);
}

const tests = [
  testNextPowerOfTwo,
  testSeedOrder,
  testSingleEliminationBracketPowerOfTwo,
  testSingleEliminationBracketWithByes,
  testSingleEliminationAdvancement,
  testConsolationBracket,
  testConsolationBracketOdd,
  testDoubleEliminationBracket,
  testDoubleEliminationLosersBracket,
  testKnockoutStandings,
  testDoubleEliminationStandings,
  testFormatsRoundsForKnockout,
];

for (const test of tests) {
  test();
  console.log('OK  ' + test.name);
}
console.log('Alle Knockout-Tests bestanden.');
