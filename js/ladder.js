(function (global) {
  'use strict';

  function createLadder(players) {
    const sorted = players.slice().sort((a, b) => (a.seed || 9999) - (b.seed || 9999));
    return sorted.map((p, i) => ({
      player: p,
      position: i + 1,
      wins: 0,
      losses: 0,
      setsWon: 0,
      setsLost: 0,
      streak: 0,
      lastPlayed: null,
    }));
  }

  function recordLadderMatch(ladder, winnerId, loserId, sets) {
    const winnerIndex = ladder.findIndex((e) => e.player.id === winnerId);
    const loserIndex = ladder.findIndex((e) => e.player.id === loserId);
    if (winnerIndex === -1 || loserIndex === -1) return ladder;
    const winner = ladder[winnerIndex];
    const loser = ladder[loserIndex];
    const score = sets || [3, 0];

    winner.wins += 1;
    winner.setsWon += score[0];
    winner.setsLost += score[1];
    winner.streak = winner.streak >= 0 ? winner.streak + 1 : 1;
    winner.lastPlayed = Date.now();

    loser.losses += 1;
    loser.setsWon += score[1];
    loser.setsLost += score[0];
    loser.streak = loser.streak <= 0 ? loser.streak - 1 : -1;
    loser.lastPlayed = Date.now();

    if (winner.position > loser.position) {
      const wp = winner.position;
      winner.position = loser.position;
      loser.position = wp;
      ladder[winnerIndex] = loser;
      ladder[loserIndex] = winner;
    }

    ladder.sort((a, b) => a.position - b.position);
    ladder.forEach((entry, i) => {
      entry.position = i + 1;
    });
    return ladder;
  }

  function getChallengeablePlayers(ladder, playerId, range) {
    const entry = ladder.find((e) => e.player.id === playerId);
    if (!entry) return [];
    const r = range || 3;
    const minPos = Math.max(1, entry.position - r);
    const maxPos = Math.min(ladder.length, entry.position + r);
    return ladder.filter((e) =>
      e.player.id !== playerId &&
      e.position >= minPos &&
      e.position <= maxPos
    );
  }

  function computeLadderStandings(ladder) {
    return ladder.map((entry, i) => ({
      player: entry.player,
      rank: i + 1,
      position: entry.position,
      wins: entry.wins,
      losses: entry.losses,
      setsWon: entry.setsWon,
      setsLost: entry.setsLost,
      streak: entry.streak,
      points: entry.wins * 2 + entry.losses,
    }));
  }

  function addPlayerToLadder(ladder, player) {
    const newEntry = {
      player,
      position: ladder.length + 1,
      wins: 0,
      losses: 0,
      setsWon: 0,
      setsLost: 0,
      streak: 0,
      lastPlayed: null,
    };
    ladder.push(newEntry);
    return ladder;
  }

  function removePlayerFromLadder(ladder, playerId) {
    const index = ladder.findIndex((e) => e.player.id === playerId);
    if (index === -1) return ladder;
    ladder.splice(index, 1);
    ladder.forEach((entry, i) => {
      entry.position = i + 1;
    });
    return ladder;
  }

  const api = {
    createLadder,
    recordLadderMatch,
    getChallengeablePlayers,
    computeLadderStandings,
    addPlayerToLadder,
    removePlayerFromLadder,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Ladder = api;
})(typeof window !== 'undefined' ? window : globalThis);
