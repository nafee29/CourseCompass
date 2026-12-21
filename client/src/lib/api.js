// Thin wrapper over fetch. The token is kept in sessionStorage: it survives a refresh
// but is gone when the tab closes, which suits shared lab computers.
const KEY = 'coursecompass.token';

// Responses already seen in this session (see useApi). A page visited before draws at once from
// here while a fresh copy loads. Any change sent to the server, and signing in or out, empty it.
export const apiCache = new Map();
export const clearApiCache = () => apiCache.clear();
const READ_ONLY_POSTS = ['/plans/validate', '/plans/generate', '/transcript/import'];
let onSignedOut = () => {};

export const getToken = () => sessionStorage.getItem(KEY);
export const setToken = (token) => (token ? sessionStorage.setItem(KEY, token) : sessionStorage.removeItem(KEY));
export const setSignedOutHandler = (fn) => { onSignedOut = fn; };

export class ApiError extends Error {
  constructor(message, status, details = {}) {
    super(message);
    this.status = status;
    this.fields = details.fields || {};
    this.issues = details.issues || [];
  }
}

async function request(method, path, body, signal) {
  const token = getToken();
  if (method !== 'GET' && !READ_ONLY_POSTS.includes(path)) clearApiCache(); // a change may affect any page
  let response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      signal,
      // A file (Blob) is sent as it is, with its own type; anything else as JSON.
      headers: { ...(body && { 'Content-Type': body instanceof Blob ? body.type || 'application/octet-stream' : 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && (body instanceof Blob ? body : JSON.stringify(body)),
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Cannot reach the server. Check that it is running, then try again.', 0);
  }
  // fetch resolves even for HTTP errors, so the status is checked before the body is trusted.
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success) {
    if (response.status === 401 && token) onSignedOut();
    throw new ApiError(json?.error || 'The server is not responding properly. Try again in a moment.', response.status, json?.details);
  }
  return json;
}

export const api = {
  get: async (path, signal) => (await request('GET', path, undefined, signal)).data,
  getPage: (path, signal) => request('GET', path, undefined, signal),
  post: async (path, body = {}, signal) => (await request('POST', path, body, signal)).data,
  upload: async (path, file) => (await request('POST', path, file)).data,
  put: async (path, body) => (await request('PUT', path, body)).data,
  patch: async (path, body) => (await request('PATCH', path, body)).data,
  del: async (path) => (await request('DELETE', path)).data,
};
