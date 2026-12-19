(function (global) {
  'use strict';

  const POINTS_PER_WIN = 1;

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function pairKey(a, b) {
    return a < b ? a + '|' + b : b + '|' + a;
  }

  function computeStandings(players, matches) {
    const rows = new Map();
    for (const p of players) {
      rows.set(p.id, {
        player: p,
        points: 0,
        wins: 0,
        losses: 0,
        freilos: 0,
        setsWon: 0,
        setsLost: 0,
        opponents: [],
      });
    }
    for (const m of matches) {
      if (m.winner === null || m.bye === true) continue;
      if (m.p2 === null) {
        const row = rows.get(m.p1);
        if (!row) continue;
        row.points += POINTS_PER_WIN;
        row.wins += 1;
        row.freilos += 1;
        row.setsWon += 3;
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
    }
    const list = Array.from(rows.values());
    list.sort(
      (x, y) =>
        y.points - x.points ||
        y.buchholz - x.buchholz ||
        y.setsWon - y.setsLost - (x.setsWon - x.setsLost) ||
        (x.player.seed || 9999) - (y.player.seed || 9999) ||
        x.player.name.localeCompare(y.player.name, 'de')
    );
    list.forEach((row, i) => {
      row.rank = i + 1;
    });
    return list;
  }

  function maxMatching(pool, played) {
    if (pool.length < 2) return [];
    const first = pool[0];
    const rest = pool.slice(1);
    const target = Math.floor(pool.length / 2);
    let best = null;
    const candidates = rest.filter((c) => !played.has(pairKey(first.player.id, c.player.id)));
    for (const candidate of candidates) {
      const remaining = rest.filter((p) => p !== candidate);
      const sub = maxMatching(remaining, played);
      const candidateMatching = [[first, candidate]].concat(sub);
      if (!best || candidateMatching.length > best.length) best = candidateMatching;
      if (best.length >= target) return best;
    }
    const skipped = maxMatching(rest, played);
    if (!best || skipped.length > best.length) best = skipped;
    return best || [];
  }

  function matchedIds(pairs) {
    const ids = new Set();
    for (const [a, b] of pairs) {
      ids.add(a.player.id);
      ids.add(b.player.id);
    }
    return ids;
  }

  function freilosPreferenceOrder(pool, freilosIds) {
    return pool.slice().sort((a, b) => {
      const fa = freilosIds.has(a.player.id) ? 1 : 0;
      const fb = freilosIds.has(b.player.id) ? 1 : 0;
      if (fa !== fb) return fa - fb;
      return b.rank - a.rank;
    });
  }

  function* combinations(arr, k) {
    if (k === 0) {
      yield [];
      return;
    }
    if (arr.length < k) return;
    const first = arr[0];
    const rest = arr.slice(1);
    for (const c of combinations(rest, k - 1)) yield [first].concat(c);
    yield* combinations(rest, k);
  }

  function pairGroup(pool, played, freilosIds) {
    if (pool.length === 0) return { pairs: [], leftovers: [] };
    const parity = pool.length % 2;
    const preference = pool.slice().sort((a, b) => b.rank - a.rank);
    const maxDrops = Math.min(parity + 4, pool.length);
    for (let d = parity; d <= maxDrops; d += 2) {
      let tried = 0;
      for (const drops of combinations(preference, d)) {
        if (++tried > 60) break;
        const dropSet = new Set(drops);
        const rest = pool.filter((p) => !dropSet.has(p));
        if (rest.length === 0) continue;
        if (rest.length === 1) continue;
        const m = maxMatching(rest, played);
        if (m.length === Math.floor(rest.length / 2)) {
          return { pairs: m, leftovers: drops };
        }
      }
    }
    const m = maxMatching(pool, played);
    const matched = matchedIds(m);
    const leftovers = pool
      .filter((p) => !matched.has(p.player.id))
      .sort((a, b) => b.rank - a.rank);
    return { pairs: m, leftovers };
  }

  function addPairs(list, played, pairs) {
    for (const [a, b] of list) {
      played.add(pairKey(a.player.id, b.player.id));
      pairs.push({ p1: a.player, p2: b.player });
    }
  }

  function unpairedFrom(pool, pairsList) {
    const matched = matchedIds(pairsList);
    return pool.filter((p) => !matched.has(p.player.id));
  }

  function swapRepair(unpaired, roundPairs, played) {
    let pending = unpaired.slice();
    let progress = true;
    while (pending.length >= 2 && progress) {
      progress = false;
      outer: for (let i = 0; i < pending.length; i++) {
        for (let j = i + 1; j < pending.length; j++) {
          const a = pending[i].player;
          const b = pending[j].player;
          for (let k = roundPairs.length - 1; k >= 0; k--) {
            const x = roundPairs[k].p1;
            const y = roundPairs[k].p2;
            if (
              !played.has(pairKey(x.id, a.id)) &&
              !played.has(pairKey(y.id, b.id))
            ) {
              roundPairs.splice(k, 1);
              roundPairs.push({ p1: x, p2: a }, { p1: y, p2: b });
              played.add(pairKey(x.id, a.id));
              played.add(pairKey(y.id, b.id));
            } else if (
              !played.has(pairKey(x.id, b.id)) &&
              !played.has(pairKey(y.id, a.id))
            ) {
              roundPairs.splice(k, 1);
              roundPairs.push({ p1: x, p2: b }, { p1: y, p2: a });
              played.add(pairKey(x.id, b.id));
              played.add(pairKey(y.id, a.id));
            } else {
              continue;
            }
            pending.splice(j, 1);
            pending.splice(i, 1);
            progress = true;
            break outer;
          }
        }
      }
    }
    return pending;
  }

  function attemptPairing(groups, playedBase, freilosIds) {
    const played = new Set(playedBase);
    const pairs = [];
    let carry = [];
    for (const group of groups) {
      const pool = carry.concat(shuffle(group.rows));
      carry = [];
      const result = pairGroup(pool, played, freilosIds);
      addPairs(result.pairs, played, pairs);
      carry = result.leftovers;
    }
    let rest = carry;
    if (rest.length >= 2) {
      const m = maxMatching(rest, played);
      addPairs(m, played, pairs);
      rest = unpairedFrom(rest, m);
    }
    let pending = [];
    if (rest.length > 0) {
      pending = swapRepair(rest, pairs, played);
    }
    return { pairs, leftovers: pending };
  }

  function globalMatching(rows, playedBase) {
    if (rows.length === 0) return [];
    if (rows.length % 2 === 1) return null;
    const byId = new Map(rows.map((r) => [r.player.id, r]));
    const ids = rows.map((r) => r.player.id);
    function optionsIn(id, remaining) {
      return shuffle(
        remaining.filter((o) => o !== id && !playedBase.has(pairKey(id, o)))
      );
    }
    function solve(remaining) {
      if (remaining.length === 0) return [];
      let pick = remaining[0];
      let pickOptions = optionsIn(pick, remaining);
      for (const id of remaining) {
        const opts = optionsIn(id, remaining);
        if (opts.length < pickOptions.length) {
          pick = id;
          pickOptions = opts;
        }
        if (pickOptions.length === 0) break;
      }
      if (pickOptions.length === 0) return null;
      for (const o of pickOptions) {
        const rest = remaining.filter((x) => x !== pick && x !== o);
        const sub = solve(rest);
        if (sub) return [[byId.get(pick), byId.get(o)]].concat(sub);
      }
      return null;
    }
    return solve(ids.slice());
  }

  function buildGroups(rows) {
    const groups = [];
    for (const row of rows) {
      const last = groups[groups.length - 1];
      if (last && last.points === row.points) last.rows.push(row);
      else groups.push({ points: row.points, rows: [row] });
    }
    return groups;
  }

  function createPairing(players, matches) {
    const playedBase = new Set();
    const freilosIds = new Set();
    for (const m of matches) {
      if (m.p2 === null) freilosIds.add(m.p1);
      else playedBase.add(pairKey(m.p1, m.p2));
    }
    const standings = computeStandings(players, matches);
    const oddField = players.length % 2 === 1;
    let candidates = [null];
    if (oddField) {
      candidates = standings.slice().sort((a, b) => {
        const fa = freilosIds.has(a.player.id) ? 1 : 0;
        const fb = freilosIds.has(b.player.id) ? 1 : 0;
        if (fa !== fb) return fa - fb;
        if (a.points !== b.points) return a.points - b.points;
        return b.rank - a.rank;
      });
    }
    let best = null;
    for (const cand of candidates) {
      const activeRows = cand ? standings.filter((s) => s !== cand) : standings;
      const groups = buildGroups(activeRows);
      const attempts = oddField ? 10 : 40;
      for (let i = 0; i < attempts; i++) {
        const res = attemptPairing(groups, playedBase, freilosIds);
        if (res.leftovers.length === 0) {
          return finalize(res.pairs, cand ? cand.player : null, standings);
        }
        if (!best || res.pairs.length > best.pairs.length) {
          best = { pairs: res.pairs, leftovers: res.leftovers, cand };
        }
      }
      const gm = globalMatching(activeRows, new Set(playedBase));
      if (gm) {
        const gmPairs = gm.map(([a, b]) => ({ p1: a.player, p2: b.player }));
        return finalize(gmPairs, cand ? cand.player : null, standings);
      }
    }
    const pairs = best.pairs;
    let freilosPlayer = best.cand ? best.cand.player : null;
    let rest = best.leftovers;
    if (rest.length === 1 && !freilosPlayer) {
      freilosPlayer = rest[0].player;
      rest = [];
    }
    if (rest.length >= 2) {
      const m = maxMatching(rest, playedBase);
      const still = unpairedFrom(rest, m);
      addPairs(m, playedBase, pairs);
      const pending = swapRepair(still, pairs, playedBase);
      if (pending.length >= 2) {
        const forced = maxMatching(pending, new Set());
        addPairs(forced, playedBase, pairs);
      } else if (pending.length === 1 && !freilosPlayer) {
        freilosPlayer = pending[0].player;
      }
    }
    return finalize(pairs, freilosPlayer, standings);
  }

  function finalize(pairs, freilosPlayer, standings) {
    const rankOf = new Map(standings.map((s) => [s.player.id, s.rank]));
    pairs.sort(
      (a, b) =>
        Math.min(rankOf.get(a.p1.id), rankOf.get(a.p2.id)) -
        Math.min(rankOf.get(b.p1.id), rankOf.get(b.p2.id))
    );
    return { pairs, freilosPlayer };
  }

  const api = { POINTS_PER_WIN, shuffle, pairKey, computeStandings, createPairing };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Berliner = api;
})(typeof window !== 'undefined' ? window : globalThis);
