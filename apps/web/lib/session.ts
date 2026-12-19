// Session: HttpOnly cookie on the API origin (credentials: include) is the
// durable source of truth. Bearer in sessionStorage covers same-tab refresh when
// cookies are blocked. Wallet/displayName stay in localStorage for UI chrome.
import { API_BASE } from "./config";

const WALLET_KEY = "shillops.wallet";
const NAME_KEY = "shillops.displayName";
const WALLET_LABEL_KEY = "shillops.walletLabel";
const CONNECTED_KEY = "shillops.connected";
/** Same-tab Bearer fallback (survives refresh; not shared across tabs). */
const TAB_TOKEN_KEY = "shillops.tabToken";

export const SESSION_READY_EVENT = "shillops-session-ready";

/** In-memory Bearer fallback for the same tab after SIWE. */
let memoryToken = "";
let sessionReady = false;

let fetchPatched = false;

function readTabToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return sessionStorage.getItem(TAB_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

function writeTabToken(token: string) {
  if (typeof window === "undefined") return;
  try {
    if (token) sessionStorage.setItem(TAB_TOKEN_KEY, token);
    else sessionStorage.removeItem(TAB_TOKEN_KEY);
  } catch {
    /* private mode / blocked storage */
  }
}

/** Hydrate Bearer from sessionStorage once per page load. */
export function hydrateSessionToken(): void {
  if (typeof window === "undefined") return;
  if (memoryToken) return;
  const tab = readTabToken();
  if (tab) memoryToken = tab;
}

export function markSessionReady() {
  if (typeof window === "undefined") return;
  sessionReady = true;
  window.dispatchEvent(new Event(SESSION_READY_EVENT));
}

export function isSessionReady(): boolean {
  return sessionReady;
}

/** Ensure every API call sends cookies cross-origin. Call once from the client shell. */
export function ensureApiCredentials(): void {
  if (typeof window === "undefined" || fetchPatched) return;
  fetchPatched = true;
  hydrateSessionToken();
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (url.startsWith(API_BASE)) {
      return nativeFetch(input, { ...init, credentials: "include" });
    }
    return nativeFetch(input, init);
  };
}

export function getStoredWallet(fallback = ""): string {
  if (typeof window === "undefined") return fallback;
  return localStorage.getItem(WALLET_KEY) || fallback;
}

export function getStoredDisplayName(fallback = "Raider"): string {
  if (typeof window === "undefined") return fallback;
  return localStorage.getItem(NAME_KEY) || fallback;
}

/** Keep a real saved name when the server still has no display name. */
export function displayNameForSession(serverName?: string | null): string | undefined {
  const server = (serverName || "").trim();
  if (server && server.toLowerCase() !== "raider") return server;
  if (typeof window === "undefined") return undefined;
  const local = (localStorage.getItem(NAME_KEY) || "").trim();
  if (local && local.toLowerCase() !== "raider") return local;
  return undefined;
}

/**
 * Truthy when this tab has a real auth credential (Bearer) or a cookie-flagged
 * session. Wallet chrome alone is not enough — that caused false "signed in".
 */
export function getStoredToken(): string {
  if (typeof window === "undefined") return "";
  hydrateSessionToken();
  if (memoryToken) return memoryToken;
  if (readTabToken()) return readTabToken();
  return localStorage.getItem(CONNECTED_KEY) === "1" ? "cookie" : "";
}

export function getMemoryToken(): string {
  hydrateSessionToken();
  return memoryToken;
}

export function getStoredWalletLabel(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(WALLET_LABEL_KEY) || "";
}

export function storeSession(wallet: string, displayName?: string, token?: string, walletLabel?: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(WALLET_KEY, wallet);
  localStorage.setItem(CONNECTED_KEY, "1");
  if (displayName) localStorage.setItem(NAME_KEY, displayName);
  if (walletLabel) localStorage.setItem(WALLET_LABEL_KEY, walletLabel);
  if (token) {
    memoryToken = token;
    writeTabToken(token);
  }
  // Drop any legacy localStorage token from older deploys
  localStorage.removeItem("shillops.token");
  window.dispatchEvent(new Event("shillops-session"));
}

export function clearSession() {
  if (typeof window === "undefined") return;
  hydrateSessionToken();
  const token = memoryToken;
  memoryToken = "";
  writeTabToken("");
  localStorage.removeItem(WALLET_KEY);
  localStorage.removeItem(NAME_KEY);
  localStorage.removeItem(WALLET_LABEL_KEY);
  localStorage.removeItem(CONNECTED_KEY);
  localStorage.removeItem("shillops.token");
  window.dispatchEvent(new Event("shillops-session"));
  void fetch(`${API_BASE}/auth/logout`, {
    method: "POST",
    credentials: "include",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {})
    }
  }).catch(() => undefined);
}

export function shortAddress(wallet: string): string {
  if (wallet.length < 10) return wallet || "Connect wallet";
  return `${wallet.slice(0, 6)}…${wallet.slice(-4)}`;
}

export function authHeaders(): Record<string, string> {
  hydrateSessionToken();
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (memoryToken) headers.authorization = `Bearer ${memoryToken}`;
  return headers;
}

/** Clear local chrome and prompt reconnect after a 401 from an authed action. */
export function handleAuthFailure(): void {
  if (typeof window === "undefined") return;
  clearSession();
  markSessionReady();
  void import("../app/ConnectWalletButton").then((mod) => {
    mod.openConnectWallet();
  });
}

export function notifyOps() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("shillops-ops"));
}
