import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import express from 'express';
import { Server } from 'socket.io';

import { RoomStore } from './rooms.js';
import { attachHandlers } from './handlers.js';

const here = dirname(fileURLToPath(import.meta.url));

export function buildServer({ historyLimit = 50, bucket = {} } = {}) {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, { maxHttpBufferSize: 16 * 1024 });
  const store = new RoomStore({ historyLimit });

  app.use(express.static(join(here, '..', 'public')));
  app.get('/healthz', (_req, res) => res.json({ ok: true, rooms: store.roomCount }));

  attachHandlers(io, store, bucket);

  return { app, httpServer, io, store };
}

// Only listen when run directly, so tests can import buildServer and pick their own port.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const { httpServer } = buildServer();
  httpServer.listen(port, () => console.log(`chatrooms listening on http://localhost:${port}`));
}
