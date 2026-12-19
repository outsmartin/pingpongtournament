(function (global) {
  'use strict';

  const BERLINER = 'berliner';
  const ROUND_ROBIN = 'roundRobin';

  function isValidFormat(format) {
    return format === BERLINER || format === ROUND_ROBIN;
  }

  function label(format) {
    return format === ROUND_ROBIN ? 'Jeder gegen jeden' : 'Berliner System';
  }

  function roundsFor(format, playerCount) {
    if (format === ROUND_ROBIN) {
      return playerCount % 2 === 0 ? Math.max(0, playerCount - 1) : playerCount;
    }
    return Math.max(1, Math.ceil(playerCount / 2));
  }

  function createRoundRobinPairing(players, round) {
    const playerCount = players.length;
    const totalRounds = roundsFor(ROUND_ROBIN, playerCount);
    if (playerCount < 2 || !Number.isInteger(round) || round < 1 || round > totalRounds) {
      return { pairs: [], freilosPlayer: null };
    }
    const byId = new Map(players.map((p) => [p.id, p]));
    const rotation = players.map((p) => p.id);
    if (playerCount % 2 === 1) rotation.push(null);
    for (let r = 1; r < round; r++) {
      rotation.splice(1, 0, rotation.pop());
    }
    const pairs = [];
    let freilosPlayer = null;
    for (let i = 0; i < rotation.length / 2; i++) {
      const first = rotation[i];
      const second = rotation[rotation.length - 1 - i];
      if (first === null) freilosPlayer = byId.get(second);
      else if (second === null) freilosPlayer = byId.get(first);
      else pairs.push({ p1: byId.get(first), p2: byId.get(second) });
    }
    return { pairs, freilosPlayer };
  }

  function recommendFormat(playerCount, availableMinutes, tables, matchMinutes) {
    const tableCount = tables === undefined ? 1 : tables;
    const minutesPerMatch = matchMinutes === undefined ? 15 : matchMinutes;
    if (
      !Number.isInteger(playerCount) || playerCount < 2 ||
      !Number.isInteger(availableMinutes) || availableMinutes < 1 ||
      !Number.isInteger(tableCount) || tableCount < 1 ||
      !Number.isInteger(minutesPerMatch) || minutesPerMatch < 1
    ) {
      throw new Error('Ungültige Angaben');
    }
    const matchesPerRound = Math.floor(playerCount / 2);
    const roundRobinRounds = roundsFor(ROUND_ROBIN, playerCount);
    const roundRobinMinutes = roundRobinRounds * Math.ceil(matchesPerRound / tableCount) * minutesPerMatch;
    if (roundRobinMinutes <= availableMinutes) {
      return {
        format: ROUND_ROBIN,
        rounds: roundRobinRounds,
        estimatedMinutes: roundRobinMinutes,
        roundRobinMinutes,
        berlinerRoundMinutes: Math.ceil(matchesPerRound / tableCount) * minutesPerMatch,
      };
    }
    const berlinerRoundMinutes = Math.ceil(matchesPerRound / tableCount) * minutesPerMatch;
    const fittingRounds = Math.floor(availableMinutes / berlinerRoundMinutes);
    if (fittingRounds < 1) {
      return {
        format: null,
        rounds: 0,
        estimatedMinutes: 0,
        roundRobinMinutes,
        berlinerRoundMinutes,
      };
    }
    const rounds = Math.min(15, roundsFor(BERLINER, playerCount), fittingRounds);
    return {
      format: BERLINER,
      rounds,
      estimatedMinutes: rounds * berlinerRoundMinutes,
      roundRobinMinutes,
      berlinerRoundMinutes,
    };
  }

  const api = {
    BERLINER,
    ROUND_ROBIN,
    isValidFormat,
    label,
    roundsFor,
    createRoundRobinPairing,
    recommendFormat,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Formats = api;
})(typeof window !== 'undefined' ? window : globalThis);
