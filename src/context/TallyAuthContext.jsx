// frontend/src/context/TallyAuthContext.jsx
// Holds the Tally admin session, separate from the app's Firebase auth.
import React, { createContext, useContext, useState, useCallback } from 'react';
import tallyApi, { TALLY_TOKEN_KEY } from '../config/tallyApi';

const TallyAuthContext = createContext(null);

const ADMIN_KEY = 'tally_admin_info';

function readStoredToken() {
  try { return localStorage.getItem(TALLY_TOKEN_KEY); } catch { return null; }
}
function readStoredAdmin() {
  try { return JSON.parse(localStorage.getItem(ADMIN_KEY) || 'null'); } catch { return null; }
}

export function TallyAuthProvider({ children }) {
  const [token, setToken] = useState(readStoredToken);
  const [admin, setAdmin] = useState(readStoredAdmin);

  const login = useCallback(async (email, password) => {
    const res = await tallyApi.post('/api/tally/auth/login', { email, password });
    const { token: newToken, admin: adminInfo } = res.data || {};
    if (!newToken) throw new Error('No token returned');
    try {
      localStorage.setItem(TALLY_TOKEN_KEY, newToken);
      localStorage.setItem(ADMIN_KEY, JSON.stringify(adminInfo || {}));
    } catch (_) { /* noop */ }
    setToken(newToken);
    setAdmin(adminInfo || null);
    return adminInfo;
  }, []);

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(TALLY_TOKEN_KEY);
      localStorage.removeItem(ADMIN_KEY);
    } catch (_) { /* noop */ }
    setToken(null);
    setAdmin(null);
  }, []);

  return (
    <TallyAuthContext.Provider value={{ token, admin, isAuthed: !!token, login, logout }}>
      {children}
    </TallyAuthContext.Provider>
  );
}

export function useTallyAuth() {
  const ctx = useContext(TallyAuthContext);
  if (!ctx) throw new Error('useTallyAuth must be used within TallyAuthProvider');
  return ctx;
}
