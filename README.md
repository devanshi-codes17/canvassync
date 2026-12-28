# CanvasSync — Real-Time Collaborative Whiteboard

A real-time collaborative whiteboard built with **JavaScript, HTML, CSS, Node.js, and WebSockets (`ws`)**.

## Features
- **Real-Time Collaboration**: Live cursors, freehand drawing, sticky notes, and undo synced across connected clients.
- **Offline Buffering & Re-Sync**: Queues strokes and sticky notes locally when offline and automatically flushes them on WebSocket reconnect.
- **Editor & Viewer Roles**: Server-enforced and UI-enforced role separation (`editor` vs. read-only `viewer`).

## Run Locally
```bash
npm install
npm start
```
Open `http://localhost:3001`.

## Deploy (Render / Railway / Fly.io)
1. Push this folder to GitHub.
2. Create a new **Web Service** on Render or Railway.
3. Set **Build Command**: `npm install`
4. Set **Start Command**: `npm start`
5. The server automatically binds to `process.env.PORT || 3001` and serves both HTTP and WebSockets on the same port.
