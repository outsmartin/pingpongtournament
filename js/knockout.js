(function (global) {
  'use strict';

  function nextPowerOfTwo(n) {
    let power = 1;
    while (power < n) power *= 2;
    return power;
  }

  function seedOrder(size) {
    const rounds = Math.log2(size) | 0;
    let order = [1, 2];
    for (let r = 1; r < rounds; r++) {
      const next = [];
      const sum = order.length * 2 + 1;
      for (let i = 0; i < order.length; i++) {
        const s = order[i];
        if (i % 2 === 0) {
          next.push(s);
          next.push(sum - s);
        } else {
          next.push(sum - s);
          next.push(s);
        }
      }
      order = next;
    }
    return order;
  }

  function createSingleEliminationBracket(players, options) {
    const opts = options || {};
    const count = players.length;
    if (count < 2) return { rounds: [], totalRounds: 0, bracketSize: 0 };
    const bracketSize = nextPowerOfTwo(count);
    const totalRounds = Math.log2(bracketSize) | 0;
    const order = seedOrder(bracketSize);
    const bySeed = new Map(players.map((p) => [p.seed || 9999, p]));
    const sorted = players.slice().sort((a, b) => (a.seed || 9999) - (b.seed || 9999));
    const slots = order.map((seed) => sorted[seed - 1] || null);
    const rounds = [];
    const firstRound = [];
    for (let i = 0; i < bracketSize; i += 2) {
      const p1 = slots[i];
      const p2 = slots[i + 1];
      if (p1 && p2) {
        firstRound.push({ p1: p1, p2: p2, winner: null, sets: null, bracket: 'main', slot: i / 2 });
      } else if (p1 && !p2) {
        firstRound.push({ p1: p1, p2: null, winner: p1.id, sets: null, bye: true, bracket: 'main', slot: i / 2 });
      } else if (!p1 && p2) {
        firstRound.push({ p1: p2, p2: null, winner: p2.id, sets: null, bye: true, bracket: 'main', slot: i / 2 });
      }
    }
    rounds.push(firstRound);
    for (let r = 1; r < totalRounds; r++) {
      const matchCount = bracketSize >> (r + 1);
      const round = [];
      for (let i = 0; i < matchCount; i++) {
        round.push({ p1: null, p2: null, winner: null, sets: null, bracket: 'main', slot: i, pending: true });
      }
      rounds.push(round);
    }
    return { rounds, totalRounds, bracketSize };
  }

  function advanceSingleElimination(bracket, matches) {
    const { rounds, totalRounds } = bracket;
    for (let r = 0; r < totalRounds - 1; r++) {
      const currentRound = rounds[r];
      const nextRound = rounds[r + 1];
      for (let i = 0; i < nextRound.length; i++) {
        const nextMatch = nextRound[i];
        if (nextMatch.p1 && nextMatch.p2) continue;
        const source1 = currentRound[i * 2];
        const source2 = currentRound[i * 2 + 1];
        const winner1 = source1 ? resolveWinner(source1, matches) : null;
        const winner2 = source2 ? resolveWinner(source2, matches) : null;
        if (winner1 && !nextMatch.p1) nextMatch.p1 = winner1;
        if (winner2 && !nextMatch.p2) nextMatch.p2 = winner2;
        if (nextMatch.p1 && nextMatch.p2) nextMatch.pending = false;
      }
    }
    return bracket;
  }

  function resolveWinner(match, allMatches) {
    if (match.bye) return match.p1;
    const found = allMatches.find((m) =>
      m.bracket === match.bracket &&
      m.slot === match.slot &&
      m.bracketRound === match.bracketRound
    );
    if (found && found.winner) {
      return found.winner === found.p1 ? { id: found.p1, name: found.p1Name } : { id: found.p2, name: found.p2Name };
    }
    if (match.winner) {
      return match.winner === match.p1.id ? match.p1 : match.p2;
    }
    return null;
  }

  function createConsolationBracket(firstRoundLosers) {
    if (firstRoundLosers.length < 2) return { rounds: [], totalRounds: 0, bracketSize: 0 };
    const count = firstRoundLosers.length;
    const bracketSize = nextPowerOfTwo(count);
    const totalRounds = Math.log2(bracketSize) | 0;
    const sorted = firstRoundLosers.slice().sort((a, b) => (a.seed || 9999) - (b.seed || 9999));
    const rounds = [];
    const firstRound = [];
    for (let i = 0; i < count; i += 2) {
      const p1 = sorted[i];
      const p2 = sorted[i + 1] || null;
      if (p1 && p2) {
        firstRound.push({ p1, p2, winner: null, sets: null, bracket: 'consolation', slot: i / 2 });
      } else if (p1) {
        firstRound.push({ p1, p2: null, winner: p1.id, sets: null, bye: true, bracket: 'consolation', slot: i / 2 });
      }
    }
    rounds.push(firstRound);
    for (let r = 1; r < totalRounds; r++) {
      const matchCount = Math.ceil(firstRound.length / Math.pow(2, r));
      const round = [];
      for (let i = 0; i < matchCount; i++) {
        round.push({ p1: null, p2: null, winner: null, sets: null, bracket: 'consolation', slot: i, pending: true });
      }
      rounds.push(round);
    }
    return { rounds, totalRounds, bracketSize };
  }

  function doubleEliminationLoserRounds(playerCount) {
    if (playerCount <= 2) return 0;
    return Math.log2(nextPowerOfTwo(playerCount - 1)) | 0;
  }

  function createDoubleEliminationBracket(players) {
    const count = players.length;
    if (count < 2) return { winners: null, losers: null, grandFinal: null };
    const winners = createSingleEliminationBracket(players);
    const losers = {
      rounds: [],
      totalRounds: doubleEliminationLoserRounds(count),
      bracketSize: nextPowerOfTwo(Math.max(1, count - 1)),
    };
    const grandFinal = {
      p1: null,
      p2: null,
      winner: null,
      sets: null,
      bracket: 'grandFinal',
      slot: 0,
      pending: true,
      reset: false,
    };
    return { winners, losers, grandFinal };
  }

  function createDoubleEliminationLosersBracket(losers) {
    const sorted = losers.slice().sort((a, b) =>
      (b.eliminationRound || 0) - (a.eliminationRound || 0) ||
      (a.seed || 9999) - (b.seed || 9999)
    );
    const seeded = sorted.map((player, index) => Object.assign({}, player, { seed: index + 1 }));
    return createSingleEliminationBracket(seeded);
  }

  function computeKnockoutStandings(players, matches, format) {
    const rows = new Map();
    for (const p of players) {
      rows.set(p.id, {
        player: p,
        points: 0,
        wins: 0,
        losses: 0,
        setsWon: 0,
        setsLost: 0,
        eliminated: false,
        eliminationRound: null,
        placement: null,
      });
    }
    for (const m of matches) {
      if (m.winner === null || m.bye === true) continue;
      if (m.p2 === null) continue;
      const a = rows.get(m.p1);
      const b = rows.get(m.p2);
      if (!a || !b) continue;
      const sets = m.sets || [3, 0];
      a.setsWon += sets[0];
      a.setsLost += sets[1];
      b.setsWon += sets[1];
      b.setsLost += sets[0];
      const winner = m.winner === m.p1 ? a : b;
      const loser = m.winner === m.p1 ? b : a;
      winner.wins += 1;
      winner.points += 1;
      loser.losses += 1;
      if (format === 'singleElimination') {
        loser.eliminated = true;
        loser.eliminationRound = m.round;
      } else if (format === 'doubleElimination') {
        if (loser.losses >= 2) {
          loser.eliminated = true;
          loser.eliminationRound = m.round;
        }
      }
    }
    const list = Array.from(rows.values());
    list.sort((x, y) => {
      if (x.eliminated !== y.eliminated) return x.eliminated ? 1 : -1;
      if (x.eliminated && y.eliminated) {
        return (y.eliminationRound || 0) - (x.eliminationRound || 0) ||
          y.wins - x.wins ||
          (x.player.seed || 9999) - (y.player.seed || 9999);
      }
      return y.wins - x.wins ||
        y.setsWon - y.setsLost - (x.setsWon - x.setsLost) ||
        (x.player.seed || 9999) - (y.player.seed || 9999);
    });
    list.forEach((row, i) => {
      row.rank = i + 1;
      row.placement = i + 1;
    });
    return list;
  }

  const api = {
    nextPowerOfTwo,
    seedOrder,
    createSingleEliminationBracket,
    advanceSingleElimination,
    createConsolationBracket,
    createDoubleEliminationBracket,
    createDoubleEliminationLosersBracket,
    doubleEliminationLoserRounds,
    computeKnockoutStandings,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Knockout = api;
})(typeof window !== 'undefined' ? window : globalThis);
