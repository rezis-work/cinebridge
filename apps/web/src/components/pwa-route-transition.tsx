"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useNavigationPreferences } from "./navigation-provider";

const TAB_ORDER: Record<string, number> = {
  "/": 0,
  "/news": 1,
  "/companion": 2,
  "/library": 3,
  "/profile": 4,
};

function getRouteRank(path: string): number | null {
  if (path === "/") return 0;
  for (const [prefix, rank] of Object.entries(TAB_ORDER)) {
    if (prefix !== "/" && (path === prefix || path === `${prefix}/`)) {
      return rank;
    }
  }
  return null;
}

function isDetailRoute(path: string): boolean {
  return /^\/(titles|people|u|clubs|collections|diary|matchmaker)\/[^/]+/.test(path);
}

type TransitionDir = "none" | "slide-left" | "slide-right" | "push" | "pop";

export function PwaRouteTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { mobileNavMode } = useNavigationPreferences();
  const prevPathRef = useRef<string>(pathname);
  const [direction, setDirection] = useState<TransitionDir>("none");
  const [navigating, setNavigating] = useState(false);

  // Instant hairline progress feedback on internal link tap
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
        return;
      }
      const target = (e.target as HTMLElement | null)?.closest("a");
      if (!target) return;
      const href = target.getAttribute("href");
      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith("http://") ||
        href.startsWith("https://") ||
        href.startsWith("mailto:") ||
        target.getAttribute("target") === "_blank"
      ) {
        return;
      }
      const nextPath = href.split("?")[0]?.split("#")[0] || "/";
      if (nextPath !== pathname) {
        setNavigating(true);
      }
    };
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [pathname]);

  // Compute directional transition whenever pathname changes
  useEffect(() => {
    const prev = prevPathRef.current;
    setNavigating(false);
    if (prev === pathname) return;

    const prevRank = getRouteRank(prev);
    const nextRank = getRouteRank(pathname);

    if (isDetailRoute(pathname) && !isDetailRoute(prev)) {
      setDirection("push");
    } else if (isDetailRoute(prev) && !isDetailRoute(pathname)) {
      setDirection("pop");
    } else if (prevRank !== null && nextRank !== null) {
      setDirection(nextRank > prevRank ? "slide-left" : "slide-right");
    } else {
      setDirection("push");
    }

    prevPathRef.current = pathname;
  }, [pathname]);

  const animClass =
    direction === "slide-left"
      ? "cb-route-slide-left"
      : direction === "slide-right"
        ? "cb-route-slide-right"
        : direction === "push"
          ? "cb-route-push"
          : direction === "pop"
            ? "cb-route-pop"
            : "";

  return (
    <>
      {/* Native PWA Top Progress Hairline */}
      {navigating && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[2.5px] overflow-hidden bg-transparent"
        >
          <div className="cb-route-progress h-full w-full bg-gradient-to-r from-amber-300 via-orange-400 to-rose-400" />
        </div>
      )}

      <main
        id="main-content"
        className={`mx-auto min-h-[calc(100vh-8rem)] max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-6 ${
          mobileNavMode === "bottom" ? "pb-28 lg:pb-8" : "pb-8"
        }`}
      >
        <div key={pathname} className={animClass}>
          {children}
        </div>
      </main>
    </>
  );
}
