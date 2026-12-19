import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TokenBucket } from '../server/rateLimit.js';

function fakeClock() {
  let t = 0;
  return { now: () => t, advance: (ms) => (t += ms) };
}

test('allows a burst up to capacity, then refuses', () => {
  const clock = fakeClock();
  const bucket = new TokenBucket({ capacity: 3, refillMs: 1000, now: clock.now });
  assert.deepEqual([bucket.take(), bucket.take(), bucket.take(), bucket.take()], [true, true, true, false]);
});

test('earns tokens back over time', () => {
  const clock = fakeClock();
  const bucket = new TokenBucket({ capacity: 2, refillMs: 1000, now: clock.now });
  bucket.take();
  bucket.take();
  clock.advance(999);
  assert.equal(bucket.take(), false);
  clock.advance(1);
  assert.equal(bucket.take(), true);
});

test('never stores more than capacity', () => {
  const clock = fakeClock();
  const bucket = new TokenBucket({ capacity: 2, refillMs: 1000, now: clock.now });
  clock.advance(60_000);
  assert.deepEqual([bucket.take(), bucket.take(), bucket.take()], [true, true, false]);
});
