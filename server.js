const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3001;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  const safeUrl = (req.url || '/').split('?')[0];
  const filePath = path.join(PUBLIC_DIR, safeUrl === '/' ? 'index.html' : safeUrl);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });

// In-memory board state
const boardState = {
  strokes: [],
  notes: [],
};

const clients = new Map();

function broadcast(payload, excludeWs = null) {
  const msg = JSON.stringify(payload);
  for (const [clientWs] of clients) {
    if (clientWs !== excludeWs && clientWs.readyState === 1) {
      clientWs.send(msg);
    }
  }
}

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const role = url.searchParams.get('role') === 'viewer' ? 'viewer' : 'editor';
  const name = (url.searchParams.get('name') || 'Guest').slice(0, 24);
  const clientId = `user-${Math.random().toString(36).slice(2, 8)}`;

  clients.set(ws, { clientId, name, role });

  // Send initial state to newly connected client
  ws.send(
    JSON.stringify({
      type: 'init',
      clientId,
      role,
      state: boardState,
    })
  );

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    const meta = clients.get(ws);
    if (!meta) return;

    // Live cursor updates allowed for both editors and viewers
    if (msg.type === 'cursor') {
      broadcast(
        {
          type: 'cursor',
          clientId: meta.clientId,
          name: meta.name,
          x: msg.x,
          y: msg.y,
        },
        ws
      );
      return;
    }

    // Enforce editor role server-side for all mutating actions
    if (meta.role !== 'editor') {
      ws.send(JSON.stringify({ type: 'error', message: 'Viewer role is read-only.' }));
      return;
    }

    if (msg.type === 'stroke' && msg.stroke) {
      boardState.strokes.push(msg.stroke);
      broadcast({ type: 'stroke', stroke: msg.stroke }, ws);
    } else if (msg.type === 'note' && msg.note) {
      boardState.notes.push(msg.note);
      broadcast({ type: 'note', note: msg.note }, ws);
    } else if (msg.type === 'undo') {
      const removed = boardState.strokes.pop();
      if (removed) {
        broadcast({ type: 'sync', state: boardState });
      }
    } else if (msg.type === 'clear') {
      boardState.strokes = [];
      boardState.notes = [];
      broadcast({ type: 'sync', state: boardState });
    }
  });

  ws.on('close', () => {
    const meta = clients.get(ws);
    clients.delete(ws);
    if (meta) {
      broadcast({ type: 'cursor-leave', clientId: meta.clientId });
    }
  });
});

server.listen(PORT, () => {
  console.log(`CanvasSync running at http://localhost:${PORT}`);
});
