// frontend/src/config/tallyApi.js
// Axios client for the Tally admin dashboard (/api/tally/*).
// Uses its OWN token (separate from the Firebase branch session) so it never
// interferes with the rest of the app.
import axios from 'axios';

export const TALLY_TOKEN_KEY = 'tally_admin_token';

const tallyApi = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080',
  timeout: 60000,
  headers: { 'Content-Type': 'application/json' },
});

// Attach the Tally admin token to every request.
tallyApi.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem(TALLY_TOKEN_KEY);
    if (token) config.headers.Authorization = `Bearer ${token}`;
  } catch (_) { /* storage may be unavailable */ }
  return config;
}, (error) => Promise.reject(error));

// On auth failure, drop the token so the gate sends the user back to login.
tallyApi.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error?.response?.status;
    if (status === 401 || status === 403) {
      try { localStorage.removeItem(TALLY_TOKEN_KEY); } catch (_) { /* noop */ }
    }
    return Promise.reject(error);
  }
);

export default tallyApi;
