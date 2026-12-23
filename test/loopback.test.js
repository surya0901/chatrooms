import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoopback } from '../demo/loopback.js';
import { attachHandlers } from '../server/handlers.js';
import { RoomStore } from '../server/rooms.js';

const tick = () => new Promise((r) => setTimeout(r, 5));

function setup() {
  const { io, client } = createLoopback();
  attachHandlers(io, new RoomStore());
  const join = async (name, room = 'lobby') => {
    const socket = client();
    const seen = [];
    for (const event of ['message', 'presence', 'typing']) socket.on(event, (payload) => seen.push([event, payload]));
    socket.connect();
    return { socket, seen, reply: await socket.emitWithAck('join', { name, room }) };
  };
  return { join };
}

test('the demo runs the real handlers: a message reaches everyone in the room and nobody else', async () => {
  const { join } = setup();
  const maya = await join('Maya');
  const theo = await join('Theo');
  const other = await join('Ines', 'kitchen');
  assert.deepEqual(theo.reply.members, ['Maya', 'Theo']);
  assert.equal((await maya.socket.emitWithAck('message', { text: ' hi ' })).ok, true);
  await tick();
  const texts = (c) => c.seen.filter(([e]) => e === 'message').map(([, m]) => m.text);
  assert.deepEqual([texts(maya), texts(theo), texts(other)], [['hi'], ['hi'], []]);
});

test('typing goes to the others only, and leaving tells the room', async () => {
  const { join } = setup();
  const maya = await join('Maya');
  const theo = await join('Theo');
  maya.socket.emit('typing', true);
  await tick();
  assert.equal(maya.seen.some(([e]) => e === 'typing'), false);
  assert.deepEqual(theo.seen.find(([e]) => e === 'typing')[1], { name: 'Maya', isTyping: true });
  maya.socket.disconnect();
  await tick();
  assert.deepEqual(theo.seen.at(-1), ['presence', { type: 'leave', name: 'Maya', members: ['Theo'] }]);
});

test('the server rules still apply: taken names and flooding are refused', async () => {
  const { join } = setup();
  const maya = await join('Maya');
  assert.equal((await join('maya')).reply.reason, 'name-taken');
  const replies = [];
  for (let i = 0; i < 6; i += 1) replies.push((await maya.socket.emitWithAck('message', { text: `m${i}` })).reason);
  assert.equal(replies.at(-1), 'slow-down');
});
