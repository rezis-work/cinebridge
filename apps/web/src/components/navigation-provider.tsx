"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type MobileNavMode = "bottom" | "top";

interface NavigationContextValue {
  mobileNavMode: MobileNavMode;
  setMobileNavMode: (mode: MobileNavMode) => void;
}

const STORAGE_KEY = "cb_mobile_nav_mode";

const NavigationContext = createContext<NavigationContextValue>({
  mobileNavMode: "bottom",
  setMobileNavMode: () => {},
});

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const [mobileNavMode, setModeState] = useState<MobileNavMode>("bottom");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "top" || saved === "bottom") {
        setModeState(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const setMobileNavMode = useCallback((mode: MobileNavMode) => {
    setModeState(mode);
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  }, []);

  return (
    <NavigationContext.Provider value={{ mobileNavMode, setMobileNavMode }}>
      {children}
    </NavigationContext.Provider>
  );
}

export function useNavigationPreferences() {
  return useContext(NavigationContext);
}
