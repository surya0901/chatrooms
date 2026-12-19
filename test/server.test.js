// End to end: a real server on a random port and real socket.io clients.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { io as connect } from 'socket.io-client';
import { buildServer } from '../server/index.js';

let server;
let url;
const open = [];

before(async () => {
  server = buildServer({ bucket: { capacity: 2, refillMs: 60_000 } });
  server.httpServer.listen(0);
  await once(server.httpServer, 'listening');
  url = `http://localhost:${server.httpServer.address().port}`;
});

after(() => {
  open.forEach((s) => s.close());
  server.io.close();
});

async function client() {
  const socket = connect(url, { transports: ['websocket'] });
  open.push(socket);
  await once(socket, 'connect');
  return socket;
}

test('a message reaches everyone in the room and nobody outside it', async () => {
  const [ana, ben, cy] = await Promise.all([client(), client(), client()]);
  await ana.emitWithAck('join', { name: 'Ana', room: 'kitchen' });
  await ben.emitWithAck('join', { name: 'Ben', room: 'kitchen' });
  await cy.emitWithAck('join', { name: 'Cy', room: 'garage' });

  let leaked = false;
  cy.on('message', () => (leaked = true));

  const heard = once(ben, 'message');
  const ack = await ana.emitWithAck('message', { text: 'anyone seen the kettle?' });
  const [message] = await heard;

  assert.equal(ack.ok, true);
  assert.equal(message.name, 'Ana');
  assert.equal(message.text, 'anyone seen the kettle?');
  assert.equal(leaked, false);
});

test('late joiners get history and the member list', async () => {
  const dee = await client();
  const joined = await dee.emitWithAck('join', { name: 'Dee', room: 'kitchen' });
  assert.deepEqual(joined.members, ['Ana', 'Ben', 'Dee']);
  assert.equal(joined.history.at(-1).text, 'anyone seen the kettle?');
});

test('duplicate names and bad input are refused with a reason', async () => {
  const socket = await client();
  assert.equal((await socket.emitWithAck('join', { name: 'ana', room: 'kitchen' })).reason, 'name-taken');
  assert.equal((await socket.emitWithAck('join', { name: '', room: 'kitchen' })).reason, 'bad-name');
  assert.equal((await socket.emitWithAck('message', { text: 'hi' })).reason, 'not-joined');
});

test('the rate limiter cuts off a flood', async () => {
  const socket = await client();
  await socket.emitWithAck('join', { name: 'Flood', room: 'attic' });
  const acks = [];
  for (let i = 0; i < 3; i++) acks.push(await socket.emitWithAck('message', { text: `m${i}` }));
  assert.deepEqual(acks.map((a) => a.ok), [true, true, false]);
  assert.equal(acks[2].reason, 'slow-down');
});

test('disconnecting tells the room', async () => {
  const [stay, go] = await Promise.all([client(), client()]);
  await stay.emitWithAck('join', { name: 'Stay', room: 'porch' });
  await go.emitWithAck('join', { name: 'Go', room: 'porch' });
  const left = once(stay, 'presence');
  go.close();
  const [event] = await left;
  assert.deepEqual(event, { type: 'leave', name: 'Go', members: ['Stay'] });
});
