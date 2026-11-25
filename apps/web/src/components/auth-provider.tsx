"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, setStoredToken } from "@/lib/api-client";
import type { LocaleCode } from "@/lib/i18n";
import type { CurrentAccountDto } from "@/lib/types";

interface AuthContextValue {
  account: CurrentAccountDto | null;
  loading: boolean;
  country: string;
  setCountry: (code: string) => void;
  locale: LocaleCode;
  setLocale: (loc: LocaleCode) => void;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  signup: (input: {
    email: string;
    password: string;
    username: string;
    displayName: string;
    countryCode: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<CurrentAccountDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [country, setCountryState] = useState("GE");
  const [locale, setLocaleState] = useState<LocaleCode>("en");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("cb_locale");
      if (saved === "ka" || saved === "en") setLocaleState(saved);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const me = await apiRequest<CurrentAccountDto>("/v1/me");
      setAccount(me);
      if (me.preference.countryCode) {
        setCountryState(me.preference.countryCode);
      }
      if (me.preference.locale === "ka" || me.preference.locale === "en") {
        setLocaleState(me.preference.locale);
      }
    } catch {
      setAccount(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setCountry = useCallback(
    (code: string) => {
      const upper = code.toUpperCase();
      setCountryState(upper);
      if (account) {
        void apiRequest<CurrentAccountDto>("/v1/me/preferences", {
          method: "PATCH",
          body: JSON.stringify({
            countryCode: upper,
            currencyCode: upper === "GE" ? "GEL" : "USD",
          }),
        })
          .then((updated) => setAccount(updated))
          .catch(() => undefined);
      }
    },
    [account],
  );

  const setLocale = useCallback(
    (loc: LocaleCode) => {
      setLocaleState(loc);
      if (typeof window !== "undefined") {
        window.localStorage.setItem("cb_locale", loc);
      }
      if (account) {
        void apiRequest<CurrentAccountDto>("/v1/me/preferences", {
          method: "PATCH",
          body: JSON.stringify({ locale: loc }),
        })
          .then((updated) => setAccount(updated))
          .catch(() => undefined);
      }
    },
    [account],
  );

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<CurrentAccountDto & { session: { accessToken: string } }>(
      "/v1/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ email, password }),
      },
    );
    setStoredToken(res.session.accessToken);
    setAccount({ user: res.user, profile: res.profile, preference: res.preference });
    setCountryState(res.preference.countryCode);
  }, []);

  const signup = useCallback(
    async (input: {
      email: string;
      password: string;
      username: string;
      displayName: string;
      countryCode: string;
    }) => {
      const res = await apiRequest<CurrentAccountDto & { session: { accessToken: string } }>(
        "/v1/auth/signup",
        {
          method: "POST",
          body: JSON.stringify({
            ...input,
            timezone: input.countryCode === "GE" ? "Asia/Tbilisi" : "UTC",
          }),
        },
      );
      setStoredToken(res.session.accessToken);
      setAccount({ user: res.user, profile: res.profile, preference: res.preference });
      setCountryState(res.preference.countryCode);
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest<void>("/v1/auth/logout", { method: "POST" });
    } catch {
      // Clear local session regardless
    } finally {
      setStoredToken(null);
      setAccount(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        account,
        loading,
        country,
        setCountry,
        locale,
        setLocale,
        refresh,
        login,
        signup,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
