// In-memory room state. One process, no database: if the server restarts,
// history is gone. That is a deliberate limit of this project (see NOTES.md).

export class RoomStore {
  #rooms = new Map(); // room name -> { members: Map<socketId, nick>, history: [] }
  #bySocket = new Map(); // socketId -> room name
  #historyLimit;

  constructor({ historyLimit = 50 } = {}) {
    this.#historyLimit = historyLimit;
  }

  join(room, socketId, nick) {
    if (this.#bySocket.has(socketId)) this.leave(socketId);

    let state = this.#rooms.get(room);
    if (!state) {
      state = { members: new Map(), history: [] };
      this.#rooms.set(room, state);
    }

    const wanted = nick.toLowerCase();
    for (const taken of state.members.values()) {
      if (taken.toLowerCase() === wanted) return { ok: false, reason: 'name-taken' };
    }

    state.members.set(socketId, nick);
    this.#bySocket.set(socketId, room);
    return { ok: true };
  }

  // Returns who left and from where, so the caller can tell the room.
  leave(socketId) {
    const room = this.#bySocket.get(socketId);
    if (!room) return null;

    const state = this.#rooms.get(room);
    const nick = state.members.get(socketId);
    state.members.delete(socketId);
    this.#bySocket.delete(socketId);

    // Empty rooms are dropped so memory tracks live rooms, not every room ever opened.
    if (state.members.size === 0) this.#rooms.delete(room);
    return { room, nick };
  }

  whereIs(socketId) {
    const room = this.#bySocket.get(socketId);
    if (!room) return null;
    return { room, nick: this.#rooms.get(room).members.get(socketId) };
  }

  addMessage(room, message) {
    const state = this.#rooms.get(room);
    if (!state) return;
    state.history.push(message);
    if (state.history.length > this.#historyLimit) state.history.shift();
  }

  history(room) {
    return [...(this.#rooms.get(room)?.history ?? [])];
  }

  members(room) {
    const state = this.#rooms.get(room);
    return state ? [...state.members.values()].sort((a, b) => a.localeCompare(b)) : [];
  }

  get roomCount() {
    return this.#rooms.size;
  }
}
