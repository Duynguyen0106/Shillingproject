"use client";

import { useEffect, useState } from "react";
import {
  SESSION_READY_EVENT,
  getStoredToken,
  getStoredWallet,
  getStoredWalletLabel,
  isSessionReady
} from "./session";

/**
 * Wallet chrome for the UI. `connected` requires a wallet AND a session flag
 * (cookie marker or Bearer) — localStorage wallet alone is not enough.
 */
export function useConnectedWallet() {
  const [wallet, setWallet] = useState<string | null>(null);
  const [label, setLabel] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      const nextWallet = getStoredWallet() || null;
      setWallet(nextWallet);
      setLabel(getStoredWalletLabel() || null);
      setConnected(Boolean(nextWallet && getStoredToken()));
    };
    const onReady = () => {
      setReady(true);
      sync();
    };
    sync();
    if (isSessionReady()) onReady();
    window.addEventListener("shillops-session", sync);
    window.addEventListener(SESSION_READY_EVENT, onReady);
    return () => {
      window.removeEventListener("shillops-session", sync);
      window.removeEventListener(SESSION_READY_EVENT, onReady);
    };
  }, []);

  return { wallet, label, connected, ready };
}
