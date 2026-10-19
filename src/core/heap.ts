/** Binary min-heap of integer ids keyed by float priority. */
export class MinHeap {
  private ids: Int32Array;
  private pri: Float64Array;
  size = 0;

  constructor(capacity = 1024) {
    this.ids = new Int32Array(capacity);
    this.pri = new Float64Array(capacity);
  }

  private grow(): void {
    const ids = new Int32Array(this.ids.length * 2);
    ids.set(this.ids);
    const pri = new Float64Array(this.pri.length * 2);
    pri.set(this.pri);
    this.ids = ids;
    this.pri = pri;
  }

  push(id: number, p: number): void {
    if (this.size >= this.ids.length) this.grow();
    let i = this.size++;
    const ids = this.ids, pri = this.pri;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (pri[parent] <= p) break;
      ids[i] = ids[parent];
      pri[i] = pri[parent];
      i = parent;
    }
    ids[i] = id;
    pri[i] = p;
  }

  peekPriority(): number {
    return this.pri[0];
  }

  pop(): number {
    const ids = this.ids, pri = this.pri;
    const top = ids[0];
    const n = --this.size;
    if (n > 0) {
      const id = ids[n], p = pri[n];
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && pri[c + 1] < pri[c]) c++;
        if (pri[c] >= p) break;
        ids[i] = ids[c];
        pri[i] = pri[c];
        i = c;
      }
      ids[i] = id;
      pri[i] = p;
    }
    return top;
  }

  clear(): void {
    this.size = 0;
  }
}
