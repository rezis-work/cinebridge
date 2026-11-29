"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, setStoredToken } from "@/lib/api-client";
import { getCookie, setPreferenceCookie } from "@/lib/cookies";
import type { LocaleCode } from "@/lib/i18n";
import type { CurrentAccountDto } from "@/lib/types";

interface AuthContextValue {
  account: CurrentAccountDto | null;
  loading: boolean;
  country: string;
  setCountry: (code: string) => void;
  locale: LocaleCode;
  setLocale: (loc: LocaleCode) => void;
  selectedStreamingServices: string[];
  setSelectedStreamingServices: (services: string[]) => Promise<void>;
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
  const [selectedStreamingServices, setSelectedStreamingServicesState] = useState<string[]>([]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const cookieLocale = getCookie("cb_locale");
      const savedLocale = cookieLocale || window.localStorage.getItem("cb_locale");
      if (savedLocale === "ka" || savedLocale === "en") setLocaleState(savedLocale);

      const cookieCountry = getCookie("cb_country");
      const savedCountry = cookieCountry || window.localStorage.getItem("cb_country");
      if (savedCountry && /^[A-Z]{2}$/.test(savedCountry.toUpperCase())) {
        setCountryState(savedCountry.toUpperCase());
      }

      try {
        const savedSubs = window.localStorage.getItem("cb_my_subscriptions");
        if (savedSubs) {
          const parsed = JSON.parse(savedSubs);
          if (Array.isArray(parsed)) {
            setSelectedStreamingServicesState(
              parsed.filter((s): s is string => typeof s === "string" && s.trim().length > 0),
            );
          }
        }
      } catch {
        // Ignore malformed localStorage
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const me = await apiRequest<CurrentAccountDto>("/v1/me");
      setAccount(me);
      if (me.preference.countryCode) {
        const upper = me.preference.countryCode.toUpperCase();
        setCountryState(upper);
        setPreferenceCookie("cb_country", upper, 365);
        const cur = upper === "GE" ? "GEL" : upper === "GB" ? "GBP" : upper === "DE" ? "EUR" : "USD";
        setPreferenceCookie("cb_currency", cur, 365);
      }
      if (me.preference.locale === "ka" || me.preference.locale === "en") {
        setLocaleState(me.preference.locale);
        setPreferenceCookie("cb_locale", me.preference.locale, 365);
      }
      if (Array.isArray(me.preference.selectedStreamingServices)) {
        setSelectedStreamingServicesState(me.preference.selectedStreamingServices);
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(
              "cb_my_subscriptions",
              JSON.stringify(me.preference.selectedStreamingServices),
            );
          } catch {
            // Ignore storage failures
          }
        }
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
      const currency =
        upper === "GE" ? "GEL" : upper === "GB" ? "GBP" : upper === "DE" ? "EUR" : "USD";
      setCountryState(upper);
      setPreferenceCookie("cb_country", upper, 365);
      setPreferenceCookie("cb_currency", currency, 365);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem("cb_country", upper);
        } catch {
          // Ignore storage failures
        }
      }
      if (account) {
        void apiRequest<CurrentAccountDto>("/v1/me/preferences", {
          method: "PATCH",
          body: JSON.stringify({
            countryCode: upper,
            currencyCode: currency,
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
      setPreferenceCookie("cb_locale", loc, 365);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem("cb_locale", loc);
        } catch {
          // Ignore storage failures
        }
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

  const setSelectedStreamingServices = useCallback(
    async (services: string[]) => {
      const normalized = [...new Set(services.map((s) => s.trim().toLowerCase()).filter(Boolean))];
      setSelectedStreamingServicesState(normalized);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem("cb_my_subscriptions", JSON.stringify(normalized));
        } catch {
          // Ignore storage failures
        }
      }
      if (account) {
        try {
          const updated = await apiRequest<CurrentAccountDto>("/v1/me/preferences", {
            method: "PATCH",
            body: JSON.stringify({ selectedStreamingServices: normalized }),
          });
          setAccount(updated);
        } catch {
          // Keep optimistic local state
        }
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
        selectedStreamingServices,
        setSelectedStreamingServices,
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
