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

const resources = Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g), (match) => match[1]);
for (const resource of resources) {
  if (resource.startsWith('#')) continue;
  assert.ok(!/^(?:https?:)?\/\//.test(resource), 'Externe Ressource: ' + resource);
  assert.ok(fs.existsSync(path.join(root, resource)), 'Fehlende lokale Ressource: ' + resource);
}

assert.match(css, /@media \(max-width: 767\.98px\)/);
assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
assert.match(css, /@media print/);

console.log('OK  Datenschutz-Hinweise, lokale Ressourcen und responsive Gestaltung');
