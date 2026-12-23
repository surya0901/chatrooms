// A stand-in for Socket.IO that connects clients to the real server handlers
// inside one page. It covers only what this project uses: on, emit with an
// ack, rooms, and broadcasts. Every payload is copied through JSON, as it
// would be on a real connection, so neither side can hold a reference to the
// other's objects.
const copy = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

export function createLoopback() {
  const rooms = new Map(); // room -> Set of server side sockets
  let onConnection = () => {};
  let nextId = 1;

  const send = (room, event, payload, except) => {
    for (const socket of rooms.get(room) ?? []) if (socket !== except) socket.deliver(event, payload);
  };

  const io = {
    on: (event, handler) => event === 'connection' && (onConnection = handler),
    to: (room) => ({ emit: (event, payload) => send(room, event, payload) }),
  };

  /** What the page's script gets from io(). */
  function client() {
    const listeners = new Map();
    let server = null;
    const fire = (event, payload) => (listeners.get(event) ?? []).forEach((f) => f(payload));

    const api = {
      get connected() {
        return server !== null;
      },
      on(event, f) {
        listeners.set(event, [...(listeners.get(event) ?? []), f]);
      },
      connect() {
        if (server) return;
        const handlers = new Map();
        const joined = new Set();
        const self = {
          id: `demo-${nextId++}`,
          on: (event, f) => handlers.set(event, f),
          join: (room) => {
            if (!rooms.has(room)) rooms.set(room, new Set());
            rooms.get(room).add(self);
            joined.add(room);
          },
          leave: (room) => {
            rooms.get(room)?.delete(self);
            joined.delete(room);
          },
          to: (room) => ({ emit: (event, payload) => send(room, event, payload, self) }),
          deliver: (event, payload) => setTimeout(() => fire(event, copy(payload)), 0),
          receive: (event, payload, ack) => handlers.get(event)?.(copy(payload), ack),
          close: () => {
            for (const room of [...joined]) self.leave(room);
            handlers.get('disconnect')?.();
          },
        };
        server = self;
        onConnection(self);
        setTimeout(() => fire('connect'), 0);
      },
      disconnect() {
        const old = server;
        server = null;
        old?.close();
      },
      emit(event, payload) {
        server?.receive(event, payload);
      },
      emitWithAck(event, payload) {
        return new Promise((resolve) => {
          if (!server) return resolve({ ok: false, reason: 'not-joined' });
          server.receive(event, payload, (reply) => setTimeout(() => resolve(copy(reply)), 0));
        });
      },
    };
    return api;
  }

  return { io, client };
}
