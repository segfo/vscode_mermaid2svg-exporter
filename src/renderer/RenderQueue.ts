type Task<T> = () => Promise<T>;

export class RenderQueue {
  private tail: Promise<unknown> = Promise.resolve();

  enqueue<T>(task: Task<T>): Promise<T> {
    const result = this.tail.then(task);
    // catch prevents a rejection from stopping subsequent tasks
    this.tail = result.catch(() => undefined);
    return result;
  }
}
