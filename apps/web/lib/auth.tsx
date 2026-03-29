"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { authApi, clearToken, getToken, setToken } from "./api";
import type { AuthUser } from "./types";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  login: async () => {},
  register: async () => {},
  logout: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (token) {
      // Decode the stored user info from localStorage if available
      const stored = localStorage.getItem("galaxyforge_user");
      if (stored) {
        try {
          setUser(JSON.parse(stored));
        } catch {
          clearToken();
        }
      }
    }
    setLoading(false);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await authApi.login(username, password);
    setToken(res.token);
    const u: AuthUser = { user_id: res.user_id, username: res.username, token: res.token };
    localStorage.setItem("galaxyforge_user", JSON.stringify(u));
    setUser(u);
  }, []);

  const register = useCallback(async (username: string, email: string, password: string) => {
    const res = await authApi.register(username, email, password);
    setToken(res.token);
    const u: AuthUser = { user_id: res.user_id, username: res.username, token: res.token };
    localStorage.setItem("galaxyforge_user", JSON.stringify(u));
    setUser(u);
  }, []);

  const logout = useCallback(() => {
    clearToken();
    localStorage.removeItem("galaxyforge_user");
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
