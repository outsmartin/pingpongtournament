'use strict';

const assert = require('assert');
const Groups = require('../js/groups.js');
const Formats = require('../js/formats.js');

function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'p' + (i + 1),
    name: 'Spieler ' + (i + 1),
    seed: i + 1,
  }));
}

function testSnakeSeed() {
  const players = makePlayers(8);
  const groups = Groups.snakeSeed(players, 2);
  assert.strictEqual(groups.length, 2);
  assert.strictEqual(groups[0].length, 4);
  assert.strictEqual(groups[1].length, 4);
  assert.strictEqual(groups[0][0].seed, 1, 'Seed 1 in Gruppe A');
  assert.strictEqual(groups[1][0].seed, 2, 'Seed 2 in Gruppe B');
  assert.strictEqual(groups[1][1].seed, 3, 'Seed 3 in Gruppe B (Schlange)');
  assert.strictEqual(groups[0][1].seed, 4, 'Seed 4 in Gruppe A (Schlange)');
  assert.strictEqual(groups[0][2].seed, 5, 'Seed 5 in Gruppe A');
  assert.strictEqual(groups[1][2].seed, 6, 'Seed 6 in Gruppe B');
}

function testSnakeSeedUneven() {
  const players = makePlayers(7);
  const groups = Groups.snakeSeed(players, 3);
  assert.strictEqual(groups.length, 3);
  const total = groups.reduce((s, g) => s + g.length, 0);
  assert.strictEqual(total, 7);
  const sizes = groups.map((g) => g.length).sort();
  assert.ok(sizes[sizes.length - 1] - sizes[0] <= 1, 'Gruppengrößen unterscheiden sich um max. 1');
}

function testGroupCountFor() {
  assert.strictEqual(Groups.groupCountFor(8, 4), 2);
  assert.strictEqual(Groups.groupCountFor(16, 4), 4);
  assert.strictEqual(Groups.groupCountFor(5, 4), 2);
  assert.strictEqual(Groups.groupCountFor(3, 4), 2);
}

function testCreateGroupStage() {
  const players = makePlayers(8);
  const stage = Groups.createGroupStage(players, { groupCount: 2 });
  assert.strictEqual(stage.groupCount, 2);
  assert.strictEqual(stage.groups.length, 2);
  assert.strictEqual(stage.groups[0].name, 'A');
  assert.strictEqual(stage.groups[1].name, 'B');
  assert.strictEqual(stage.groups[0].players.length, 4);
  assert.strictEqual(stage.groups[1].players.length, 4);

  for (const group of stage.groups) {
    const expectedMatches = group.players.length * (group.players.length - 1) / 2;
    assert.strictEqual(group.matches.length, expectedMatches, 'Jeder gegen jeden in der Gruppe');
  }
}

function testCreateGroupStageOddGroup() {
  const players = makePlayers(7);
  const stage = Groups.createGroupStage(players, { groupCount: 2 });
  const totalPlayers = stage.groups.reduce((s, g) => s + g.players.length, 0);
  assert.strictEqual(totalPlayers, 7);
  for (const group of stage.groups) {
    const n = group.players.length;
    const expectedMatches = n * (n - 1) / 2;
    assert.strictEqual(group.matches.length, expectedMatches);
  }
}

function testGroupStandings() {
  const players = makePlayers(4);
  const stage = Groups.createGroupStage(players, { groupCount: 1 });
  const group = stage.groups[0];

  const matches = group.matches.map((m, i) => ({
    ...m,
    winner: i < 2 ? m.p1 : m.p2,
    sets: i < 2 ? [3, 0] : [0, 3],
    group: 0,
    bracket: 'group',
  }));

  const standings = Groups.computeGroupStandings(group, matches);
  assert.strictEqual(standings.length, 4);
  assert.strictEqual(standings[0].matchPoints >= standings[3].matchPoints, true);

  for (const row of standings) {
    assert.strictEqual(row.wins + row.losses, 3, 'Jeder spielt 3 Spiele in 4er-Gruppe');
    assert.strictEqual(row.matchPoints, row.wins * 2 + row.losses * 1, 'ITTF: Sieg=2, Niederlage=1');
  }
}

function testGroupStandingsHeadToHead() {
  const players = makePlayers(3);
  const stage = Groups.createGroupStage(players, { groupCount: 1 });
  const group = stage.groups[0];

  const matches = [
    { round: 1, p1: 'p1', p2: 'p2', winner: 'p1', sets: [3, 0], group: 0, bracket: 'group' },
    { round: 1, p1: 'p2', p2: 'p3', winner: 'p2', sets: [3, 0], group: 0, bracket: 'group' },
    { round: 1, p1: 'p1', p2: 'p3', winner: 'p3', sets: [3, 0], group: 0, bracket: 'group' },
  ];

  const standings = Groups.computeGroupStandings(group, matches);
  assert.strictEqual(standings.length, 3);
  for (const row of standings) {
    assert.strictEqual(row.wins, 1, 'Jeder hat 1 Sieg');
    assert.strictEqual(row.losses, 1, 'Jeder hat 1 Niederlage');
    assert.strictEqual(row.matchPoints, 3, 'Jeder hat 3 Matchpunkte');
  }
}

function testSelectQualifiers() {
  const players = makePlayers(8);
  const stage = Groups.createGroupStage(players, { groupCount: 2 });

  const matches = [];
  for (const group of stage.groups) {
    for (const m of group.matches) {
      matches.push({ ...m, winner: m.p1, sets: [3, 0], group: group.index, bracket: 'group' });
    }
  }

  const groupStandings = Groups.computeAllGroupStandings(stage, matches);
  const qualifiers = Groups.selectQualifiers(groupStandings, 1);
  assert.strictEqual(qualifiers.length, 2, '2 Gruppen = 2 Qualifikanten bei 1 pro Gruppe');

  const qualifiers2 = Groups.selectQualifiers(groupStandings, 2);
  assert.strictEqual(qualifiers2.length, 4, '2 Gruppen = 4 Qualifikanten bei 2 pro Gruppe');
}

function testSelectTierPlayers() {
  const players = makePlayers(8);
  const standings = players.map((p, i) => ({
    player: p,
    rank: i + 1,
    points: 10 - i,
    matchPoints: 10 - i,
    setsWon: 10 - i,
    setsLost: i,
    setDiff: 10 - i * 2,
    wins: 5 - i,
    losses: i,
    buchholz: 0,
  }));

  const tiers = Groups.selectTierPlayers(standings, 4);
  assert.strictEqual(tiers.length, 2);
  assert.strictEqual(tiers[0].length, 4);
  assert.strictEqual(tiers[1].length, 4);
  assert.strictEqual(tiers[0][0].id, 'p1', 'Bester in Tier 1');
  assert.strictEqual(tiers[1][0].id, 'p5', 'Fünfter in Tier 2');
}

function testComputeOverallStandings() {
  const players = makePlayers(8);
  const stage = Groups.createGroupStage(players, { groupCount: 2 });

  const matches = [];
  for (const group of stage.groups) {
    for (const m of group.matches) {
      matches.push({ ...m, winner: m.p1, sets: [3, 1], group: group.index, bracket: 'group' });
    }
  }

  const overall = Groups.computeOverallStandings(stage, matches);
  assert.strictEqual(overall.length, 8);
  for (let i = 1; i < overall.length; i++) {
    assert.ok(overall[i - 1].matchPoints >= overall[i].matchPoints, 'Absteigend nach Matchpunkten sortiert');
  }
}

function testFormatsRoundsForGroups() {
  const rounds = Formats.roundsFor(Formats.GROUPS_KNOCKOUT, 8, { groupCount: 2, qualifiersPerGroup: 1 });
  assert.strictEqual(rounds, 3 + 1, '3 Gruppenrunden + 1 Finalrunde (2 Qualifikanten)');

  const medalsRounds = Formats.roundsFor(Formats.GROUP_MEDALS, 8, { groupCount: 2 });
  assert.strictEqual(medalsRounds, 3, 'Nur Gruppenrunden, keine Finalrunde');
}

const tests = [
  testSnakeSeed,
  testSnakeSeedUneven,
  testGroupCountFor,
  testCreateGroupStage,
  testCreateGroupStageOddGroup,
  testGroupStandings,
  testGroupStandingsHeadToHead,
  testSelectQualifiers,
  testSelectTierPlayers,
  testComputeOverallStandings,
  testFormatsRoundsForGroups,
];

for (const test of tests) {
  test();
  console.log('OK  ' + test.name);
}
console.log('Alle Gruppen-Tests bestanden.');
