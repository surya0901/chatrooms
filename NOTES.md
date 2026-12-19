# Notes

The design decisions in this project and the reasoning behind each one.

## Why acknowledgements instead of separate error events

Socket.IO lets an emit take a callback that the other side calls. I use that for `join` and `message`, so each one behaves like a request with a response. The alternative is emitting an `error` event back and matching it to whatever the client last did, which gets confusing as soon as two things are in flight. With acks the client code reads top to bottom:

```js
const reply = await socket.emitWithAck('message', { text });
if (!reply.ok) { /* show reply.reason, keep the draft */ }
```

Typing notifications do not get an ack. If one is lost nothing breaks, so the round trip is not worth it.

## Rate limiting: token bucket

Each socket has a bucket of 5 tokens that refills at one per second. Sending costs a token. This allows a short burst (people do send three quick lines in a row) but caps the sustained rate at one message a second.

The obvious alternative is a fixed window counter (max N per second, reset every second). It lets through 2N messages if you time them around the reset, and it punishes a normal burst. The bucket is the same amount of code and behaves better.

The bucket takes its clock as a constructor argument. The tests pass a fake clock and advance it by hand, so they run instantly and never flake on timing.

## Room state

`RoomStore` holds two maps: room to `{ members, history }`, and socket id to room. The second map exists so that a disconnect, which only gives you a socket id, is O(1) instead of a scan over every room.

History is an array capped at 50 with `shift()` on overflow. `shift` is O(n) but n is 50. A ring buffer would be the answer at a larger cap.

Rooms are deleted when empty. Without that, anyone could grow memory forever by joining random room names.

## Reconnects

When a connection drops, the server sees a disconnect and removes that socket from its room. The client library reconnects on its own with a new socket id, which the server has never seen. So the client listens for `connect` and, if it was in a room before, joins again. Joining returns history, which covers anything missed while offline.

The one gap: if more than 50 messages arrived while you were away, you only get the newest 50. Fixing that properly means message ids and a "give me everything after id X" request against real storage.

## Input handling

Two separate concerns that are easy to blur:

1. Shape. Length limits, no control characters, no empty strings. Done on the server in `validate.js`, because a client can send anything.
2. Rendering. The client writes message text with `textContent`, never `innerHTML`, so markup in a message shows up as text. I do not escape HTML on the server because escaping belongs at the point of output, and a different client (a terminal, a mobile app) would want the raw text.

Names also have zero-width characters stripped. Otherwise "Sam" and "Sam" plus an invisible character look identical in the member list but pass the uniqueness check.

Socket.IO's `maxHttpBufferSize` is set to 16 KB so an oversized payload is dropped by the transport before any of my code allocates for it.

## Easy to get wrong

- Moving from room A to room B when your name is taken in B. The store has already moved you out of A, so the socket has to leave A's Socket.IO room on that failure path too. Otherwise you are in neither room on the server but still receive A's broadcasts. An early version had exactly this bug.
- Auto scroll. If the list jumps to the bottom on every new message, nobody can read back in a busy room. It follows only when you are already within 80px of the bottom.
- Enter to send. Enter also confirms an IME candidate (Japanese, Chinese input), so the keydown handler checks `event.isComposing` before sending.

## If I kept going

Redis adapter so it can scale past one process, persisted history with cursor based backfill, and accounts so a name means something.
