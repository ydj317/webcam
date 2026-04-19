const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

const httpServer = http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.join(PUBLIC_DIR, urlPath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server: httpServer });

const peers = { client: null, server: null };

function send(ws, msg) {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function notifyReady() {
  if (peers.client && peers.server) {
    send(peers.client, { type: 'ready' });
    send(peers.server, { type: 'ready' });
  }
}

wss.on('connection', (ws) => {
  ws.role = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === 'join') {
      if (msg.role !== 'client' && msg.role !== 'server') return;
      if (peers[msg.role] && peers[msg.role] !== ws) {
        try { peers[msg.role].close(); } catch {}
      }
      ws.role = msg.role;
      peers[msg.role] = ws;
      send(ws, { type: 'joined', role: msg.role });
      notifyReady();
      return;
    }

    if (['offer', 'answer', 'ice'].includes(msg.type)) {
      const target = ws.role === 'client' ? peers.server : peers.client;
      send(target, msg);
    }
  });

  ws.on('close', () => {
    if (ws.role && peers[ws.role] === ws) {
      peers[ws.role] = null;
      const other = ws.role === 'client' ? peers.server : peers.client;
      send(other, { type: 'peer-left' });
    }
  });
});

httpServer.listen(PORT, HOST, () => {
  console.log(`Webcam P2P listening on ${HOST}:${PORT}`);
});

function shutdown() {
  console.log('shutting down...');
  wss.clients.forEach((c) => { try { c.close(); } catch {} });
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
