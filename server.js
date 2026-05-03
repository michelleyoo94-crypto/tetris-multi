const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');

const server = http.createServer((req, res) => {
  let filePath = path.join(__dirname, 'public', req.url === '/' ? 'index.html' : req.url);
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
    res.writeHead(200, { 'Content-Type': types[path.extname(filePath)] || 'text/plain' });
    res.end(data);
  });
});

const wss = new WebSocket.Server({ server });
const waiting = [];
const rooms = new Map();

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  if (waiting.length > 0) {
    const opponent = waiting.shift();
    const roomId = Date.now().toString();
    ws.roomId = roomId;
    ws.playerIndex = 1;
    opponent.roomId = roomId;
    opponent.playerIndex = 0;
    rooms.set(roomId, [opponent, ws]);
    opponent.send(JSON.stringify({ type: 'start', playerIndex: 0 }));
    ws.send(JSON.stringify({ type: 'start', playerIndex: 1 }));
  } else {
    waiting.push(ws);
    ws.send(JSON.stringify({ type: 'waiting' }));
  }

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data);
      const room = rooms.get(ws.roomId);
      if (!room) return;
      const opp = room.find(p => p !== ws);
      if (!opp || opp.readyState !== WebSocket.OPEN) return;

      if (msg.type === 'board') {
        opp.send(JSON.stringify({ type: 'opp_board', board: msg.board, piece: msg.piece }));
      } else if (msg.type === 'garbage') {
        opp.send(JSON.stringify({ type: 'garbage', lines: msg.lines }));
      } else if (msg.type === 'gameover') {
        opp.send(JSON.stringify({ type: 'win' }));
      } else if (msg.type === 'rematch_req') {
        opp.send(JSON.stringify({ type: 'rematch_req' }));
      } else if (msg.type === 'rematch_ok') {
        opp.send(JSON.stringify({ type: 'rematch_ok' }));
        room.forEach(p => p.send(JSON.stringify({ type: 'start', playerIndex: p.playerIndex })));
      }
    } catch (e) {}
  });

  ws.on('close', () => {
    const idx = waiting.indexOf(ws);
    if (idx !== -1) waiting.splice(idx, 1);
    const room = rooms.get(ws.roomId);
    if (room) {
      const opp = room.find(p => p !== ws);
      if (opp && opp.readyState === WebSocket.OPEN) {
        opp.send(JSON.stringify({ type: 'opp_left' }));
      }
      rooms.delete(ws.roomId);
    }
  });
});

setInterval(() => {
  wss.clients.forEach(ws => {
    if (!ws.isAlive) { ws.terminate(); return; }
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`테트리스 서버 실행 중: http://localhost:${PORT}`));
