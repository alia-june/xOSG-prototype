export class RingBuffer {
  constructor(limit) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError("RingBuffer limit must be a positive integer.");
    }

    this.limit = limit;
    this.items = [];
  }

  push(item) {
    this.items.push(item);

    while (this.items.length > this.limit) {
      this.items.shift();
    }
  }

  clear() {
    this.items.length = 0;
  }

  toArray() {
    return this.items.slice();
  }

  get length() {
    return this.items.length;
  }
}
