/* Phone-to-phone connections over WebRTC, using PeerJS. The free PeerJS broker only introduces
 * the phones to each other; the match itself then runs directly between them.
 * To use your own broker, set window.PETRI_BROKER = {host, port, path, secure} before this file loads. */
(function (root) {
  'use strict';
  const PREFIX = 'petri-dish-v2-', LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
  const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  const available = () => !root.PETRI_SOLO && !!root.Peer && !!root.RTCPeerConnection;
  const options = () => Object.assign({ debug: 0 }, root.PETRI_BROKER || {});

  function wire(conn, on) {
    conn.on('data', m => {
      if (typeof m === 'string') {
        let o;
        try { o = JSON.parse(m); } catch (e) { return; }
        if (o && typeof o === 'object') on.message(o);
      } else if (m instanceof ArrayBuffer) on.binary && on.binary(m);
      else if (ArrayBuffer.isView(m)) on.binary && on.binary(m.buffer.slice(m.byteOffset, m.byteOffset + m.byteLength));
    });
  }
  const link = conn => ({
    send(o) { if (conn.open) conn.send(JSON.stringify(o)); },
    // Skips a frame instead of queueing it when the receiving phone is behind.
    sendBinary(b) { if (conn.open && (!conn.dataChannel || conn.dataChannel.bufferedAmount < 48000)) conn.send(b); },
    close() { conn.close(); },
  });
  /* Phones drop the broker socket while the browser is in the background, e.g. while texting an invitation. */
  function keepAlive(peer) {
    const wake = () => { if (!document.hidden && peer.disconnected && !peer.destroyed) peer.reconnect(); };
    document.addEventListener('visibilitychange', wake);
    const timer = setInterval(wake, 4000);
    return () => { document.removeEventListener('visibilitychange', wake); clearInterval(timer); };
  }

  /* on: open(code), join(link) -> {message, close}, error(text) */
  function host(on) {
    let peer, stop = () => {}, tries = 0, closed = false;
    (function start() {
      const code = newCode();
      peer = new root.Peer(PREFIX + code, options());
      stop = keepAlive(peer);
      let opened = false;
      peer.on('open', () => { if (!opened) { opened = true; on.open(code); } });
      peer.on('connection', conn => {
        conn.on('open', () => {
          const h = on.join(link(conn));
          wire(conn, { message: h.message });
          conn.on('close', h.close);
          conn.on('error', h.close);
        });
      });
      peer.on('error', e => {
        if (closed) return;
        if (e.type === 'unavailable-id' && !opened && tries++ < 5) { stop(); peer.destroy(); start(); return; }
        if (!opened) on.error('Could not reach the matchmaking service. Check your connection and try again.');
      });
    })();
    return { close() { closed = true; stop(); peer.destroy(); } };
  }

  /* on: open(link), message(o), binary(buf), close(), error(text) */
  function join(code, on) {
    let peer = new root.Peer(options()), opened = false, closed = false, tries = 0;
    const stop = keepAlive(peer);
    const fail = text => { if (!closed && !opened) { end(); on.error(text); } };
    const timer = setTimeout(() => fail('Could not connect to match ' + code + '. If one of you is on a work or school network, try mobile data.'), 25000);
    function end() { closed = true; clearTimeout(timer); stop(); peer.destroy(); }
    function connect() {
      if (closed) return;
      const conn = peer.connect(PREFIX + code, { reliable: false, serialization: 'raw' });
      conn.on('open', () => { opened = true; clearTimeout(timer); on.open(link(conn)); });
      conn.on('close', () => { if (!closed && opened) { end(); on.close(); } });
      wire(conn, on);
    }
    peer.once('open', connect);
    peer.on('error', e => {
      if (opened || closed) return;
      if (e.type === 'peer-unavailable') {
        if (tries++ < 4) setTimeout(connect, 2000);
        else fail('No match found with code ' + code + '. Check the letters, and ask the host to keep the game open.');
      } else if (e.type !== 'webrtc') fail('Could not reach the matchmaking service. Check your connection and try again.');
    });
    return { close: end };
  }
  root.PetriNet = { host, join, available, cleanCode };
})(self);
