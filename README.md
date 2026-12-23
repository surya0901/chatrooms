# Chatrooms

**[Live demo](https://surya0901.github.io/chatrooms/)** Two chat windows side by side, connected to the real server handlers running inside the page.

Realtime chat rooms on Node, Express and Socket.IO. Type a name, type a room, and anyone who types the same room is in it with you.

![A room with two people talking](docs/room.png)

This starts from the [Codédex Socket.IO chat tutorial](https://www.codedex.io/projects/build-a-chat-app-with-socket-io), which ends at "everyone connected sees every message". That version falls over as soon as you ask basic questions: what happens when two people pick the same name, when someone pastes 2 MB into the box, when the wifi drops for ten seconds. Most of the code here is the answers to those.

## Run it

```
npm install
npm start
```

Open http://localhost:3000 in two tabs. `npm test` runs the suite and `npm run dev` restarts on save.

## What it does

- Rooms, created when the first person joins and deleted when the last one leaves
- The last 50 messages replayed to anyone who joins late
- A live member list, join and leave notices, typing indicator
- One name per room, checked without regard to case
- A per-connection rate limit so one tab cannot flood a room
- Automatic rejoin after a dropped connection, which also backfills missed messages
- Shareable links: the room lives in the URL hash

## How it is put together

```
server/
  index.js      starts HTTP and Socket.IO
  handlers.js   what happens on join, message, typing and disconnect
  rooms.js      who is where, plus message history
  rateLimit.js  token bucket
  validate.js   every inbound string goes through here
public/         the client, plain HTML, CSS and one JS module
index.html      the live demo page
demo/           connects two clients to handlers.js inside one page, no network
test/           unit tests and an end to end test with real sockets
```

The server never trusts the client for identity. A message event carries only text. The name attached to it comes from what the server recorded when that socket joined, so you cannot post as someone else by editing the payload.

Every request style event (`join`, `message`) is acknowledged with `{ ok }` or `{ ok: false, reason }`. The client shows the reason and keeps your draft in the box if a send is refused.

[NOTES.md](NOTES.md) goes through the design decisions and the parts that are easy to get wrong.

## Limits

State lives in one Node process. Restart the server and history is gone, and you cannot run two copies behind a load balancer because each would have its own rooms. The fix is known (Redis adapter for Socket.IO, history in Redis or Postgres) and is left out on purpose to keep this readable. There are also no accounts: a name is whatever you typed.
