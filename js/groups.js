(function (global) {
  'use strict';

  function snakeSeed(players, groupCount) {
    const sorted = players.slice().sort((a, b) => (a.seed || 9999) - (b.seed || 9999));
    const groups = Array.from({ length: groupCount }, () => []);
    let direction = 1;
    let groupIndex = 0;
    for (const player of sorted) {
      groups[groupIndex].push(player);
      groupIndex += direction;
      if (groupIndex >= groupCount) {
        groupIndex = groupCount - 1;
        direction = -1;
      } else if (groupIndex < 0) {
        groupIndex = 0;
        direction = 1;
      }
    }
    return groups;
  }

  function groupCountFor(playerCount, targetSize) {
    const size = targetSize || 4;
    return Math.max(2, Math.ceil(playerCount / size));
  }

  function createGroupStage(players, options) {
    const opts = options || {};
    const groupCount = opts.groupCount || groupCountFor(players.length, opts.targetGroupSize);
    const seeding = opts.seeding || 'snake';
    let groups;
    if (seeding === 'random') {
      const shuffled = players.slice();
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      groups = Array.from({ length: groupCount }, () => []);
      shuffled.forEach((p, i) => groups[i % groupCount].push(p));
    } else if (seeding === 'rank') {
      const sorted = players.slice().sort((a, b) => (a.seed || 9999) - (b.seed || 9999));
      groups = Array.from({ length: groupCount }, () => []);
      sorted.forEach((p, i) => groups[i % groupCount].push(p));
    } else {
      groups = snakeSeed(players, groupCount);
    }
    const groupData = groups.map((members, gi) => {
      const groupPlayers = members.map((p) => p.id);
      const matches = [];
      const rounds = members.length % 2 === 0 ? members.length - 1 : members.length;
      const rotation = members.map((p) => p.id);
      if (members.length % 2 === 1) rotation.push(null);
      for (let r = 0; r < rounds; r++) {
        for (let i = 0; i < rotation.length / 2; i++) {
          const first = rotation[i];
          const second = rotation[rotation.length - 1 - i];
          if (first === null || second === null) continue;
          matches.push({
            round: r + 1,
            p1: first,
            p2: second,
            winner: null,
            sets: null,
            group: gi,
            bracket: 'group',
          });
        }
        rotation.splice(1, 0, rotation.pop());
      }
      return {
        index: gi,
        name: String.fromCharCode(65 + gi),
        players: members,
        playerIds: groupPlayers,
        matches,
        rounds,
      };
    });
    return { groups: groupData, groupCount, totalGroupRounds: Math.max(...groupData.map((g) => g.rounds)) };
  }

  function computeGroupStandings(group, allMatches) {
    const rows = new Map();
    for (const p of group.players) {
      rows.set(p.id, {
        player: p,
        points: 0,
        matchPoints: 0,
        wins: 0,
        losses: 0,
        setsWon: 0,
        setsLost: 0,
        gamePointsWon: 0,
        gamePointsLost: 0,
        opponents: [],
      });
    }
    const groupMatches = allMatches.filter((m) => m.group === group.index && m.bracket === 'group');
    for (const m of groupMatches) {
      if (m.winner === null) continue;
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
      winner.wins += 1;
      winner.matchPoints += 2;
      loser.losses += 1;
      loser.matchPoints += 1;
    }
    for (const row of rows.values()) {
      row.points = row.matchPoints;
      row.setDiff = row.setsWon - row.setsLost;
      row.buchholz = row.opponents.reduce((sum, id) => sum + (rows.get(id) ? rows.get(id).matchPoints : 0), 0);
    }
    const list = Array.from(rows.values());
    list.sort((x, y) => {
      if (y.matchPoints !== x.matchPoints) return y.matchPoints - x.matchPoints;
      const h2h = headToHead(x, y, groupMatches);
      if (h2h !== 0) return h2h;
      if (y.setDiff !== x.setDiff) return y.setDiff - x.setDiff;
      if (y.setsWon !== x.setsWon) return y.setsWon - x.setsWon;
      return (x.player.seed || 9999) - (y.player.seed || 9999);
    });
    list.forEach((row, i) => {
      row.rank = i + 1;
      row.groupRank = i + 1;
    });
    return list;
  }

  function headToHead(a, b, matches) {
    const direct = matches.filter((m) =>
      (m.p1 === a.player.id && m.p2 === b.player.id) ||
      (m.p1 === b.player.id && m.p2 === a.player.id)
    );
    if (direct.length === 0) return 0;
    let aWins = 0;
    let bWins = 0;
    for (const m of direct) {
      if (m.winner === a.player.id) aWins++;
      else if (m.winner === b.player.id) bWins++;
    }
    return bWins - aWins;
  }

  function computeAllGroupStandings(groupStage, allMatches) {
    return groupStage.groups.map((g) => ({
      group: g,
      standings: computeGroupStandings(g, allMatches),
    }));
  }

  function selectQualifiers(groupStandings, qualifiersPerGroup) {
    const count = qualifiersPerGroup || 1;
    const qualifiers = [];
    for (const { standings } of groupStandings) {
      for (let i = 0; i < Math.min(count, standings.length); i++) {
        qualifiers.push({
          player: standings[i].player,
          groupRank: i + 1,
          groupIndex: standings[i].player.groupIndex,
        });
      }
    }
    qualifiers.sort((a, b) => {
      if (a.groupRank !== b.groupRank) return a.groupRank - b.groupRank;
      return (a.player.seed || 9999) - (b.player.seed || 9999);
    });
    return qualifiers.map((q) => q.player);
  }

  function selectTierPlayers(allStandings, tierSize) {
    const sorted = allStandings.slice().sort((a, b) => a.rank - b.rank);
    const tiers = [];
    for (let i = 0; i < sorted.length; i += tierSize) {
      tiers.push(sorted.slice(i, i + tierSize).map((s) => s.player));
    }
    return tiers;
  }

  function computeOverallStandings(groupStage, allMatches) {
    const allRows = [];
    for (const group of groupStage.groups) {
      const standings = computeGroupStandings(group, allMatches);
      for (const row of standings) {
        allRows.push(row);
      }
    }
    allRows.sort((x, y) => {
      if (y.matchPoints !== x.matchPoints) return y.matchPoints - x.matchPoints;
      if (y.setDiff !== x.setDiff) return y.setDiff - x.setDiff;
      if (y.setsWon !== x.setsWon) return y.setsWon - x.setsWon;
      return (x.player.seed || 9999) - (y.player.seed || 9999);
    });
    allRows.forEach((row, i) => {
      row.overallRank = i + 1;
    });
    return allRows;
  }

  const api = {
    snakeSeed,
    groupCountFor,
    createGroupStage,
    computeGroupStandings,
    computeAllGroupStandings,
    computeOverallStandings,
    selectQualifiers,
    selectTierPlayers,
    headToHead,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Groups = api;
})(typeof window !== 'undefined' ? window : globalThis);
