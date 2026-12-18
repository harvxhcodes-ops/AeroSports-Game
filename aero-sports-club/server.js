// Aero Sports Club - room/relay server
// Serves the client from ./public and relays low-latency game traffic over WebSockets.
// Usage: npm install && npm start   (PORT env var optional, default 8080)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 8080;
const PUB = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };
const SPORTS = ['bowling', 'golf', 'pingpong', 'pool', 'soccer'];
const VOTE_MS = 15000;

const server = http.createServer((req, res) => {
  if (req.url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  let url; try { url = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  if (url === '/') url = '/index.html';
  const file = path.normalize(path.join(PUB, url));
  if (!file.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, perMessageDeflate: false });
const rooms = new Map(); // code -> room
let nextId = 1;

function code() {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s; do { s = Array.from({ length: 4 }, () => c[Math.floor(Math.random() * c.length)]).join(''); } while (rooms.has(s));
  return s;
}
function send(ws, msg) { if (ws.readyState === 1) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); }
function bcast(room, msg, except) { const s = JSON.stringify(msg); for (const c of room.clients.values()) if (c !== except) send(c.ws, s); }
function roomInfo(room) {
  return {
    t: 'room', code: room.code, host: room.host,
    players: [...room.clients.values()].map(c => ({ id: c.id, name: c.name, look: c.look })),
    mode: room.mode, sport: room.sport, botCount: room.botCount, botDiff: room.botDiff,
    vote: room.vote ? { endsAt: room.vote.endsAt, votes: room.vote.votes } : null
  };
}
function syncRoom(room) { bcast(room, roomInfo(room)); }

function startVote(room) {
  if (room.vote || room.mode !== 'hub') return;
  room.vote = { endsAt: Date.now() + VOTE_MS, votes: {} };
  room.vote.timer = setTimeout(() => endVote(room), VOTE_MS);
  syncRoom(room);
}
function endVote(room) {
  if (!room.vote) return;
  clearTimeout(room.vote.timer);
  const tally = {};
  Object.values(room.vote.votes).forEach(s => tally[s] = (tally[s] || 0) + 1);
  let best = [], max = 0;
  for (const s of SPORTS) { const n = tally[s] || 0; if (n > max) { max = n; best = [s]; } else if (n === max && n > 0) best.push(s); }
  if (!best.length) best = SPORTS.slice();
  const sport = best[Math.floor(Math.random() * best.length)];
  room.vote = null;
  launch(room, sport, tally);
}
function launch(room, sport, tally) {
  room.mode = 'game'; room.sport = sport;
  const roster = [...room.clients.values()].map(c => ({ id: c.id, name: c.name, look: c.look }));
  const minPlayers = sport === 'pingpong' ? 2 : 4;
  const target = Math.max(minPlayers, roster.length + room.botCount);
  const cap = sport === 'pingpong' ? 4 : 8;
  for (let i = 0; roster.length < Math.min(target, cap); i++) roster.push({ id: 'bot' + i, name: BOT_NAMES[i % BOT_NAMES.length], bot: room.botDiff, look: null });
  bcast(room, { t: 'start', sport, seed: Math.floor(Math.random() * 1e9), roster, host: room.host, tally: tally || {} });
  syncRoom(room);
}
const BOT_NAMES = ['Bubbles', 'Neon', 'Coral', 'Skye', 'Pebble', 'Mango', 'Zephyr', 'Kiwi'];

wss.on('connection', (ws, req) => {
  ws._socket && ws._socket.setNoDelay(true);
  const client = { id: 'p' + (nextId++), ws, name: 'Player', look: null, room: null };
  send(ws, { t: 'welcome', id: client.id });

  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    const room = client.room;
    switch (m.t) {
      case 'ping': send(ws, { t: 'pong', c: m.c, s: Date.now() }); break;
      case 'hello': client.name = String(m.name || 'Player').slice(0, 16); client.look = m.look || null; break;
      case 'create': case 'join': {
        if (client.room) leave(client);
        let r;
        if (m.t === 'create') { r = { code: code(), clients: new Map(), host: client.id, mode: 'hub', sport: null, vote: null, botCount: 0, botDiff: 0.5 }; rooms.set(r.code, r); }
        else { r = rooms.get(String(m.code || '').toUpperCase()); if (!r) return send(ws, { t: 'error', msg: 'Room not found' }); if (r.clients.size >= 8) return send(ws, { t: 'error', msg: 'Room is full' }); }
        r.clients.set(client.id, client); client.room = r;
        syncRoom(r);
        break;
      }
      case 'look': client.look = m.look; if (room) bcast(room, { t: 'look', id: client.id, look: m.look, name: client.name }); break;
      case 'pos': if (room) { m.id = client.id; bcast(room, m, client); } break; // hub movement relay
      case 'chat': if (room) bcast(room, { t: 'chat', from: client.name, text: String(m.text || '').slice(0, 200) }); break;
      case 'startVote': if (room) startVote(room); break;
      case 'vote': if (room && room.vote && SPORTS.includes(m.sport)) {
        room.vote.votes[client.id] = m.sport; syncRoom(room);
        if (Object.keys(room.vote.votes).length >= room.clients.size) endVote(room);
      } break;
      case 'bots': if (room && room.host === client.id) { room.botCount = Math.max(0, Math.min(7, m.n | 0)); room.botDiff = Math.max(0, Math.min(1, +m.diff || 0.5)); syncRoom(room); } break;
      case 'g': // game relay (lowest latency path, no server processing)
        if (room) { const out = JSON.stringify({ t: 'g', f: client.id, d: m.d }); for (const c of room.clients.values()) if (c !== client && (!m.to || m.to === c.id)) send(c.ws, out); }
        break;
      case 'devLaunch': if (room && room.host === client.id && room.mode === 'hub' && SPORTS.includes(m.sport)) { if (room.vote) { clearTimeout(room.vote.timer); room.vote = null; } launch(room, m.sport, {}); } break;
      case 'gameOver': if (room && room.host === client.id && room.mode === 'game') {
        room.mode = 'hub'; room.sport = null;
        bcast(room, { t: 'end', results: m.results }); syncRoom(room);
      } break;
      case 'quitGame': if (room && room.host === client.id && room.mode === 'game') { room.mode = 'hub'; room.sport = null; bcast(room, { t: 'end', results: null }); syncRoom(room); } break;
      case 'leave': leave(client); break;
    }
  });
  ws.on('close', () => leave(client));
});

function leave(client) {
  const room = client.room; if (!room) return;
  room.clients.delete(client.id); client.room = null;
  if (!room.clients.size) { if (room.vote) clearTimeout(room.vote.timer); rooms.delete(room.code); return; }
  bcast(room, { t: 'left', id: client.id });
  if (room.host === client.id) {
    room.host = room.clients.keys().next().value; // host migration
    if (room.mode === 'game') { room.mode = 'hub'; room.sport = null; bcast(room, { t: 'end', results: null, reason: 'Host left the match' }); }
  }
  if (room.vote) { delete room.vote.votes[client.id]; }
  syncRoom(room);
}

// Hosting platforms (Render, Railway, Fly) proxy to the container, so listen on all interfaces.
// Keep-alive must outlast the proxy's idle timeout, or the proxy can hit a closed socket (intermittent 502s).
server.keepAliveTimeout = 120000; server.headersTimeout = 121000;
// Ping WebSockets every 25 s so idle connections aren't dropped by the proxy.
setInterval(() => wss.clients.forEach(ws => { try { ws.ping(); } catch { } }), 25000);
server.on('error', e => { console.error('Server error:', e.message); process.exit(1); });
server.listen(PORT, '0.0.0.0', () => console.log(`Aero Sports Club listening on 0.0.0.0:${PORT}`));
