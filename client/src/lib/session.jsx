/* eslint-disable react/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, clearApiCache, getToken, setSignedOutHandler, setToken } from './api';

const SessionContext = createContext(null);
export const useSession = () => useContext(SessionContext);

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(!!getToken());
  const [notice, setNotice] = useState(null);
  const [term, setTermState] = useState(null);
  const [terms, setTerms] = useState(null);
  const timer = useRef();

  const notify = useCallback((message) => {
    clearTimeout(timer.current);
    setNotice(message);
    timer.current = setTimeout(() => setNotice(null), 5000);
  }, []);

  const signOut = useCallback(() => {
    clearApiCache();
    setToken(null);
    setUser(null);
    setTerms(null);
    setTermState(null);
  }, []);

  const signIn = useCallback(({ token, user: signedIn }) => {
    clearApiCache();
    setToken(token);
    setUser(signedIn);
  }, []);

  useEffect(() => {
    setSignedOutHandler(() => { signOut(); notify('Your session has ended. Please sign in again.'); });
    if (!getToken()) return;
    api.get('/auth/me').then(setUser, () => {}).finally(() => setChecking(false));
  }, [signOut, notify]);

  const loadTerms = useCallback(async () => {
    const list = await api.get('/terms');
    setTerms(list);
    setTermState((old) => list.find((t) => t.id === old?.id) || list.find((t) => t.isOpen) || list[0] || null);
  }, []);
  useEffect(() => { if (user) loadTerms().catch(() => setTerms([])); }, [user, loadTerms]);

  const value = useMemo(() => ({
    user, checking, signIn, signOut, notice, notify, terms, term, loadTerms,
    setTerm: (id) => setTermState(terms.find((t) => t.id === Number(id))),
  }), [user, checking, signIn, signOut, notice, notify, terms, term, loadTerms]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
