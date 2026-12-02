import { useEffect, useState } from "react";

export type Route =
  | { page: "overview" }
  | { page: "account"; name: string }
  | { page: "add" };

export const ADD_ACCOUNT_HREF = "#/add";

export function parseHashRoute(hash: string): Route {
  const raw = hash.replace(/^#/, "");
  const normalized = raw.startsWith("/") ? raw : `/${raw}`;
  const clean = normalized.replace(/\/+$/, "") || "/";

  if (clean === "/add") {
    return { page: "add" };
  }

  const accountMatch = /^\/accounts\/([^/]+)$/.exec(clean);
  if (accountMatch) {
    try {
      return { page: "account", name: decodeURIComponent(accountMatch[1]) };
    } catch {
      return { page: "account", name: accountMatch[1] };
    }
  }

  return { page: "overview" };
}

export function accountHref(name: string): string {
  return `#/accounts/${encodeURIComponent(name)}`;
}

export function navigateHash(target: string): void {
  if (window.location.hash !== target) {
    window.location.hash = target;
  }
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() =>
    parseHashRoute(window.location.hash),
  );

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute(window.location.hash));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  return route;
}
