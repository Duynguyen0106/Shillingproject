// Session: HttpOnly cookie on the API origin (credentials: include) is the
// source of truth. Wallet/displayName stay in localStorage for UI chrome only.
import { API_BASE } from "./config";

const WALLET_KEY = "shillops.wallet";
const NAME_KEY = "shillops.displayName";
const WALLET_LABEL_KEY = "shillops.walletLabel";
const CONNECTED_KEY = "shillops.connected";

/** In-memory Bearer fallback for the same tab after SIWE (not persisted). */
let memoryToken = "";

let fetchPatched = false;

/** Ensure every API call sends cookies cross-origin. Call once from the client shell. */
export function ensureApiCredentials(): void {
  if (typeof window === "undefined" || fetchPatched) return;
  fetchPatched = true;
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

/** True when this tab believes a session exists (cookie and/or memory token). */
export function getStoredToken(): string {
  if (typeof window === "undefined") return "";
  if (memoryToken) return memoryToken;
  return localStorage.getItem(CONNECTED_KEY) === "1" ? "cookie" : "";
}

export function getMemoryToken(): string {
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
  if (token) memoryToken = token;
  // Drop any legacy localStorage token from older deploys
  localStorage.removeItem("shillops.token");
  window.dispatchEvent(new Event("shillops-session"));
}

export function clearSession() {
  if (typeof window === "undefined") return;
  const token = memoryToken;
  memoryToken = "";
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
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (memoryToken) headers.authorization = `Bearer ${memoryToken}`;
  return headers;
}

export function notifyOps() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("shillops-ops"));
}
