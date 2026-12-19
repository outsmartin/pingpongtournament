(function (global) {
  'use strict';

  function createTeams(players, options) {
    const opts = options || {};
    if (opts.teams && Array.isArray(opts.teams)) {
      return opts.teams.map((team, i) => ({
        id: 'team_' + (i + 1),
        name: team.name || 'Team ' + (i + 1),
        players: team.players,
        seed: team.seed || i + 1,
      }));
    }
    const sorted = players.slice().sort((a, b) => (a.seed || 9999) - (b.seed || 9999));
    const teams = [];
    for (let i = 0; i + 1 < sorted.length; i += 2) {
      teams.push({
        id: 'team_' + (teams.length + 1),
        name: sorted[i].name + ' / ' + sorted[i + 1].name,
        players: [sorted[i], sorted[i + 1]],
        seed: teams.length + 1,
      });
    }
    return teams;
  }

  function parseTeamRegistrations(text) {
    const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
    const teams = [];
    for (const line of lines) {
      const parts = line.split('=').map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 2) {
        teams.push({
          id: 'team_' + (teams.length + 1),
          name: parts.slice(0, 2).join(' / '),
          players: parts.slice(0, 2).map((name, pi) => ({
            id: 'tp_' + teams.length + '_' + pi,
            name,
            seed: teams.length * 2 + pi + 1,
          })),
          seed: teams.length + 1,
        });
      }
    }
    return teams;
  }

  function computeTeamStandings(teams, matches) {
    const rows = new Map();
    for (const t of teams) {
      rows.set(t.id, {
        team: t,
        player: t,
        points: 0,
        wins: 0,
        losses: 0,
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
        row.points += 1;
        row.wins += 1;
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
      winner.points += 1;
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
        (x.team.seed || 9999) - (y.team.seed || 9999)
    );
    list.forEach((row, i) => {
      row.rank = i + 1;
    });
    return list;
  }

  const api = {
    createTeams,
    parseTeamRegistrations,
    computeTeamStandings,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Doubles = api;
})(typeof window !== 'undefined' ? window : globalThis);
