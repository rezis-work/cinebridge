export type CookieCategory = "necessary" | "preferences" | "analytics";

export interface CookieConsentState {
  version: number;
  necessary: true;
  preferences: boolean;
  analytics: boolean;
  updatedAt: string;
}

export interface CookieDescriptor {
  name: string;
  category: CookieCategory;
  purpose: string;
  duration: string;
  httpOnly?: boolean;
}

export const CONSENT_COOKIE_NAME = "cb_cookie_consent";
export const CONSENT_VERSION = 1;

export const PREFERENCE_COOKIE_NAMES = [
  "cb_locale",
  "cb_country",
  "cb_currency",
  "cb_library_view",
  "cb_library_sort",
  "cb_pwa_dismissed",
] as const;

export const ANALYTICS_COOKIE_NAMES = [
  "cb_first_seen",
  "cb_last_visit",
  "cb_visit_count",
  "cb_last_route",
] as const;

export const CINEBRIDGE_COOKIES: CookieDescriptor[] = [
  {
    name: "cb_access_token / cb_refresh_token",
    category: "necessary",
    purpose: "Keeps your CineBridge account authenticated securely across requests.",
    duration: "Session / 30 days",
    httpOnly: true,
  },
  {
    name: CONSENT_COOKIE_NAME,
    category: "necessary",
    purpose: "Remembers your cookie consent selections so we respect your privacy choices.",
    duration: "365 days",
  },
  {
    name: "cb_locale",
    category: "preferences",
    purpose: "Stores your selected interface language (English or Georgian).",
    duration: "365 days",
  },
  {
    name: "cb_country",
    category: "preferences",
    purpose: "Remembers your chosen region for legal streaming & theatrical availability.",
    duration: "365 days",
  },
  {
    name: "cb_currency",
    category: "preferences",
    purpose: "Remembers your preferred currency (GEL, USD, GBP, EUR) for pricing & cinema diary.",
    duration: "365 days",
  },
  {
    name: "cb_library_view",
    category: "preferences",
    purpose: "Remembers whether you prefer Poster Grid or Editorial List view in your Library.",
    duration: "180 days",
  },
  {
    name: "cb_library_sort",
    category: "preferences",
    purpose: "Remembers your preferred sorting order in your Personal Library.",
    duration: "180 days",
  },
  {
    name: "cb_pwa_dismissed",
    category: "preferences",
    purpose: "Remembers if you dismissed the mobile app install prompt.",
    duration: "7 days",
  },
  {
    name: "cb_first_seen",
    category: "analytics",
    purpose: "First-party timestamp of your first visit to help measure returning-visitor UX.",
    duration: "365 days",
  },
  {
    name: "cb_last_visit",
    category: "analytics",
    purpose: "First-party timestamp of your most recent CineBridge session.",
    duration: "90 days",
  },
  {
    name: "cb_visit_count",
    category: "analytics",
    purpose: "Anonymous first-party counter of your sessions on this device.",
    duration: "365 days",
  },
  {
    name: "cb_last_route",
    category: "analytics",
    purpose: "Stores the most recently visited section to improve navigation continuity.",
    duration: "30 days",
  },
];

const DAY_SECONDS = 86_400;

export function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${encodeURIComponent(name)}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return trimmed.slice(prefix.length);
      }
    }
  }
  return null;
}

export function setCookie(
  name: string,
  value: string,
  options: { maxAgeDays?: number; sameSite?: "Lax" | "Strict" | "None" } = {},
): void {
  if (typeof document === "undefined") return;
  const maxAgeSeconds = Math.max(0, Math.round((options.maxAgeDays ?? 365) * DAY_SECONDS));
  const sameSite = options.sameSite ?? "Lax";
  const secure =
    typeof window !== "undefined" && window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=${sameSite}${secure}`;
}

export function deleteCookie(name: string): void {
  if (typeof document === "undefined") return;
  const secure =
    typeof window !== "undefined" && window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${encodeURIComponent(name)}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax${secure}`;
}

export function listActiveDocumentCookies(): Array<{ name: string; value: string }> {
  if (typeof document === "undefined" || !document.cookie) return [];
  return document.cookie
    .split(";")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const idx = entry.indexOf("=");
      if (idx === -1) return { name: entry, value: "" };
      const rawName = entry.slice(0, idx);
      const rawVal = entry.slice(idx + 1);
      try {
        return { name: decodeURIComponent(rawName), value: decodeURIComponent(rawVal) };
      } catch {
        return { name: rawName, value: rawVal };
      }
    });
}

export function readStoredConsent(): CookieConsentState | null {
  const raw = getCookie(CONSENT_COOKIE_NAME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CookieConsentState>;
    if (
      typeof parsed.preferences === "boolean" &&
      typeof parsed.analytics === "boolean" &&
      typeof parsed.updatedAt === "string"
    ) {
      return {
        version: typeof parsed.version === "number" ? parsed.version : CONSENT_VERSION,
        necessary: true,
        preferences: parsed.preferences,
        analytics: parsed.analytics,
        updatedAt: parsed.updatedAt,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function writeStoredConsent(state: CookieConsentState): void {
  setCookie(CONSENT_COOKIE_NAME, JSON.stringify(state), { maxAgeDays: 365 });
}

export function canStoreCategory(category: CookieCategory): boolean {
  if (category === "necessary") return true;
  const consent = readStoredConsent();
  if (!consent) return false;
  return category === "preferences" ? consent.preferences : consent.analytics;
}

export function setPreferenceCookie(name: string, value: string, maxAgeDays = 365): void {
  if (!canStoreCategory("preferences")) return;
  setCookie(name, value, { maxAgeDays });
}

export function setAnalyticsCookie(name: string, value: string, maxAgeDays = 365): void {
  if (!canStoreCategory("analytics")) return;
  setCookie(name, value, { maxAgeDays });
}

export function purgeCategoryCookies(category: "preferences" | "analytics"): void {
  const list = category === "preferences" ? PREFERENCE_COOKIE_NAMES : ANALYTICS_COOKIE_NAMES;
  for (const name of list) {
    deleteCookie(name);
  }
}

export function syncPreferenceCookiesFromStorage(): void {
  if (typeof window === "undefined" || !canStoreCategory("preferences")) return;
  try {
    const locale = window.localStorage.getItem("cb_locale");
    if (locale === "en" || locale === "ka") {
      setCookie("cb_locale", locale, { maxAgeDays: 365 });
    }
    const country = window.localStorage.getItem("cb_country");
    if (country && /^[A-Z]{2}$/.test(country)) {
      setCookie("cb_country", country, { maxAgeDays: 365 });
      const currency =
        country === "GE" ? "GEL" : country === "GB" ? "GBP" : country === "DE" ? "EUR" : "USD";
      setCookie("cb_currency", currency, { maxAgeDays: 365 });
    }
    const libView = window.localStorage.getItem("cb_library_view");
    if (libView === "grid" || libView === "list") {
      setCookie("cb_library_view", libView, { maxAgeDays: 180 });
    }
    const libSort = window.localStorage.getItem("cb_library_sort");
    if (libSort) {
      setCookie("cb_library_sort", libSort, { maxAgeDays: 180 });
    }
  } catch {
    // Ignore storage access errors
  }
}

export function recordAnalyticsSessionCookies(pathname: string): void {
  if (typeof window === "undefined" || !canStoreCategory("analytics")) return;
  const nowIso = new Date().toISOString();
  if (!getCookie("cb_first_seen")) {
    setCookie("cb_first_seen", nowIso, { maxAgeDays: 365 });
  }
  setCookie("cb_last_visit", nowIso, { maxAgeDays: 90 });
  setCookie("cb_last_route", pathname || "/", { maxAgeDays: 30 });

  // Increment visit counter once per browser tab session
  try {
    const sessionKey = "cb_session_counted";
    if (!window.sessionStorage.getItem(sessionKey)) {
      const prev = Number(getCookie("cb_visit_count") || "0");
      const next = Number.isFinite(prev) && prev >= 0 ? Math.trunc(prev) + 1 : 1;
      setCookie("cb_visit_count", String(next), { maxAgeDays: 365 });
      window.sessionStorage.setItem(sessionKey, "1");
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
}
