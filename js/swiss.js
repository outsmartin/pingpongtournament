(function (global) {
  'use strict';

  const POINTS_PER_WIN = 1;
  const POINTS_PER_BYE = 1;

  function pairKey(a, b) {
    return a < b ? a + '|' + b : b + '|' + a;
  }

  function computeSwissStandings(players, matches) {
    const rows = new Map();
    for (const p of players) {
      rows.set(p.id, {
        player: p,
        points: 0,
        wins: 0,
        losses: 0,
        byes: 0,
        setsWon: 0,
        setsLost: 0,
        opponents: [],
      });
    }
    for (const m of matches) {
      if (m.winner === null) continue;
      if (m.p2 === null || m.bye === true) {
        const row = rows.get(m.p1);
        if (!row) continue;
        if (m.bye === true && m.winner === null) continue;
        row.points += POINTS_PER_BYE;
        row.byes += 1;
        continue;
      }
      const a = rows.get(m.p1);
      const b = rows.get(m.p2);
      if (!a || !b) continue;
      const sets = m.sets || [3, 0];
      a.setsWon += sets[0];
      a.setsLost += sets[1];
      b.setsWon += sets[1];
      b.setsLost += sets[0];
      a.opponents.push(m.p2);
      b.opponents.push(m.p1);
      const winner = m.winner === m.p1 ? a : b;
      const loser = m.winner === m.p1 ? b : a;
      winner.points += POINTS_PER_WIN;
      winner.wins += 1;
      loser.losses += 1;
    }
    for (const row of rows.values()) {
      row.buchholz = row.opponents.reduce(
        (sum, id) => sum + (rows.get(id) ? rows.get(id).points : 0),
        0
      );
      row.sonnebornBerger = row.opponents.reduce((sum, id) => {
        const opp = rows.get(id);
        if (!opp) return sum;
        const direct = matches.find((m) =>
          ((m.p1 === row.player.id && m.p2 === id) || (m.p1 === id && m.p2 === row.player.id)) &&
          m.winner !== null
        );
        if (!direct) return sum;
        if (direct.winner === row.player.id) return sum + opp.points;
        return sum + opp.points / 2;
      }, 0);
    }
    const list = Array.from(rows.values());
    list.sort(
      (x, y) =>
        y.points - x.points ||
        y.buchholz - x.buchholz ||
        y.sonnebornBerger - x.sonnebornBerger ||
        y.setsWon - y.setsLost - (x.setsWon - x.setsLost) ||
        (x.player.seed || 9999) - (y.player.seed || 9999) ||
        x.player.name.localeCompare(y.player.name, 'de')
    );
    list.forEach((row, i) => {
      row.rank = i + 1;
    });
    return list;
  }

  function createSwissPairing(players, matches, options) {
    const opts = options || {};
    const allowRematch = opts.allowRematch || false;
    const playedBase = new Set();
    const byeIds = new Set();
    for (const m of matches) {
      if (m.p2 === null || m.bye === true) {
        byeIds.add(m.p1);
      } else {
        playedBase.add(pairKey(m.p1, m.p2));
      }
    }
    const standings = computeSwissStandings(players, matches);
    const oddField = players.length % 2 === 1;
    let byePlayer = null;
    let activeRows = standings.slice();

    if (oddField) {
      const candidates = standings.slice().sort((a, b) => {
        const ba = byeIds.has(a.player.id) ? 1 : 0;
        const bb = byeIds.has(b.player.id) ? 1 : 0;
        if (ba !== bb) return ba - bb;
        return a.points - b.points || b.rank - a.rank;
      });
      byePlayer = candidates[0] ? candidates[0].player : null;
      if (byePlayer) {
        activeRows = standings.filter((s) => s.player.id !== byePlayer.id);
      }
    }

    const groups = [];
    for (const row of activeRows) {
      const last = groups[groups.length - 1];
      if (last && last.points === row.points) last.rows.push(row);
      else groups.push({ points: row.points, rows: [row] });
    }

    const played = new Set(playedBase);
    const pairs = [];
    let carry = [];

    for (const group of groups) {
      const pool = carry.concat(group.rows);
      carry = [];
      const result = pairScoreGroup(pool, played, allowRematch);
      for (const [a, b] of result.pairs) {
        played.add(pairKey(a.player.id, b.player.id));
        pairs.push({ p1: a.player, p2: b.player });
      }
      carry = result.leftovers;
    }

    if (carry.length >= 2) {
      const result = pairScoreGroup(carry, played, true);
      for (const [a, b] of result.pairs) {
        played.add(pairKey(a.player.id, b.player.id));
        pairs.push({ p1: a.player, p2: b.player });
      }
      carry = result.leftovers;
    }

    if (carry.length === 1 && !byePlayer) {
      byePlayer = carry[0].player;
    } else if (carry.length === 1 && byePlayer) {
      const leftover = carry[0];
      for (let i = pairs.length - 1; i >= 0; i--) {
        const p = pairs[i];
        if (!playedBase.has(pairKey(p.p1.id, leftover.player.id))) {
          const oldP2 = p.p2;
          pairs[i] = { p1: p.p1, p2: leftover.player };
          pairs.push({ p1: oldP2, p2: byePlayer });
          byePlayer = null;
          break;
        }
        if (!playedBase.has(pairKey(p.p2.id, leftover.player.id))) {
          const oldP1 = p.p1;
          pairs[i] = { p1: leftover.player, p2: p.p2 };
          pairs.push({ p1: oldP1, p2: byePlayer });
          byePlayer = null;
          break;
        }
      }
    }

    const rankOf = new Map(standings.map((s) => [s.player.id, s.rank]));
    pairs.sort((a, b) => {
      const ra = Math.min(rankOf.get(a.p1.id) || 9999, rankOf.get(a.p2.id) || 9999);
      const rb = Math.min(rankOf.get(b.p1.id) || 9999, rankOf.get(b.p2.id) || 9999);
      return ra - rb;
    });

    return { pairs, freilosPlayer: byePlayer };
  }

  function pairScoreGroup(pool, played, allowRematch) {
    if (pool.length < 2) return { pairs: [], leftovers: pool };
    const pairs = [];
    const used = new Set();
    const sorted = pool.slice().sort((a, b) => a.rank - b.rank);

    for (let i = 0; i < sorted.length; i++) {
      if (used.has(sorted[i].player.id)) continue;
      const a = sorted[i];
      let found = null;
      for (let j = i + 1; j < sorted.length; j++) {
        if (used.has(sorted[j].player.id)) continue;
        const b = sorted[j];
        const key = pairKey(a.player.id, b.player.id);
        if (allowRematch || !played.has(key)) {
          found = b;
          break;
        }
      }
      if (found) {
        used.add(a.player.id);
        used.add(found.player.id);
        pairs.push([a, found]);
      }
    }

    const leftovers = sorted.filter((r) => !used.has(r.player.id));
    return { pairs, leftovers };
  }

  const api = {
    POINTS_PER_WIN,
    POINTS_PER_BYE,
    pairKey,
    computeSwissStandings,
    createSwissPairing,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Swiss = api;
})(typeof window !== 'undefined' ? window : globalThis);
