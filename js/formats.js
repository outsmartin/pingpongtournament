(function (global) {
  'use strict';

  const BERLINER = 'berliner';
  const ROUND_ROBIN = 'roundRobin';
  const SINGLE_ELIMINATION = 'singleElimination';
  const DOUBLE_ELIMINATION = 'doubleElimination';
  const GROUPS_KNOCKOUT = 'groupsKnockout';
  const GROUP_MEDALS = 'groupMedals';
  const GIANT_RR_BRACKETS = 'giantRrBrackets';
  const GIANT_RR_GROUPS = 'giantRrGroups';
  const SWISS = 'swiss';
  const LADDER = 'ladder';
  const DOUBLES = 'doubles';
  const SINGLE_MATCH = 'singleMatch';

  const ALL_FORMATS = [
    BERLINER,
    ROUND_ROBIN,
    SINGLE_ELIMINATION,
    DOUBLE_ELIMINATION,
    GROUPS_KNOCKOUT,
    GROUP_MEDALS,
    GIANT_RR_BRACKETS,
    GIANT_RR_GROUPS,
    SWISS,
    LADDER,
    DOUBLES,
    SINGLE_MATCH,
  ];

  const LABELS = {
    [BERLINER]: 'Berliner System',
    [ROUND_ROBIN]: 'Jeder gegen jeden',
    [SINGLE_ELIMINATION]: 'K.o.-System',
    [DOUBLE_ELIMINATION]: 'Doppel-K.o.',
    [GROUPS_KNOCKOUT]: 'Gruppen + K.o.',
    [GROUP_MEDALS]: 'Gruppen-Medaillen',
    [GIANT_RR_BRACKETS]: 'Riesen-Rundenturnier (K.o.-Runden)',
    [GIANT_RR_GROUPS]: 'Riesen-Rundenturnier (Gruppen)',
    [SWISS]: 'Schweizer System',
    [LADDER]: 'Leiter',
    [DOUBLES]: 'Doppel',
    [SINGLE_MATCH]: 'Einzelspiel',
  };

  const DESCRIPTIONS = {
    [BERLINER]: 'Nach jeder Runde werden Spieler mit gleichen Punkten untereinander per Los gepaart. Gegner treffen nicht zweimal aufeinander; ein Freilos zählt als Sieg. Spieler können während des Turniers nachgemeldet werden.',
    [ROUND_ROBIN]: 'Alle spielen genau einmal gegeneinander. Bei ungerader Spielerzahl pausiert pro Runde ein Spieler; diese Pause gibt keine Punkte. Die Rundenzahl wird automatisch berechnet.',
    [SINGLE_ELIMINATION]: 'Klassischer K.o.-Baum: Wer verliert, ist ausgeschieden. Die Setzliste bestimmt die Paarungen, Freilose gehen an die bestplatzierten Spieler. Optional mit Trostrunde für die Verlierer der ersten Runde.',
    [DOUBLE_ELIMINATION]: 'Wer zweimal verliert, ist ausgeschieden. Es gibt einen Gewinner- und einen Verlierer-Baum; das große Finale wird bei Bedarf wiederholt.',
    [GROUPS_KNOCKOUT]: 'Die Spieler werden per Schlangen-Setzliste auf Gruppen verteilt und spielen darin jeder gegen jeden. Die Besten jeder Gruppe ziehen in eine gemeinsame K.o.-Finalrunde ein.',
    [GROUP_MEDALS]: 'Wie Gruppen + K.o., aber ohne gemeinsame Finalrunde: Jede Gruppe spielt für sich und vergibt eigene Gold-, Silber- und Bronze-Medaillen.',
    [GIANT_RR_BRACKETS]: 'Alle spielen eine große Rundenturnier-Vorrunde. Danach werden die Spieler nach Platzierung in Leistungsstufen aufgeteilt, die jeweils als K.o.-Baum ausgespielt werden.',
    [GIANT_RR_GROUPS]: 'Alle spielen eine große Rundenturnier-Vorrunde. Danach werden die Spieler nach Platzierung in Leistungsstufen aufgeteilt, die jeweils als neue Gruppe (jeder gegen jeden) ausgespielt werden.',
    [SWISS]: 'Wie das Berliner System werden nach jeder Runde Spieler mit gleicher Punktzahl gepaart, ohne dass jemand ausscheidet. Im Unterschied zum Berliner System gibt es kein Freilos als Sieg.',
    [LADDER]: 'Laufendes Format über einen längeren Zeitraum: Spieler fordern einander heraus. Der Gewinner steigt in der Leiter auf, der Verlierer steigt ab (Kings Table).',
    [DOUBLES]: 'Feste Zweier-Teams spielen gegeneinander. Die Turnierlogik entspricht den Einzel-Formaten, es treten aber Teams statt einzelner Spieler an.',
    [SINGLE_MATCH]: 'Ein einzelnes Spiel zwischen zwei Spielern über eine feste Satzanzahl (Best of). Ideal für einzelne Herausforderungen oder Pausen-Spiele.',
  };

  const ROUND_BASED = new Set([BERLINER, ROUND_ROBIN, SWISS, LADDER]);
  const BRACKET_BASED = new Set([SINGLE_ELIMINATION, DOUBLE_ELIMINATION, SINGLE_MATCH]);
  const GROUP_BASED = new Set([GROUPS_KNOCKOUT, GROUP_MEDALS, GIANT_RR_BRACKETS, GIANT_RR_GROUPS]);
  const TEAM_BASED = new Set([DOUBLES]);

  const SUPPORTS_LATE_JOIN = new Set([BERLINER, SWISS, LADDER]);
  const SUPPORTS_FREILOS = new Set([BERLINER]);
  const HAS_FIXED_ROUNDS = new Set([BERLINER, SWISS, ROUND_ROBIN]);

  function isValidFormat(format) {
    return ALL_FORMATS.includes(format);
  }

  function label(format) {
    return LABELS[format] || format;
  }

  function description(format) {
    return DESCRIPTIONS[format] || '';
  }

  function isRoundBased(format) {
    return ROUND_BASED.has(format);
  }

  function isBracketBased(format) {
    return BRACKET_BASED.has(format);
  }

  function isGroupBased(format) {
    return GROUP_BASED.has(format);
  }

  function isTeamBased(format) {
    return TEAM_BASED.has(format);
  }

  function supportsLateJoin(format) {
    return SUPPORTS_LATE_JOIN.has(format);
  }

  function hasFixedRounds(format) {
    return HAS_FIXED_ROUNDS.has(format);
  }

  function roundsFor(format, playerCount, options) {
    const opts = options || {};
    switch (format) {
      case ROUND_ROBIN:
        return playerCount % 2 === 0 ? Math.max(0, playerCount - 1) : playerCount;
      case BERLINER:
      case SWISS:
        return Math.max(1, Math.ceil(playerCount / 2));
      case SINGLE_ELIMINATION: {
        const size = nextPowerOfTwo(playerCount);
        return Math.log2(size);
      }
      case DOUBLE_ELIMINATION: {
        const size = nextPowerOfTwo(playerCount);
        const winnerRounds = Math.log2(size);
        const loserRounds = playerCount <= 2 ? 0 : Math.log2(nextPowerOfTwo(playerCount - 1));
        return winnerRounds + loserRounds + 1;
      }
      case SINGLE_MATCH:
        return 1;
      case GROUPS_KNOCKOUT:
      case GROUP_MEDALS: {
        const groupCount = opts.groupCount || Math.max(2, Math.ceil(playerCount / 4));
        const groupSize = Math.ceil(playerCount / groupCount);
        const groupRounds = groupSize % 2 === 0 ? groupSize - 1 : groupSize;
        if (format === GROUP_MEDALS) return groupRounds;
        const qualifiers = opts.qualifiersPerGroup || 1;
        const finalists = groupCount * qualifiers;
        const finalRounds = Math.ceil(Math.log2(nextPowerOfTwo(finalists)));
        return groupRounds + finalRounds;
      }
      case GIANT_RR_BRACKETS:
      case GIANT_RR_GROUPS: {
        const poolRounds = playerCount % 2 === 0 ? playerCount - 1 : playerCount;
        const tierSize = opts.tierSize || 4;
        const tierCount = Math.ceil(playerCount / tierSize);
        const tierRounds = format === GIANT_RR_BRACKETS
          ? Math.ceil(Math.log2(nextPowerOfTwo(tierSize)))
          : (tierSize % 2 === 0 ? tierSize - 1 : tierSize);
        return poolRounds + tierRounds;
      }
      case LADDER:
        return 0;
      case DOUBLES:
        return roundsFor(opts.baseFormat || ROUND_ROBIN, playerCount, opts);
      default:
        return Math.max(1, Math.ceil(playerCount / 2));
    }
  }

  function nextPowerOfTwo(n) {
    let power = 1;
    while (power < n) power *= 2;
    return power;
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
    SINGLE_ELIMINATION,
    DOUBLE_ELIMINATION,
    GROUPS_KNOCKOUT,
    GROUP_MEDALS,
    GIANT_RR_BRACKETS,
    GIANT_RR_GROUPS,
    SWISS,
    LADDER,
    DOUBLES,
    SINGLE_MATCH,
    ALL_FORMATS,
    LABELS,
    DESCRIPTIONS,
    isValidFormat,
    label,
    description,
    isRoundBased,
    isBracketBased,
    isGroupBased,
    isTeamBased,
    supportsLateJoin,
    hasFixedRounds,
    roundsFor,
    nextPowerOfTwo,
    createRoundRobinPairing,
    recommendFormat,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Formats = api;
})(typeof window !== 'undefined' ? window : globalThis);
