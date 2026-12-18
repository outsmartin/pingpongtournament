'use strict';

const assert = require('assert');
const Multiuser = require('../js/multiuser.js');

class FakeChannel {
  constructor() {
    this.readyState = 'connecting';
    this.other = null;
    this.onopen = null;
    this.onclose = null;
    this.onerror = null;
    this.onmessage = null;
  }

  send(data) {
    if (this.readyState !== 'open') throw new Error('channel is not open');
    const other = this.other;
    queueMicrotask(() => other.receive(data));
  }

  receive(data) {
    if (this.onmessage) this.onmessage({ data });
  }

  open() {
    if (this.readyState === 'open') return;
    this.readyState = 'open';
    if (this.onopen) this.onopen();
  }

  close() {
    if (this.readyState === 'closed') return;
    this.readyState = 'closed';
    if (this.onclose) this.onclose();
    if (this.other && this.other.readyState !== 'closed') this.other.close();
  }
}

class FakePeerConnection {
  constructor(config) {
    this.id = String(FakePeerConnection.instances.length + 1);
    this.config = config;
    this.localDescription = null;
    this.remoteDescription = null;
    this.iceGatheringState = 'new';
    this.listeners = {};
    this.channel = null;
    this.receivedChannel = null;
    this.ondatachannel = null;
    this.paired = false;
    FakePeerConnection.instances.push(this);
  }

  addEventListener(type, listener) {
    (this.listeners[type] = this.listeners[type] || []).push(listener);
  }

  removeEventListener(type, listener) {
    this.listeners[type] = (this.listeners[type] || []).filter((candidate) => candidate !== listener);
  }

  emit(type) {
    for (const listener of this.listeners[type] || []) listener();
  }

  createDataChannel() {
    this.channel = new FakeChannel();
    return this.channel;
  }

  async createOffer() {
    return { type: 'offer', sdp: 'offer-' + this.id };
  }

  async createAnswer() {
    return { type: 'answer', sdp: 'answer-' + this.id };
  }

  async setLocalDescription(description) {
    this.localDescription = description;
    this.iceGatheringState = 'complete';
    this.emit('icegatheringstatechange');
  }

  async setRemoteDescription(description) {
    this.remoteDescription = description;
    if (description.type === 'answer') this.pairWithGuest();
  }

  pairWithGuest() {
    const guest = FakePeerConnection.instances.find((candidate) => {
      return candidate !== this &&
        !candidate.paired &&
        candidate.localDescription &&
        candidate.localDescription.type === 'answer' &&
        candidate.localDescription.sdp === this.remoteDescription.sdp &&
        candidate.remoteDescription &&
        candidate.remoteDescription.sdp === this.localDescription.sdp;
    });
    if (!guest) return;
    this.paired = true;
    guest.paired = true;
    const hostChannel = this.channel;
    const guestChannel = new FakeChannel();
    hostChannel.other = guestChannel;
    guestChannel.other = hostChannel;
    guest.receivedChannel = guestChannel;
    guest.ondatachannel({ channel: guestChannel });
    queueMicrotask(() => {
      guestChannel.open();
      hostChannel.open();
    });
  }

  close() {
    if (this.channel) this.channel.close();
    if (this.receivedChannel) this.receivedChannel.close();
  }
}
FakePeerConnection.instances = [];

function makeState(name) {
  return {
    version: 1,
    name,
    roundsTotal: 3,
    started: true,
    finished: false,
    players: [{ id: 'p1', name: 'Anna', seed: 1 }, { id: 'p2', name: 'Ben', seed: 2 }, { id: 'p3', name: 'Clara', seed: 3 }],
    matches: [{ round: 1, p1: 'p1', p2: 'p2', winner: null, sets: null }],
    currentRound: 1,
  };
}

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function testSignalCodes() {
  const payload = { version: 1, kind: 'offer', session: 'session-1', sdp: 'v=0\r\na=test:ä' };
  const code = Multiuser.encodeSignal(payload);
  assert.strictEqual(code.includes('='), false);
  assert.deepStrictEqual(Multiuser.decodeSignal(code, 'offer'), payload);
  assert.throws(() => Multiuser.decodeSignal(code, 'answer'), /Antwortcode erwartet/);
  assert.throws(() => Multiuser.decodeSignal('kein-gueltiger-code'), /Ungültiger Verbindungscode/);
  const state = makeState('Code-Test');
  const raw = JSON.stringify({ type: 'state', version: 1, state });
  assert.deepStrictEqual(Multiuser.stateFromMessage(raw), state);
  assert.strictEqual(Multiuser.stateFromMessage(JSON.stringify({ type: 'state', version: 1, state: {} })), null);
  console.log('OK  Verbindungscodes und Zustandsnachrichten');
}

async function testDirectSync() {
  FakePeerConnection.instances = [];
  let current = makeState('Direkt');
  let peerCounts = { connected: 0, pending: 0 };
  const host = Multiuser.createHost({
    RTCPeerConnection: FakePeerConnection,
    getState: () => current,
    onPeers: (connected, pending) => { peerCounts = { connected, pending }; },
  });
  const invite = await host.createInvite();
  assert.ok(invite.qrCode.startsWith(Multiuser.QR_PREFIX));
  const received = [];
  let guestStatus = null;
  const guest = Multiuser.createGuest({
    RTCPeerConnection: FakePeerConnection,
    onState: (state) => received.push(state),
    onStatus: (status) => { guestStatus = status; },
  });
  const answer = await guest.joinWithQr(invite.qrCode);
  assert.ok(answer.qrCode.startsWith(Multiuser.QR_PREFIX));
  await host.acceptAnswer(invite.id, answer.qrCode);
  await settle();
  assert.strictEqual(guestStatus.connected, true);
  assert.strictEqual(peerCounts.connected, 1);
  assert.ok(received.length >= 1, 'Host sendet den Anfangszustand');
  assert.strictEqual(received[0].name, 'Direkt');
  current = makeState('Aktualisiert');
  host.broadcast(current);
  await settle();
  assert.strictEqual(received[received.length - 1].name, 'Aktualisiert');
  assert.throws(() => Multiuser.decodeSignal(answer.qrCode, 'offer'), /Offer-Code erwartet/);
  const guestPc = FakePeerConnection.instances.find((candidate) => candidate.receivedChannel);
  guestPc.receivedChannel.close();
  await settle();
  assert.strictEqual(guestStatus.connected, false);
  assert.deepStrictEqual(peerCounts, { connected: 0, pending: 0 });
  host.close();
  guest.close();
  console.log('OK  QR-Signaling und direkte Host-/Zuschauer-Synchronisation');
}

async function testMultipleGuests() {
  FakePeerConnection.instances = [];
  const current = makeState('Mehrere Handys');
  const host = Multiuser.createHost({
    RTCPeerConnection: FakePeerConnection,
    getState: () => current,
  });
  const guests = [];
  const received = [[], []];
  for (let i = 0; i < 2; i++) {
    const invite = await host.createInvite();
    const guest = Multiuser.createGuest({
      RTCPeerConnection: FakePeerConnection,
      onState: (state) => received[i].push(state),
    });
    guests.push(guest);
    const answer = await guest.join(invite.code);
    await host.acceptAnswer(invite.id, answer);
  }
  await settle();
  assert.strictEqual(host.counts().connected, 2);
  assert.strictEqual(received[0][0].name, 'Mehrere Handys');
  assert.strictEqual(received[1][0].name, 'Mehrere Handys');
  host.broadcast(makeState('Neuer Stand'));
  await settle();
  assert.strictEqual(received[0][received[0].length - 1].name, 'Neuer Stand');
  assert.strictEqual(received[1][received[1].length - 1].name, 'Neuer Stand');
  host.close();
  for (const guest of guests) guest.close();
  console.log('OK  mehrere Zuschauer erhalten denselben Live-Stand');
}

(async () => {
  await testSignalCodes();
  await testDirectSync();
  await testMultipleGuests();
  console.log('Alle Multiuser-Tests bestanden.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
