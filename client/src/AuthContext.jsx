import { createContext, useContext, useEffect, useState } from "react";
import { api, auth } from "./api";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const onLogout = () => setUser(null);
    window.addEventListener("autofix:logout", onLogout);

    if (auth.token()) {
      api.me()
        .then((r) => setUser(r.user))
        .catch(() => auth.clear())
        .finally(() => setReady(true));
    } else {
      setReady(true);
    }
    return () => window.removeEventListener("autofix:logout", onLogout);
  }, []);

  async function signIn(call) {
    const r = await call();
    auth.save(r.token);
    setUser(r.user);
  }

  const value = {
    user,
    ready,
    login: (email, password) => signIn(() => api.login({ email, password })),
    register: (data) => signIn(() => api.register(data)),
    setSession: (token, nextUser) => { auth.save(token); setUser(nextUser); },
    logout: () => { auth.clear(); setUser(null); },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}