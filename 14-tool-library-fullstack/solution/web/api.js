/** Client for the JSON API. Tests bring their own `fetch` and `baseUrl`. */
export function createApi({ fetch, baseUrl = '' }) {
  let signedInAs = '';

  /** Sends one request and returns the parsed answer. A refusal becomes an Error with the server's message. */
  async function request(method, path, body) {
    const response = await fetch(baseUrl + path, {
      method,
      cache: 'no-store',
      headers: { 'content-type': 'application/json', 'x-member-id': signedInAs },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error.message);
    return data;
  }

  return {
    /** Every later request is made by this member. */
    signIn(memberId) {
      signedInAs = memberId;
    },
    members: () => request('GET', '/api/members'),
    me: () => request('GET', '/api/me'),
    tools: (text) => request('GET', `/api/tools?q=${encodeURIComponent(text)}`),
    /** Borrows the tool `toolId` for the member `memberId`. */
    borrow: ({ toolId, memberId }) => request('POST', '/api/loans', { toolId, memberId }),
    giveBack: (toolId) => request('POST', `/api/tools/${toolId}/return`),
    join: (toolId) => request('POST', `/api/tools/${toolId}/waitlist`),
    leave: (toolId) => request('DELETE', `/api/tools/${toolId}/waitlist`),
  };
}
