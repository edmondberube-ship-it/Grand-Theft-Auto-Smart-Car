// Rooms without any account. The players' browsers talk to each other directly (WebRTC); the free PeerJS service only introduces them.
// One player also holds the "door": an address made from the room code, where newcomers ask who is inside. If that player leaves, another takes over the door.
const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js', SUM = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const MAX = 7, ID = /^[\w-]{6,64}$/, wait = ms => new Promise(r => setTimeout(r, ms)), fail = code => Object.assign(new Error(code), { code });
let lib = null;
const load = () => lib ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = LIB; s.integrity = SUM; s.crossOrigin = 'anonymous'; s.onload = () => ok(window.Peer); s.onerror = () => { lib = null; s.remove(); no(fail('offline')); }; document.head.append(s); });

// A peer that is ready, or an error. A taken address gives the error type 'unavailable-id'
const open = (Peer, id) => new Promise((ok, no) => {
  const o = { debug: 0, ...window.__peer }, p = id ? new Peer(id, o) : new Peer(o), t = setTimeout(() => { p.destroy(); no(fail('offline')); }, 12000);
  p.once('open', () => { clearTimeout(t); p.on('disconnected', () => { if (!p.destroyed) setTimeout(() => { try { if (!p.destroyed && p.disconnected) p.reconnect(); } catch { /* it was closed meanwhile */ } }, 1500); }); ok(p); });
  p.once('error', e => { clearTimeout(t); p.destroy(); no(fail(e.type || 'offline')); });
});

export async function joinRoom(name) {
  const Peer = await load(), me = await open(Peer), DOOR = 'gta-smart-car-' + name, links = new Map(), asked = new Map(), trying = new Set(); let door = null, gone = false, fns = [], mine = null, sentAt = 0;
  me.on('error', () => { /* one player who can't be reached must not end the game */ });
  const tell = left => { const peers = [{ peer: me.id, sameTab: true, kind: 'viewer' }, ...[...links].filter(([, l]) => l.state).map(([peer, l]) => ({ peer, sameTab: false, kind: 'viewer', presence: l.state }))]; for (const f of fns) f({ peers, left }); };
  const cut = (id, c) => { const l = links.get(id); if (!l || c && l.c !== c) return; links.delete(id); try { l.c.close(); } catch { /* already closed */ } tell([{ peer: id }]); if (!door) setTimeout(hold, 500 + Math.random() * 3000); };
  function keep(c) { // a link that has opened
    if (gone || !ID.test(c.peer) || links.size >= MAX && !links.has(c.peer)) { c.close(); return; }
    const old = links.get(c.peer); if (old && old.c !== c) { if (me.id < c.peer === (c.fromMe === true)) { try { old.c.close(); } catch { /* already closed */ } } else { c.close(); return; } } // both called each other: both sides keep the same one
    links.set(c.peer, { c, state: old?.state ?? null, heard: Date.now() }); c.on('close', () => cut(c.peer, c)); c.on('error', () => cut(c.peer, c));
    c.on('data', d => { const l = links.get(c.peer); if (!l || l.c !== c || !d || typeof d !== 'object') return; l.heard = Date.now(); if (d.bye) cut(c.peer, c); else if (d.s && typeof d.s === 'object') { l.state = d.s; tell([]); } });
    if (mine) c.send({ s: mine });
  }
  const call = id => new Promise(ok => { // true once linked
    if (id === me.id || links.has(id)) { ok(true); return; } if (!ID.test(id) || trying.has(id)) { ok(false); return; } trying.add(id); const c = me.connect(id, { serialization: 'json', reliable: false }), end = v => { trying.delete(id); clearTimeout(t); ok(v); }, t = setTimeout(() => { if (!c.open) c.close(); end(links.has(id)); }, 13000);
    c.fromMe = true; c.on('open', () => { keep(c); end(links.has(id)); }); c.on('error', () => end(false));
  });
  me.on('connection', c => { if (c.label === 'x') return; c.fromMe = false; c.on('open', () => keep(c)); });

  // Take the door if nobody has it
  async function hold() {
    if (door || gone) return !!door; let d; try { d = await open(Peer, DOOR); } catch (e) { if (e.code === 'unavailable-id') return false; throw e; } if (gone || door) { d.destroy(); return !!door; } door = d; d.on('error', () => { /* a visitor who hung up */ });
    d.on('connection', c => c.on('open', () => { const now = Date.now(); for (const [id, t] of asked) if (now - t > 20000) asked.delete(id); const ids = [...new Set([me.id, ...links.keys(), ...asked.keys()])].filter(id => id !== c.metadata?.me); const full = links.size >= MAX; if (!full && ID.test(c.metadata?.me ?? '')) asked.set(c.metadata.me, now); c.send(full ? { full: true } : { ids }); setTimeout(() => c.close(), 2500); }));
    return true;
  }
  // Ask at the door who is inside. null: nobody answered
  const ask = () => new Promise((ok, no) => { const c = me.connect(DOOR, { serialization: 'json', reliable: true, metadata: { me: me.id } }), t = setTimeout(() => { c.close(); ok(null); }, 11000); c.on('data', d => { clearTimeout(t); setTimeout(() => c.close(), 200); if (d?.full) no(fail('full')); else ok(Array.isArray(d?.ids) ? d.ids.filter(i => typeof i === 'string' && ID.test(i)).slice(0, MAX + 1) : []); }); c.on('error', () => { clearTimeout(t); ok(null); }); });
  const missing = new Promise(ok => me.on('error', e => { if (e.type === 'peer-unavailable' && String(e.message).includes(DOOR)) ok(null); }));

  const stop = () => { if (gone) return; gone = true; clearInterval(beat); removeEventListener('pagehide', stop); for (const l of links.values()) try { l.c.send({ bye: 1 }); } catch { /* not open */ } const d = door; door = null; d?.destroy(); setTimeout(() => me.destroy(), 150); };
  const beat = setInterval(() => { const now = Date.now(); for (const [id, l] of links) if (now - l.heard > 75000) cut(id, l.c); else if (now - sentAt > 4000) try { l.c.send({ k: 1 }); } catch { /* not open */ } }, 5000); // a hidden tab stops the game, not the friendship
  addEventListener('pagehide', stop);
  try {
    for (let n = 0; ; n++) {
      if (await hold()) break; const ids = await Promise.race([ask(), missing.then(() => wait(1500)).then(() => null)]);
      if (ids) { const got = await Promise.all(ids.map(call)); if (ids.length && !got.some(Boolean)) throw fail('blocked'); break; }
      if (n >= 2) throw fail('blocked'); await wait(1500);
    }
  } catch (e) { stop(); throw e; }
  return {
    onPeers(f) { fns.push(f); queueMicrotask(() => tell([])); return () => { fns = fns.filter(x => x !== f); }; },
    async presence(s) { mine = s; sentAt = Date.now(); for (const l of links.values()) if (l.c.open && (l.c.dataChannel?.bufferedAmount ?? 0) < 60000) try { l.c.send({ s }); } catch { /* it is closing */ } },
    leave: stop,
  };
}
