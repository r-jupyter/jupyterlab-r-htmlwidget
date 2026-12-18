/**
 * The order in which a view applies R's messages (PROTOCOL.md, "Order, and
 * new payloads"): one after another, and a render replaces what came before
 * it. Tasks added before a render that haven't run are dropped; those that
 * run check `current()` after each `await`, and stop once it is false. A
 * render doesn't wait for them.
 */
export class RenderQueue {
  /**
   * Add a task.
   *
   * @param task The task, given `current()`, false once a later render, or
   *   `clear()`, replaced it.
   * @param render Whether the task is a render, which replaces the tasks
   *   before it.
   */
  add(task: (current: () => boolean) => Promise<void>, render = false): void {
    if (render) {
      this.supersede();
    }
    const generation = this._generation;
    const current = () => generation === this._generation;
    this._queue = this._queue
      .then(() => (current() ? task(current) : undefined))
      .catch(error => {
        console.error('htmlwidget:', error);
      });
  }

  /** Drop all the tasks, as when the view closes. */
  clear(): void {
    this.supersede();
  }

  /** Settles once the tasks added so far are done or dropped. */
  get idle(): Promise<void> {
    return this._queue;
  }

  private supersede(): void {
    this._generation++;
    this._queue = Promise.resolve();
  }

  private _generation = 0;
  private _queue: Promise<void> = Promise.resolve();
}
