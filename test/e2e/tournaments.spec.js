'use strict';

const { test, expect } = require('@playwright/test');
const assert = require('assert');
const Formats = require('../../js/formats.js');

const players = 'Anna\nBen\nClara\nDavid\nEmma\nFinn\nGreta\nHenry';
const formats = [
  { id: 'berliner', label: 'Berliner System', players, rounds: '3' },
  { id: 'roundRobin', label: 'Jeder gegen jeden', players },
  { id: 'singleElimination', label: 'K.o.-System', players },
  { id: 'doubleElimination', label: 'Doppel-K.o.', players },
  { id: 'groupsKnockout', label: 'Gruppen + K.o.', players },
  { id: 'groupMedals', label: 'Gruppen-Medaillen', players },
  { id: 'giantRrBrackets', label: 'Riesen-Rundenturnier (K.o.-Runden)', players },
  { id: 'giantRrGroups', label: 'Riesen-Rundenturnier (Gruppen)', players },
  { id: 'swiss', label: 'Schweizer System', players, rounds: '3' },
  { id: 'ladder', label: 'Leiter', players, mode: 'ladder' },
  {
    id: 'doubles',
    label: 'Doppel',
    players: 'Anna Müller=Berta Schmidt\nClara Neu=David Alt\nEmma Jung=Finn Tal\nGreta Klein=Henry Berg',
  },
  { id: 'singleMatch', label: 'Einzelspiel', players: 'Anna\nBen' },
];

assert.deepStrictEqual(
  formats.map((format) => format.id).sort(),
  Formats.ALL_FORMATS.slice().sort(),
  'Jedes registrierte Turnierformat benötigt einen Playwright-Test.'
);

async function startTournament(page, format) {
  await page.goto('/');
  await page.locator('#tName').fill('Playwright – ' + format.label);
  await page.locator('#tFormat').selectOption(format.id);
  if (format.rounds) {
    await page.locator('#setupAdvanced > summary').click();
    await page.locator('#tRounds').fill(format.rounds);
  }
  await page.locator('#tPlayers').fill(format.players);
  await page.locator('#btnStart').click();
  await expect(page.locator('#formatBadge')).toBeVisible();
  await expect(page.locator('#formatBadge')).toHaveText(format.label);
  await expect(page.locator('#hero')).toBeHidden();
  await expect(page.locator('#tab-turnier')).toBeVisible();
}

async function capture(page, testInfo, name) {
  const path = testInfo.outputPath(`screenshots/${name}.png`);
  await page.locator('#toast').evaluate((element) => { element.hidden = true; });
  await page.screenshot({ path, fullPage: true, animations: 'disabled' });
}

async function playRound(page, score = '3:0') {
  const selects = page.locator('#tab-turnier select[data-result]');
  const count = await selects.count();
  for (let index = 0; index < count; index++) {
    await selects.nth(index).selectOption(score);
  }
  const close = page.locator('#btnCloseRound');
  await expect(close).toBeEnabled();
  await close.click();
}

async function finishTournament(page) {
  for (let round = 0; round < 50; round++) {
    if (await page.locator('#tab-turnier .winner-banner').count()) return;
    await playRound(page);
  }
  throw new Error('Das Turnier wurde nach 50 Runden nicht beendet.');
}

async function captureFinalTable(page, testInfo, name) {
  await page.locator('button[data-tab="tabelle"]').click();
  await expect(page.locator('#tab-tabelle')).toBeVisible();
  const rows = page.locator('#tab-tabelle tbody tr');
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(0);
  await capture(page, testInfo, name);
}

for (const format of formats) {
  test(format.label + ': vollständiger UI-Ablauf mit Screenshots', async ({ page }, testInfo) => {
    await startTournament(page, format);
    await capture(page, testInfo, format.id + '-start');

    if (format.mode === 'ladder') {
      await page.locator('#ladderWinner').selectOption({ index: 1 });
      await page.locator('#ladderLoser').selectOption({ index: 0 });
      await page.locator('#btnRecordLadder').click();
      await expect(page.locator('#tab-turnier tbody tr').first()).toContainText('Ben');
    } else {
      await finishTournament(page);
      await expect(page.locator('#tab-turnier .winner-banner')).toBeVisible();
    }

    await captureFinalTable(page, testInfo, format.id + '-final');
  });
}

test('Doppel-K.o.: Finale und Reset-Match', async ({ page }, testInfo) => {
  const format = formats.find((entry) => entry.id === 'doubleElimination');
  await startTournament(page, { ...format, players: 'Anna\nBen' });

  await playRound(page, '3:0');
  await expect(page.locator('#tab-turnier .round-title')).toContainText('Finale');

  await playRound(page, '0:3');
  await expect(page.locator('#tab-turnier .round-title')).toContainText('Reset-Match');
  await capture(page, testInfo, 'doubleElimination-reset');

  await playRound(page, '3:0');
  await expect(page.locator('#tab-turnier .winner-banner')).toBeVisible();
  await captureFinalTable(page, testInfo, 'doubleElimination-reset-final');
});
