import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomStore } from '../server/rooms.js';

test('members are listed alphabetically', () => {
  const store = new RoomStore();
  store.join('lobby', 's1', 'Priya');
  store.join('lobby', 's2', 'Ana');
  assert.deepEqual(store.members('lobby'), ['Ana', 'Priya']);
});

test('a name can only be used once per room, ignoring case', () => {
  const store = new RoomStore();
  store.join('lobby', 's1', 'Sam');
  assert.deepEqual(store.join('lobby', 's2', 'sam'), { ok: false, reason: 'name-taken' });
  assert.equal(store.join('other', 's2', 'sam').ok, true);
});

test('history keeps only the newest messages', () => {
  const store = new RoomStore({ historyLimit: 3 });
  store.join('lobby', 's1', 'Sam');
  for (let i = 1; i <= 5; i++) store.addMessage('lobby', { id: i });
  assert.deepEqual(store.history('lobby').map((m) => m.id), [3, 4, 5]);
});

test('the last person leaving deletes the room and its history', () => {
  const store = new RoomStore();
  store.join('lobby', 's1', 'Sam');
  store.addMessage('lobby', { id: 1 });
  assert.deepEqual(store.leave('s1'), { room: 'lobby', nick: 'Sam' });
  assert.equal(store.roomCount, 0);
  assert.deepEqual(store.history('lobby'), []);
});

test('joining a second room leaves the first', () => {
  const store = new RoomStore();
  store.join('a', 's1', 'Sam');
  store.join('b', 's1', 'Sam');
  assert.deepEqual(store.members('a'), []);
  assert.deepEqual(store.whereIs('s1'), { room: 'b', nick: 'Sam' });
});

test('leaving when never joined is a no-op', () => {
  assert.equal(new RoomStore().leave('ghost'), null);
});
