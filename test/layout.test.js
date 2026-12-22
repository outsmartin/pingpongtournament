'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/styles.css'), 'utf8');

assert.match(html, /<html lang="de"/);
assert.match(html, /id="datenschutz"/);
assert.match(html, /Dein Turnier\. Deine Daten\./);
assert.match(html, /Kein Tracking/);
assert.match(html, /kein Server für deine Turnierdaten/);
assert.match(html, /localStorage/);
assert.match(html, /WebRTC/);
assert.match(html, /Kamera/);
assert.match(html, /id="impressum"/);
assert.match(html, /<h2 id="imprintTitle">Impressum<\/h2>/);
assert.match(html, /<strong>Betreiber:<\/strong> Martin Schneider/);
assert.match(html, /<a href="mailto:Ping@outsmartin\.de">Ping@outsmartin\.de<\/a>/);
assert.strictEqual(Array.from(html.matchAll(/data-tab="/g)).length, 3);
assert.match(html, /data-bs-target="#multiuserModal"/);
assert.match(html, /id="multiuserModal"/);
assert.match(html, /class="legal-footer no-print"/);
assert.doesNotMatch(html, /hero-score|privacy-card|tab-index|headerActions/);

const resources = Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g), (match) => match[1]);
for (const resource of resources) {
  if (resource.startsWith('#') || resource.startsWith('mailto:')) continue;
  assert.ok(!/^(?:https?:)?\/\//.test(resource), 'Externe Ressource: ' + resource);
  assert.ok(fs.existsSync(path.join(root, resource)), 'Fehlende lokale Ressource: ' + resource);
}

assert.match(css, /@media \(max-width: 767\.98px\)/);
assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
assert.match(css, /@media print/);

console.log('OK  Datenschutz, Impressum, lokale Ressourcen und responsive Gestaltung');
