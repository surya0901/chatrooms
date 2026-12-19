import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import express from 'express';
import { Server } from 'socket.io';

import { RoomStore } from './rooms.js';
import { TokenBucket } from './rateLimit.js';
import { cleanName, cleanRoom, cleanText } from './validate.js';

const here = dirname(fileURLToPath(import.meta.url));

export function buildServer({ historyLimit = 50, bucket = {} } = {}) {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, { maxHttpBufferSize: 16 * 1024 });
  const store = new RoomStore({ historyLimit });
  let nextId = 1;

  app.use(express.static(join(here, '..', 'public')));
  app.get('/healthz', (_req, res) => res.json({ ok: true, rooms: store.roomCount }));

  io.on('connection', (socket) => {
    const limiter = new TokenBucket(bucket);

    // Every handler takes an ack callback. The client never has to guess
    // whether something worked: it gets { ok } back or an error it can show.
    socket.on('join', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const name = cleanName(payload?.name);
      const room = cleanRoom(payload?.room);
      if (!name) return ack({ ok: false, reason: 'bad-name' });
      if (!room) return ack({ ok: false, reason: 'bad-room' });

      const previous = store.whereIs(socket.id);
      const result = store.join(room, socket.id, name);
      if (!result.ok) {
        // store.join already moved us out of the old room, so tell it.
        if (previous) {
          socket.leave(previous.room);
          announceLeave(previous);
        }
        return ack(result);
      }

      if (previous) {
        socket.leave(previous.room);
        announceLeave(previous);
      }
      socket.join(room);
      socket.to(room).emit('presence', { type: 'join', name, members: store.members(room) });
      ack({ ok: true, room, name, history: store.history(room), members: store.members(room) });
    });

    socket.on('message', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const at = store.whereIs(socket.id);
      if (!at) return ack({ ok: false, reason: 'not-joined' });
      if (!limiter.take()) return ack({ ok: false, reason: 'slow-down' });

      const text = cleanText(payload?.text);
      if (!text) return ack({ ok: false, reason: 'bad-text' });

      const message = { id: nextId++, name: at.nick, text, ts: Date.now() };
      store.addMessage(at.room, message);
      io.to(at.room).emit('message', message);
      ack({ ok: true, id: message.id });
    });

    // Typing is fire and forget. Losing one of these costs nothing.
    socket.on('typing', (isTyping) => {
      const at = store.whereIs(socket.id);
      if (at) socket.to(at.room).emit('typing', { name: at.nick, isTyping: Boolean(isTyping) });
    });

    socket.on('disconnect', () => {
      const left = store.leave(socket.id);
      if (left) announceLeave(left);
    });

    function announceLeave({ room, nick }) {
      io.to(room).emit('presence', { type: 'leave', name: nick, members: store.members(room) });
    }
  });

  return { app, httpServer, io, store };
}

// Only listen when run directly, so tests can import buildServer and pick their own port.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const { httpServer } = buildServer();
  httpServer.listen(port, () => console.log(`chatrooms listening on http://localhost:${port}`));
}
