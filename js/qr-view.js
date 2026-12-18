(function (global) {
  'use strict';

  const factory = global.qrcode || (typeof module !== 'undefined' && module.exports ? require('../vendor/qrcode-generator/qrcode.js') : null);

  function create(text) {
    if (typeof factory !== 'function') throw new Error('QR-Generator ist nicht verfügbar.');
    if (typeof text !== 'string' || !text) throw new Error('QR-Inhalt fehlt.');
    let lastError = null;
    for (const level of ['M', 'L']) {
      try {
        const qr = factory(0, level);
        qr.addData(text);
        qr.make();
        return qr;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }

  function render(element, text) {
    if (!element) return { ok: false, error: new Error('QR-Ziel fehlt.') };
    try {
      const qr = create(text);
      element.innerHTML = qr.createSvgTag(4, 4, 'QR-Code', 'Verbindungscode');
      if (element.dataset) element.dataset.modules = String(qr.getModuleCount());
      if (element.classList) element.classList.remove('qr-error');
      return { ok: true, modules: qr.getModuleCount() };
    } catch (error) {
      element.innerHTML = '';
      element.textContent = 'QR-Code konnte nicht erstellt werden. Bitte den Textcode verwenden.';
      if (element.classList) element.classList.add('qr-error');
      return { ok: false, error };
    }
  }

  const api = { create, render };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.QrView = api;
})(typeof window !== 'undefined' ? window : globalThis);
