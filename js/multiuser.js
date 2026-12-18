(function (global) {
  'use strict';

  const VERSION = 1;
  const CHANNEL_NAME = 'tt-berliner-turnier';
  const MAX_MESSAGE_LENGTH = 2000000;
  const ICE_TIMEOUT = 12000;
  const QR_PREFIX = 'Q1.';
  const compression = global.fflate || (typeof module !== 'undefined' && module.exports ? require('../vendor/fflate/fflate.js') : null);

  function makeId() {
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      const values = new Uint32Array(4);
      global.crypto.getRandomValues(values);
      return Array.from(values, (value) => value.toString(36)).join('');
    }
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function bytesToBase64Url(bytes) {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return global.btoa(binary)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }

  function base64UrlToBytes(code) {
    const base64 = code.replace(/-/g, '+').replace(/_/g, '/');
    if (base64.length % 4 === 1) throw new Error('invalid');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = global.atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }

  function encodeSignal(payload) {
    return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  }

  function compactSignal(payload) {
    return {
      v: payload.version,
      k: payload.kind === 'offer' ? 0 : 1,
      s: payload.session,
      d: payload.sdp,
    };
  }

  function expandSignal(payload) {
    return {
      version: payload.v,
      kind: payload.k === 0 ? 'offer' : payload.k === 1 ? 'answer' : '',
      session: payload.s,
      sdp: payload.d,
    };
  }

  function encodeQrSignal(payload) {
    validateSignal(payload);
    if (!compression || typeof compression.deflateSync !== 'function') return encodeSignal(payload);
    try {
      const bytes = new TextEncoder().encode(JSON.stringify(compactSignal(payload)));
      return QR_PREFIX + bytesToBase64Url(compression.deflateSync(bytes, { level: 9 }));
    } catch (error) {
      return encodeSignal(payload);
    }
  }

  function validateSignal(payload, expectedKind) {
    if (
      !payload ||
      payload.version !== VERSION ||
      (payload.kind !== 'offer' && payload.kind !== 'answer') ||
      typeof payload.session !== 'string' ||
      !payload.session ||
      typeof payload.sdp !== 'string' ||
      !payload.sdp
    ) {
      throw new Error('invalid');
    }
    if (expectedKind && payload.kind !== expectedKind) {
      throw new Error(expectedKind === 'offer' ? 'Offer-Code erwartet.' : 'Antwortcode erwartet.');
    }
    return payload;
  }

  function decodeSignal(code, expectedKind) {
    try {
      const compact = String(code || '').trim().replace(/\s+/g, '');
      if (!compact) throw new Error('empty');
      let payload;
      if (compact.startsWith(QR_PREFIX)) {
        if (!compression || typeof compression.inflateSync !== 'function') throw new Error('invalid');
        const compressed = base64UrlToBytes(compact.slice(QR_PREFIX.length));
        const json = new TextDecoder().decode(compression.inflateSync(compressed));
        payload = expandSignal(JSON.parse(json));
      } else {
        payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(compact)));
      }
      return validateSignal(payload, expectedKind);
    } catch (error) {
      if (error && error.message === 'Offer-Code erwartet.') throw error;
      if (error && error.message === 'Antwortcode erwartet.') throw error;
      throw new Error('Ungültiger Verbindungscode. Bitte den vollständigen Code einfügen.');
    }
  }

  function isValidState(state) {
    return !!state && state.version === 1 && Array.isArray(state.players) && Array.isArray(state.matches);
  }

  function parseMessage(raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_LENGTH) return null;
    try {
      const message = JSON.parse(raw);
      if (!message || message.version !== VERSION || typeof message.type !== 'string') return null;
      return message;
    } catch (error) {
      return null;
    }
  }

  function stateMessage(state) {
    return JSON.stringify({ type: 'state', version: VERSION, state });
  }

  function stateFromMessage(raw) {
    const message = parseMessage(raw);
    if (!message || message.type !== 'state' || !isValidState(message.state)) return null;
    return message.state;
  }

  function waitForIce(pc, timeoutMs) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve, reject) => {
      let timer = null;
      const cleanup = () => {
        if (timer !== null) clearTimeout(timer);
        if (typeof pc.removeEventListener === 'function') {
          pc.removeEventListener('icegatheringstatechange', onChange);
        } else {
          pc.onicegatheringstatechange = null;
        }
      };
      const onChange = () => {
        if (pc.iceGatheringState === 'complete') {
          cleanup();
          resolve();
        }
      };
      if (typeof pc.addEventListener === 'function') {
        pc.addEventListener('icegatheringstatechange', onChange);
      } else {
        pc.onicegatheringstatechange = onChange;
      }
      timer = setTimeout(() => {
        cleanup();
        reject(new Error('Die Netzwerkkandidaten konnten nicht gesammelt werden. Bitte erneut versuchen.'));
      }, timeoutMs || ICE_TIMEOUT);
      onChange();
    });
  }

  function createPeerConnection(options) {
    const Constructor = options.RTCPeerConnection || global.RTCPeerConnection;
    if (typeof Constructor !== 'function') {
      throw new Error('WebRTC wird von diesem Browser nicht unterstützt.');
    }
    return new Constructor({ iceServers: options.iceServers || [] });
  }

  function createHost(options) {
    options = options || {};
    const peers = new Map();
    const getState = typeof options.getState === 'function' ? options.getState : () => null;
    let closed = false;

    const reportError = (error) => {
      if (typeof options.onError === 'function') options.onError(error.message || String(error));
    };
    const counts = () => {
      let connected = 0;
      let pending = 0;
      for (const peer of peers.values()) {
        if (peer.connected) connected += 1;
        else pending += 1;
      }
      return { connected, pending };
    };
    const emitPeers = () => {
      if (typeof options.onPeers === 'function') {
        const current = counts();
        options.onPeers(current.connected, current.pending);
      }
    };
    const sendState = (peer) => {
      const current = getState();
      if (!current || !peer.channel || peer.channel.readyState !== 'open') return;
      try {
        peer.channel.send(stateMessage(current));
      } catch (error) {
        reportError(error);
      }
    };
    const setupChannel = (peer, channel) => {
      peer.channel = channel;
      channel.onopen = () => {
        if (closed || peer.closed) return;
        peer.connected = true;
        sendState(peer);
        emitPeers();
      };
      channel.onclose = () => {
        if (closed || peer.closed) return;
        peer.closed = true;
        peer.connected = false;
        peers.delete(peer.id);
        emitPeers();
      };
      channel.onerror = () => reportError(new Error('Bei einer Zuschauer-Verbindung ist ein Fehler aufgetreten.'));
      channel.onmessage = (event) => {
        const message = parseMessage(event.data);
        if (!message) return;
        if (message.type === 'hello' || message.type === 'request-state') sendState(peer);
      };
    };

    async function createInvite() {
      if (closed) throw new Error('Der Multiuser-Modus wurde beendet.');
      const id = makeId();
      const pc = createPeerConnection(options);
      const peer = { id, pc, channel: null, connected: false, closed: false };
      peers.set(id, peer);
      try {
        setupChannel(peer, pc.createDataChannel(CHANNEL_NAME));
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await waitForIce(pc, options.iceTimeout);
        if (!pc.localDescription || !pc.localDescription.sdp) {
          throw new Error('Der Verbindungscode konnte nicht erstellt werden.');
        }
        emitPeers();
        const signal = {
          version: VERSION,
          kind: 'offer',
          session: id,
          sdp: pc.localDescription.sdp,
        };
        return { id, code: encodeSignal(signal), qrCode: encodeQrSignal(signal) };
      } catch (error) {
        peer.closed = true;
        peers.delete(id);
        try { pc.close(); } catch (closeError) {}
        emitPeers();
        throw error;
      }
    }

    async function acceptAnswer(id, code) {
      const peer = peers.get(id);
      if (!peer) throw new Error('Diese Kopplung ist nicht mehr aktiv. Bitte einen neuen Code erstellen.');
      const signal = decodeSignal(code, 'answer');
      if (signal.session !== id) {
        throw new Error('Der Antwortcode gehört zu einer anderen Kopplung.');
      }
      await peer.pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
      emitPeers();
    }

    function cancelInvite(id) {
      const peer = peers.get(id);
      if (!peer) return;
      peer.closed = true;
      peers.delete(id);
      try { peer.pc.close(); } catch (error) {}
      emitPeers();
    }

    function broadcast(state) {
      if (closed || !isValidState(state)) return;
      const raw = stateMessage(state);
      for (const peer of peers.values()) {
        if (!peer.channel || peer.channel.readyState !== 'open') continue;
        try {
          peer.channel.send(raw);
        } catch (error) {
          reportError(error);
        }
      }
    }

    function close() {
      if (closed) return;
      closed = true;
      for (const peer of peers.values()) {
        try { peer.pc.close(); } catch (error) {}
      }
      peers.clear();
      emitPeers();
    }

    return { createInvite, acceptAnswer, cancelInvite, broadcast, close, counts };
  }

  function createGuest(options) {
    options = options || {};
    let pc = null;
    let channel = null;
    let closed = false;

    const reportError = (error) => {
      if (typeof options.onError === 'function') options.onError(error.message || String(error));
    };
    const setupChannel = (nextChannel) => {
      channel = nextChannel;
      channel.onopen = () => {
        if (closed) return;
        if (typeof options.onStatus === 'function') options.onStatus({ connected: true });
        channel.send(JSON.stringify({ type: 'hello', version: VERSION }));
      };
      channel.onmessage = (event) => {
        const state = stateFromMessage(event.data);
        if (state && typeof options.onState === 'function') options.onState(state);
      };
      channel.onclose = () => {
        if (!closed && typeof options.onStatus === 'function') options.onStatus({ connected: false });
      };
      channel.onerror = () => reportError(new Error('Bei der Zuschauer-Verbindung ist ein Fehler aufgetreten.'));
    };

    async function joinInternal(code) {
      if (closed) throw new Error('Der Multiuser-Modus wurde beendet.');
      if (pc) throw new Error('Es wird bereits eine Verbindung aufgebaut.');
      const signal = decodeSignal(code, 'offer');
      pc = createPeerConnection(options);
      try {
        pc.ondatachannel = (event) => setupChannel(event.channel);
        await pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await waitForIce(pc, options.iceTimeout);
        if (!pc.localDescription || !pc.localDescription.sdp) {
          throw new Error('Der Antwortcode konnte nicht erstellt werden.');
        }
        const answerSignal = {
          version: VERSION,
          kind: 'answer',
          session: signal.session,
          sdp: pc.localDescription.sdp,
        };
        return { code: encodeSignal(answerSignal), qrCode: encodeQrSignal(answerSignal) };
      } catch (error) {
        try { pc.close(); } catch (closeError) {}
        pc = null;
        throw error;
      }
    }

    async function join(code) {
      const result = await joinInternal(code);
      return result.code;
    }

    async function joinWithQr(code) {
      return joinInternal(code);
    }

    function close() {
      if (closed) return;
      closed = true;
      if (channel) {
        try { channel.close(); } catch (error) {}
      }
      if (pc) {
        try { pc.close(); } catch (error) {}
      }
      channel = null;
      pc = null;
    }

    return { join, joinWithQr, close };
  }

  const api = {
    VERSION,
    QR_PREFIX,
    encodeSignal,
    encodeQrSignal,
    decodeSignal,
    isValidState,
    parseMessage,
    stateFromMessage,
    createHost,
    createGuest,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Multiuser = api;
})(typeof window !== 'undefined' ? window : globalThis);
