'use strict';

const assert = require('assert');
const Ladder = require('../js/ladder.js');
const Doubles = require('../js/doubles.js');

function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'p' + (i + 1),
    name: 'Spieler ' + (i + 1),
    seed: i + 1,
  }));
}

function testCreateLadder() {
  const players = makePlayers(5);
  const ladder = Ladder.createLadder(players);
  assert.strictEqual(ladder.length, 5);
  for (let i = 0; i < ladder.length; i++) {
    assert.strictEqual(ladder[i].position, i + 1);
    assert.strictEqual(ladder[i].player.seed, i + 1);
    assert.strictEqual(ladder[i].wins, 0);
    assert.strictEqual(ladder[i].losses, 0);
  }
}

function testLadderChallengeWin() {
  const players = makePlayers(5);
  const ladder = Ladder.createLadder(players);

  Ladder.recordLadderMatch(ladder, 'p4', 'p1', [3, 0]);

  const p4 = ladder.find((e) => e.player.id === 'p4');
  const p1 = ladder.find((e) => e.player.id === 'p1');
  assert.strictEqual(p4.position, 1, 'Sieger steigt auf Platz 1');
  assert.strictEqual(p1.position, 4, 'Verlierer rutscht auf Platz 4');
  assert.strictEqual(p4.wins, 1);
  assert.strictEqual(p1.losses, 1);
}

function testLadderLowerPlayerLoses() {
  const players = makePlayers(5);
  const ladder = Ladder.createLadder(players);

  Ladder.recordLadderMatch(ladder, 'p1', 'p4', [3, 1]);

  const p1 = ladder.find((e) => e.player.id === 'p1');
  const p4 = ladder.find((e) => e.player.id === 'p4');
  assert.strictEqual(p1.position, 1, 'Höherplatzierter bleibt oben bei Sieg');
  assert.strictEqual(p4.position, 4, 'Niedrigerplatzierter bleibt unten bei Niederlage');
  assert.strictEqual(p1.wins, 1);
  assert.strictEqual(p4.losses, 1);
}

function testLadderPositionsAlwaysSequential() {
  const players = makePlayers(6);
  const ladder = Ladder.createLadder(players);

  Ladder.recordLadderMatch(ladder, 'p6', 'p1', [3, 0]);
  Ladder.recordLadderMatch(ladder, 'p5', 'p6', [3, 2]);
  Ladder.recordLadderMatch(ladder, 'p2', 'p5', [3, 0]);

  for (let i = 0; i < ladder.length; i++) {
    assert.strictEqual(ladder[i].position, i + 1, 'Positionen sind sequenziell');
  }
}

function testLadderStreak() {
  const players = makePlayers(4);
  const ladder = Ladder.createLadder(players);

  Ladder.recordLadderMatch(ladder, 'p1', 'p2', [3, 0]);
  Ladder.recordLadderMatch(ladder, 'p1', 'p3', [3, 0]);

  const p1 = ladder.find((e) => e.player.id === 'p1');
  assert.strictEqual(p1.streak, 2, 'Zwei Siege in Folge = Streak 2');

  Ladder.recordLadderMatch(ladder, 'p4', 'p1', [3, 0]);
  const p1After = ladder.find((e) => e.player.id === 'p1');
  assert.strictEqual(p1After.streak, -1, 'Niederlage setzt Streak zurück');
}

function testGetChallengeablePlayers() {
  const players = makePlayers(10);
  const ladder = Ladder.createLadder(players);

  const challengeable = Ladder.getChallengeablePlayers(ladder, 'p5', 2);
  const ids = challengeable.map((e) => e.player.id);
  assert.ok(ids.includes('p3'), 'Platz 3 ist herausforderbar von Platz 5');
  assert.ok(ids.includes('p4'), 'Platz 4 ist herausforderbar');
  assert.ok(ids.includes('p6'), 'Platz 6 ist herausforderbar');
  assert.ok(ids.includes('p7'), 'Platz 7 ist herausforderbar');
  assert.ok(!ids.includes('p1'), 'Platz 1 ist zu weit weg');
  assert.ok(!ids.includes('p5'), 'Man kann sich nicht selbst herausfordern');
}

function testAddPlayerToLadder() {
  const players = makePlayers(3);
  const ladder = Ladder.createLadder(players);
  const newPlayer = { id: 'p4', name: 'Neu', seed: 4 };
  Ladder.addPlayerToLadder(ladder, newPlayer);
  assert.strictEqual(ladder.length, 4);
  assert.strictEqual(ladder[3].position, 4);
  assert.strictEqual(ladder[3].player.id, 'p4');
}

function testRemovePlayerFromLadder() {
  const players = makePlayers(4);
  const ladder = Ladder.createLadder(players);
  Ladder.removePlayerFromLadder(ladder, 'p2');
  assert.strictEqual(ladder.length, 3);
  for (let i = 0; i < ladder.length; i++) {
    assert.strictEqual(ladder[i].position, i + 1);
  }
}

function testComputeLadderStandings() {
  const players = makePlayers(3);
  const ladder = Ladder.createLadder(players);
  Ladder.recordLadderMatch(ladder, 'p3', 'p1', [3, 0]);
  const standings = Ladder.computeLadderStandings(ladder);
  assert.strictEqual(standings.length, 3);
  assert.strictEqual(standings[0].player.id, 'p3', 'Aufsteiger ist oben');
  assert.strictEqual(standings[0].position, 1);
}

function testDoublesCreateTeams() {
  const players = makePlayers(6);
  const teams = Doubles.createTeams(players);
  assert.strictEqual(teams.length, 3);
  assert.strictEqual(teams[0].players.length, 2);
  assert.strictEqual(teams[0].players[0].id, 'p1');
  assert.strictEqual(teams[0].players[1].id, 'p2');
  assert.ok(teams[0].name.includes('Spieler 1'));
  assert.ok(teams[0].name.includes('Spieler 2'));
}

function testDoublesParseRegistrations() {
  const text = 'Anna Müller=Berta Schmidt\nClara Neu=David Alt\nEmil Jung=Franzi Alt';
  const teams = Doubles.parseTeamRegistrations(text);
  assert.strictEqual(teams.length, 3);
  assert.strictEqual(teams[0].players[0].name, 'Anna Müller');
  assert.strictEqual(teams[0].players[1].name, 'Berta Schmidt');
  assert.strictEqual(teams[1].players[0].name, 'Clara Neu');
}

function testDoublesStandings() {
  const players = makePlayers(4);
  const teams = Doubles.createTeams(players);
  const matches = [
    { round: 1, p1: teams[0].id, p2: teams[1].id, winner: teams[0].id, sets: [3, 0] },
  ];
  const standings = Doubles.computeTeamStandings(teams, matches);
  assert.strictEqual(standings.length, 2);
  assert.strictEqual(standings[0].team.id, teams[0].id);
  assert.strictEqual(standings[0].points, 1);
  assert.strictEqual(standings[0].wins, 1);
  assert.strictEqual(standings[1].losses, 1);
}

const tests = [
  testCreateLadder,
  testLadderChallengeWin,
  testLadderLowerPlayerLoses,
  testLadderPositionsAlwaysSequential,
  testLadderStreak,
  testGetChallengeablePlayers,
  testAddPlayerToLadder,
  testRemovePlayerFromLadder,
  testComputeLadderStandings,
  testDoublesCreateTeams,
  testDoublesParseRegistrations,
  testDoublesStandings,
];

for (const test of tests) {
  test();
  console.log('OK  ' + test.name);
}
console.log('Alle Ladder- und Doubles-Tests bestanden.');
