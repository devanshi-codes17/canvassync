const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const notesLayer = document.getElementById('notes-layer');
const cursorsLayer = document.getElementById('cursors-layer');
const statusBadge = document.getElementById('status-badge');
const bufferBadge = document.getElementById('buffer-badge');
const roleSelect = document.getElementById('role-select');
const colorPicker = document.getElementById('color-picker');
const addNoteBtn = document.getElementById('add-note-btn');
const undoBtn = document.getElementById('undo-btn');
const clearBtn = document.getElementById('clear-btn');
const offlineToggleBtn = document.getElementById('offline-toggle-btn');

let ws = null;
let role = 'editor';
let isOfflineSimulated = false;
let isDrawing = false;
let currentStroke = null;

// Local board state & offline buffer
let strokes = [];
let notes = [];
const offlineQueue = [];

function resizeCanvas() {
  canvas.width = canvas.parentElement.clientWidth;
  canvas.height = canvas.parentElement.clientHeight;
  redraw();
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function updateRoleUI() {
  const isEditor = role === 'editor';
  addNoteBtn.disabled = !isEditor;
  undoBtn.disabled = !isEditor;
  clearBtn.disabled = !isEditor;
  colorPicker.disabled = !isEditor;
  canvas.style.cursor = isEditor ? 'crosshair' : 'not-allowed';
}

function updateBufferBadge() {
  if (offlineQueue.length > 0) {
    bufferBadge.textContent = `${offlineQueue.length} buffered`;
    bufferBadge.classList.remove('hidden');
  } else {
    bufferBadge.classList.add('hidden');
  }
}

function setStatus(state) {
  statusBadge.className = `badge badge-${state}`;
  statusBadge.textContent =
    state === 'online' ? 'Connected' : state === 'offline' ? 'Offline (Buffering)' : 'Connecting...';
}

function sendOrBuffer(payload) {
  if (!isOfflineSimulated && ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  } else if (payload.type !== 'cursor') {
    offlineQueue.push(payload);
    updateBufferBadge();
  }
}

function flushOfflineQueue() {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  while (offlineQueue.length > 0) {
    const item = offlineQueue.shift();
    ws.send(JSON.stringify(item));
  }
  updateBufferBadge();
}

function connect() {
  if (isOfflineSimulated) return;
  setStatus('connecting');
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const name = `User-${Math.floor(100 + Math.random() * 900)}`;
  ws = new WebSocket(`${proto}//${location.host}/?role=${role}&name=${encodeURIComponent(name)}`);

  ws.onopen = () => {
    setStatus('online');
    flushOfflineQueue();
  };

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === 'init' || msg.type === 'sync') {
      strokes = msg.state.strokes || [];
      notes = msg.state.notes || [];
      redraw();
      renderNotes();
    } else if (msg.type === 'stroke') {
      strokes.push(msg.stroke);
      redraw();
    } else if (msg.type === 'note') {
      notes.push(msg.note);
      renderNotes();
    } else if (msg.type === 'cursor') {
      updateRemoteCursor(msg.clientId, msg.name, msg.x, msg.y);
    } else if (msg.type === 'cursor-leave') {
      const el = document.getElementById(`cursor-${msg.clientId}`);
      if (el) el.remove();
    }
  };

  ws.onclose = () => {
    setStatus('offline');
    if (!isOfflineSimulated) {
      setTimeout(connect, 2000);
    }
  };
}

function redraw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const stroke of strokes) {
    if (!stroke.points || stroke.points.length < 2) continue;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
    for (let i = 1; i < stroke.points.length; i++) {
      ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
    }
    ctx.stroke();
  }
}

function renderNotes() {
  notesLayer.innerHTML = '';
  for (const note of notes) {
    const el = document.createElement('div');
    el.className = 'sticky-note';
    el.style.left = `${note.x}px`;
    el.style.top = `${note.y}px`;
    el.textContent = note.text;
    notesLayer.appendChild(el);
  }
}

function updateRemoteCursor(clientId, name, x, y) {
  let el = document.getElementById(`cursor-${clientId}`);
  if (!el) {
    el = document.createElement('div');
    el.id = `cursor-${clientId}`;
    el.className = 'remote-cursor';
    el.textContent = name;
    cursorsLayer.appendChild(el);
  }
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
}

canvas.addEventListener('pointerdown', (e) => {
  if (role !== 'editor') return;
  isDrawing = true;
  currentStroke = {
    color: colorPicker.value,
    points: [{ x: e.offsetX, y: e.offsetY }],
  };
  strokes.push(currentStroke);
});

canvas.addEventListener('pointermove', (e) => {
  sendOrBuffer({ type: 'cursor', x: e.offsetX, y: e.offsetY });
  if (!isDrawing || !currentStroke) return;
  currentStroke.points.push({ x: e.offsetX, y: e.offsetY });
  redraw();
});

window.addEventListener('pointerup', () => {
  if (!isDrawing || !currentStroke) return;
  isDrawing = false;
  sendOrBuffer({ type: 'stroke', stroke: currentStroke });
  currentStroke = null;
});

addNoteBtn.addEventListener('click', () => {
  if (role !== 'editor') return;
  const text = prompt('Sticky note text:', 'Review API latency');
  if (!text || !text.trim()) return;
  const note = {
    id: `note-${Date.now()}`,
    text: text.trim().slice(0, 140),
    x: 80 + Math.floor(Math.random() * 260),
    y: 80 + Math.floor(Math.random() * 180),
  };
  notes.push(note);
  renderNotes();
  sendOrBuffer({ type: 'note', note });
});

undoBtn.addEventListener('click', () => {
  if (role !== 'editor') return;
  strokes.pop();
  redraw();
  sendOrBuffer({ type: 'undo' });
});

clearBtn.addEventListener('click', () => {
  if (role !== 'editor') return;
  strokes = [];
  notes = [];
  redraw();
  renderNotes();
  sendOrBuffer({ type: 'clear' });
});

roleSelect.addEventListener('change', () => {
  role = roleSelect.value;
  updateRoleUI();
  if (ws) ws.close();
  connect();
});

offlineToggleBtn.addEventListener('click', () => {
  isOfflineSimulated = !isOfflineSimulated;
  offlineToggleBtn.textContent = isOfflineSimulated ? 'Reconnect' : 'Simulate Offline';
  if (isOfflineSimulated) {
    if (ws) ws.close();
    setStatus('offline');
  } else {
    connect();
  }
});

updateRoleUI();
connect();
