/**
 * State and actions of the page, without any DOM: the views turn the state into HTML. Actions send
 * their requests at once and return a promise that settles when the answers are in.
 */
export function createStore(api) {
  let state = { me: null, borrowerId: '', query: '', tools: [], message: '', error: '' };
  let newestRefresh = 0;
  const listeners = [];

  function update(changes) {
    state = { ...state, ...changes };
    for (const listener of listeners) listener(state);
  }

  /**
   * Loads the account and the tools that match the search box. Answers can arrive in any order:
   * only the newest request may change the page.
   */
  async function refresh() {
    const id = ++newestRefresh;
    const show = (changes) => id === newestRefresh && update(changes);
    try {
      const [me, { tools }] = await Promise.all([api.me(), api.tools(state.query)]);
      show({ me, tools, error: '' });
    } catch (error) {
      show({ error: error.message });
    }
  }

  /** Sends one change, shows the receipt or the refusal of the server, then reloads. */
  async function change(send) {
    try {
      const { receipt = '' } = await send();
      update({ message: receipt });
    } catch (error) {
      update({ message: error.message });
    }
    await refresh();
  }

  return {
    get state() {
      return state;
    },
    subscribe(listener) {
      listeners.push(listener);
    },
    /** Shows the page of this member, who is also the borrower until `borrowFor` names another one. */
    signIn(memberId) {
      api.signIn(memberId);
      update({ borrowerId: memberId, message: '' });
      return refresh();
    },
    borrowFor(memberId) {
      update({ borrowerId: memberId });
    },
    search(query) {
      update({ query });
      return refresh();
    },
    borrow: (toolId) => change(() => api.borrow({ toolId, memberId: state.borrowerId })),
    giveBack: (toolId) => change(() => api.giveBack(toolId)),
    join: (toolId) => change(() => api.join(toolId)),
    leave: (toolId) => change(() => api.leave(toolId)),
  };
}
