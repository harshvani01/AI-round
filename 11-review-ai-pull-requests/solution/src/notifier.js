/** Tells the workspace's webhook what happened. `post(event)` does the HTTP call and resolves to a status. */
export class Notifier {
  #post;

  constructor(post) {
    this.#post = post;
  }

  async send(event) {
    const status = await this.#post(event);
    if (status < 200 || status > 299) throw new Error(`webhook answered ${status}`);
  }

  /** Like `send`, but tries up to `attempts` times before it gives up. */
  async sendWithRetry(event, attempts = 3) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.send(event);
      } catch (error) {
        if (attempt >= attempts) throw error;
      }
    }
  }
}
