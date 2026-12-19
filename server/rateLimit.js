// Token bucket. Each socket gets `capacity` messages up front and earns one
// back every `refillMs`. A burst is fine, a flood is not.
//
// The clock is injected so tests can move time forward without sleeping.

export class TokenBucket {
  #tokens;
  #last;

  constructor({ capacity = 5, refillMs = 1000, now = Date.now } = {}) {
    this.capacity = capacity;
    this.refillMs = refillMs;
    this.now = now;
    this.#tokens = capacity;
    this.#last = now();
  }

  take() {
    const t = this.now();
    const earned = (t - this.#last) / this.refillMs;
    this.#tokens = Math.min(this.capacity, this.#tokens + earned);
    this.#last = t;

    if (this.#tokens < 1) return false;
    this.#tokens -= 1;
    return true;
  }
}
