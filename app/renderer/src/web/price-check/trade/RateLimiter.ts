import { shallowReactive, shallowRef } from "vue";

export class RateLimiter {
  stack = shallowReactive<ResourceHandle[]>([]);
  queue = shallowRef(0);
  restriction = shallowRef<ResourceHandle | null>(null);

  private _destroyed = false;

  constructor(
    public max: number,
    public window: number,
  ) {}

  wait(borrow = true) {
    return this._wait(borrow);
  }

  private async _wait(borrow: boolean): Promise<void> {
    if (this._destroyed) throw new Error("RateLimiter is no longer active");

    const restriction = this.restriction.value;
    if (restriction) {
      this.queue.value++;
      await restriction.promise;
      this.queue.value--;
      return this._wait(borrow);
    }

    if (this.isFullyUtilized) {
      this.queue.value++;
      await this.stack[0].promise;
      this.queue.value--;
      return this._wait(borrow);
    } else {
      if (borrow) {
        this.push();
      }
    }
  }

  private push(millis = this.window * 1000) {
    const handle = new ResourceHandle(millis, () => {
      const idx = this.stack.indexOf(handle);
      if (idx !== -1) {
        this.stack.splice(idx, 1);
      }
    });
    this.stack.push(handle);
  }

  /** Counts requests that the server reports and this client did not send, up to the free slots. */
  addHits(count: number) {
    const hits = Math.min(count, this.available);
    for (let i = 0; i < hits; ++i) {
      this.push();
    }
  }

  /** Removes the newest request from the count, which was not sent. */
  removeHit() {
    this.stack.at(-1)?.release();
  }

  /** Counts requests that were sent before a restart, each until the time when it leaves the window. */
  restore(releases: readonly number[]) {
    const now = Date.now();
    for (const releasedAt of releases) {
      if (releasedAt > now) this.push(releasedAt - now);
    }
  }

  /** Holds every request for `seconds`, unless a longer restriction is already set. */
  restrict(seconds: number) {
    const millis = seconds * 1000;
    const current = this.restriction.value;
    if (
      this._destroyed ||
      (current && current.releasedAt >= Date.now() + millis)
    ) {
      return;
    }

    const handle = new ResourceHandle(millis, () => {
      if (this.restriction.value === handle) {
        this.restriction.value = null;
      }
    });
    this.restriction.value = handle;
  }

  static async waitMulti(limiters: Iterable<RateLimiter>): Promise<void> {
    const _limiters = Array.from(limiters);

    try {
      await Promise.all(_limiters.map((rl) => rl.wait(false)));
    } catch (e) {
      if (
        e instanceof Error &&
        e.message === "RateLimiter is no longer active"
      ) {
        return this.waitMulti(limiters);
      } else {
        throw e;
      }
    }

    if (_limiters.every((rl) => !rl.isFullyUtilized && !rl.isRestricted)) {
      _limiters.forEach((rl) => {
        // A limiter destroyed after the wait above rejects, and it no longer counts requests
        rl.wait().catch((error: unknown) => {
          console.warn(
            "Did not count a request against a removed rate limit:",
            error,
          );
        });
      });
    } else {
      return this.waitMulti(limiters);
    }
  }

  static estimateTime(
    count: number,
    limiters: Iterable<RateLimiter>,
    ignoreState = false,
  ): number {
    // NOTE: Cannot handle existing queue in simulation, because
    //       entries in queue can depend on other limiters in `waitMulti` call.
    //       It means that time returned by `estimateTime` will be increased
    //       multiple times between calls until queue is cleared.

    let simulation: Array<{ max: number; window: number; stack: number[] }>;
    let restrictedFor = 0;
    {
      const now = Date.now();
      const _limiters = Array.from(limiters);
      simulation = _limiters.map((l) => ({
        max: l.max,
        window: l.window,
        stack: ignoreState
          ? []
          : l.stack
              .map((entry) => entry.releasedAt - now)
              .sort((a, b) => a - b),
      }));
      if (!ignoreState) {
        restrictedFor = Math.max(
          0,
          ..._limiters.map(
            (l) => (l.restriction.value?.releasedAt ?? now) - now,
          ),
        );
      }
    }

    let total = 0;
    while (count--) {
      total = Math.max(total, restrictedFor);
      while (simulation.some((limit) => limit.stack.length >= limit.max)) {
        const waitTime = simulation.reduce(
          (ms, limit) =>
            limit.stack.length >= limit.max
              ? Math.max(limit.stack[0] - total, ms)
              : ms,
          0,
        );

        total += waitTime;

        for (const limit of simulation) {
          limit.stack = limit.stack.filter((time) => time > total);
        }
      }

      for (const limit of simulation) {
        limit.stack.push(total + limit.window * 1000);
      }
    }

    return total;
  }

  isEqualLimit(other: { max: number; window: number }) {
    return this.max === other.max && this.window === other.window;
  }

  get isFullyUtilized() {
    return !this.available;
  }

  get available() {
    return Math.max(this.max - this.stack.length, 0);
  }

  get isRestricted() {
    return this.restriction.value != null;
  }

  destroy() {
    this._destroyed = true;
    // wake the awaiters in the queue, which then throw because the limiter is destroyed
    this.restriction.value?.release();
    if (this.queue.value && this.stack.length) {
      this.stack[0].release();
    }
  }

  toString() {
    return `RateLimiter<max=${this.max}:window=${this.window}>: (stack=${this.stack.length},queue=${this.queue.value})`;
  }
}

class ResourceHandle {
  public borrowedAt: number;
  public releasedAt: number;
  public promise: Promise<void>;

  private _tmid!: ReturnType<typeof setTimeout>;
  private _cb: () => void;
  private _resolve!: () => void;

  constructor(millis: number, cb: () => void) {
    this.borrowedAt = Date.now();
    this.releasedAt = this.borrowedAt + millis;
    this._cb = cb;
    this.promise = new Promise((resolve) => {
      this._resolve = resolve;

      this._tmid = setTimeout(() => {
        this._cb();
        this._resolve();
      }, millis);
    });
  }

  public release() {
    clearTimeout(this._tmid);
    this._cb();
    this._resolve();
  }
}
