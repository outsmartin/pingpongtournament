'use strict';

const assert = require('assert');
const Multiuser = require('../js/multiuser.js');
const QrView = require('../js/qr-view.js');
const QrScanner = require('../js/qr-scanner.js');
const jsQR = require('../vendor/jsqr/jsQR.js');

function makePayload() {
  const candidates = Array.from({ length: 8 }, (_, i) =>
    'a=candidate:' + i + ' 1 UDP 2130706431 192.168.1.' + (i + 2) + ' 5000' + i + ' typ host generation 0 ufrag abcd network-id ' + i
  );
  return {
    version: 1,
    kind: 'offer',
    session: 'abc123def456',
    sdp: [
      'v=0',
      'o=- 123456 2 IN IP4 127.0.0.1',
      's=-',
      't=0 0',
      'a=group:BUNDLE 0',
      'a=msid-semantic: WMS',
      'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
      'c=IN IP4 0.0.0.0',
      'a=ice-ufrag:abcd',
      'a=ice-pwd:abcdefghijklmnopqrstuvwxyz',
      'a=ice-options:trickle',
      'a=fingerprint:sha-256 11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00',
      'a=setup:actpass',
      'a=mid:0',
      'a=sctp-port:5000',
      'a=max-message-size:262144',
    ].concat(candidates).join('\r\n') + '\r\n',
  };
}

function makeImage(qr, scale, margin) {
  scale = scale || 3;
  margin = margin === undefined ? 4 : margin;
  const modules = qr.getModuleCount();
  const size = (modules + margin * 2) * scale;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = 255;
  }
  for (let y = 0; y < modules; y++) {
    for (let x = 0; x < modules; x++) {
      if (!qr.isDark(y, x)) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const px = (x + margin) * scale + dx;
          const py = (y + margin) * scale + dy;
          const index = (py * size + px) * 4;
          data[index] = 0;
          data[index + 1] = 0;
          data[index + 2] = 0;
          data[index + 3] = 255;
        }
      }
    }
  }
  return { data, size };
}

function testQrSignalRoundtrip() {
  const payload = makePayload();
  const plain = Multiuser.encodeSignal(payload);
  const code = Multiuser.encodeQrSignal(payload);
  assert.ok(code.startsWith(Multiuser.QR_PREFIX));
  assert.ok(code.length < plain.length, 'QR-Signal soll komprimiert kleiner sein');
  assert.deepStrictEqual(Multiuser.decodeSignal(code, 'offer'), payload);
  assert.throws(() => Multiuser.decodeSignal(code, 'answer'), /Antwortcode erwartet/);

  const qr = QrView.create(code);
  const image = makeImage(qr);
  const decoded = jsQR(image.data, image.size, image.size);
  assert.ok(decoded, 'QR-Matrix muss mit jsQR lesbar sein');
  assert.strictEqual(decoded.data, code);
  assert.deepStrictEqual(Multiuser.decodeSignal(decoded.data, 'offer'), payload);
  console.log('OK  komprimiertes Signal als QR-Code erzeugt und mit jsQR dekodiert (' + code.length + ' Zeichen)');
}

function testQrSvgRendering() {
  const element = {
    innerHTML: '',
    textContent: '',
    dataset: {},
    classList: { add() {}, remove() {} },
  };
  const result = QrView.render(element, 'Q1.svg-test');
  assert.strictEqual(result.ok, true);
  assert.ok(element.innerHTML.includes('<svg'));
  assert.ok(element.dataset.modules);
  console.log('OK  QR-Code wird als skalierbares SVG gerendert');
}

function testQrOverflowFallback() {
  const classes = new Set();
  const element = {
    innerHTML: '',
    textContent: '',
    dataset: {},
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
    },
  };
  const result = QrView.render(element, 'x'.repeat(10000));
  assert.strictEqual(result.ok, false);
  assert.ok(element.textContent.includes('Textcode'));
  assert.ok(classes.has('qr-error'));
  console.log('OK  zu große QR-Inhalte fallen auf den Textcode zurück');
}

async function testCameraScanner() {
  const code = Multiuser.encodeQrSignal(makePayload());
  const image = makeImage(QrView.create(code), 3, 4);
  const track = { stopped: false, stop() { this.stopped = true; } };
  const stream = { getTracks: () => [track] };
  const video = {
    readyState: 4,
    videoWidth: image.size,
    videoHeight: image.size,
    srcObject: null,
    async play() {},
  };
  const context = {
    drawImage() {},
    getImageData: () => ({ data: image.data }),
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
  };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { mediaDevices: { getUserMedia: async () => stream } },
  });
  let received = '';
  let error = '';
  try {
    const scanner = QrScanner.createScanner({
      video,
      canvas,
      onCode: (value) => { received = value; },
      onError: (message) => { error = message; },
    });
    await scanner.start();
    assert.strictEqual(error, '');
    assert.strictEqual(received, code);
    assert.strictEqual(track.stopped, true, 'Kamera wird nach dem Scan gestoppt');
    assert.strictEqual(scanner.isRunning(), false);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor);
    else delete globalThis.navigator;
  }
  assert.ok(QrScanner.errorMessage({ name: 'NotAllowedError' }).includes('verweigert'));
  console.log('OK  Kamera-Loop dekodiert QR und stoppt die Kamera nach dem Treffer');
}

(async () => {
  testQrSignalRoundtrip();
  testQrSvgRendering();
  testQrOverflowFallback();
  await testCameraScanner();
  console.log('Alle QR-Tests bestanden.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
