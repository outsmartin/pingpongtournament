(function (global) {
  'use strict';

  const decodeQr = global.jsQR || (typeof module !== 'undefined' && module.exports ? require('../vendor/jsqr/jsQR.js') : null);

  function errorMessage(error) {
    const name = error && error.name ? error.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return 'Kamera-Zugriff wurde verweigert. Bitte erlaube den Kamera-Zugriff in den Browser-Einstellungen.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'Es wurde keine Kamera gefunden. Du kannst stattdessen den Textcode verwenden.';
    }
    if (name === 'OverconstrainedError') {
      return 'Die verfügbare Kamera erfüllt die Anforderungen nicht. Bitte versuche es mit dem Textcode.';
    }
    if (!global.navigator || !global.navigator.mediaDevices) {
      return 'Die Kamera ist nur über HTTPS oder localhost verfügbar. Du kannst stattdessen den Textcode verwenden.';
    }
    return 'Die Kamera konnte nicht gestartet werden. Bitte versuche es erneut oder verwende den Textcode.';
  }

  function createScanner(options) {
    options = options || {};
    const video = options.video;
    const canvas = options.canvas;
    const onCode = typeof options.onCode === 'function' ? options.onCode : () => {};
    const onError = typeof options.onError === 'function' ? options.onError : () => {};
    const onStatus = typeof options.onStatus === 'function' ? options.onStatus : () => {};
    let stream = null;
    let timer = null;
    let running = false;
    let lastScan = 0;

    function stop() {
      running = false;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (stream) {
        for (const track of stream.getTracks()) track.stop();
        stream = null;
      }
      if (video) video.srcObject = null;
    }

    function fail(error) {
      stop();
      onError(errorMessage(error));
    }

    async function cameraStream() {
      const constraints = {
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      };
      try {
        return await global.navigator.mediaDevices.getUserMedia(constraints);
      } catch (error) {
        if (error && error.name === 'OverconstrainedError') {
          return global.navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        }
        throw error;
      }
    }

    function schedule() {
      if (!running) return;
      timer = setTimeout(scan, 120);
    }

    function scan() {
      timer = null;
      if (!running) return;
      try {
        const now = Date.now();
        if (now - lastScan >= 120 && video.readyState >= 2 && video.videoWidth > 0) {
          lastScan = now;
          const scale = Math.min(1, 640 / video.videoWidth);
          const width = Math.max(1, Math.round(video.videoWidth * scale));
          const height = Math.max(1, Math.round(video.videoHeight * scale));
          if (canvas.width !== width) canvas.width = width;
          if (canvas.height !== height) canvas.height = height;
          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (!context) throw new Error('Canvas ist nicht verfügbar.');
          context.drawImage(video, 0, 0, width, height);
          const image = context.getImageData(0, 0, width, height);
          if (typeof decodeQr !== 'function') throw new Error('QR-Decoder ist nicht verfügbar.');
          const result = decodeQr(image.data, width, height, { inversionAttempts: 'dontInvert' });
          if (result && result.data) {
            const code = result.data;
            stop();
            onCode(code);
            return;
          }
        }
      } catch (error) {
        fail(error);
        return;
      }
      schedule();
    }

    async function start() {
      if (running) return;
      if (!video || !canvas) {
        onError('Kamera-Vorschau ist nicht verfügbar.');
        return;
      }
      if (!global.navigator || !global.navigator.mediaDevices || typeof global.navigator.mediaDevices.getUserMedia !== 'function') {
        onError(errorMessage(new Error('mediaDevices fehlt')));
        return;
      }
      running = true;
      onStatus('Kamera wird gestartet …');
      try {
        const nextStream = await cameraStream();
        if (!running) {
          for (const track of nextStream.getTracks()) track.stop();
          return;
        }
        stream = nextStream;
        video.srcObject = stream;
        await video.play();
        if (!running) return;
        onStatus('Kamera aktiv — QR-Code in den Rahmen halten.');
        scan();
      } catch (error) {
        fail(error);
      }
    }

    return { start, stop, isRunning: () => running };
  }

  const api = { createScanner, errorMessage };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.QrScanner = api;
})(typeof window !== 'undefined' ? window : globalThis);
