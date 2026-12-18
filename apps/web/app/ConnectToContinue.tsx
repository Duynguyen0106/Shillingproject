"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useEffect, useState } from "react";
import ConnectWalletButton from "./ConnectWalletButton";
import { API_BASE } from "../lib/config";
import {
  authHeaders,
  clearSession,
  getStoredToken,
  getStoredWallet,
  storeSession
} from "../lib/session";

type Props = {
  /** Page heading shown above the gate and content */
  title: string;
  kicker?: string;
  description?: string;
  /** Shown inside the connect card */
  gateTitle?: string;
  gateDescription?: string;
  children: ReactNode;
  backHref?: string;
  backLabel?: string;
  /** Extra links below connect button (e.g. onboarding) */
  footer?: ReactNode;
};

export function useAuthedSession() {
  const [connected, setConnected] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const validate = async () => {
      if (!getStoredToken() && !getStoredWallet()) {
        if (!cancelled) {
          setConnected(false);
          setChecking(false);
        }
        return;
      }
      try {
        const res = await fetch(`${API_BASE}/auth/session`, {
          credentials: "include",
          headers: authHeaders()
        });
        if (cancelled) return;
        if (!res.ok) {
          clearSession();
          setConnected(false);
          setChecking(false);
          return;
        }
        const data = (await res.json()) as {
          wallet?: string;
          user?: { displayName?: string | null };
        };
        if (data.wallet) storeSession(data.wallet, data.user?.displayName || "Raider");
        setConnected(Boolean(getStoredWallet() && getStoredToken()));
      } catch {
        if (!cancelled) setConnected(Boolean(getStoredWallet() && getStoredToken()));
      } finally {
        if (!cancelled) setChecking(false);
      }
    };

    const sync = () => {
      setConnected(Boolean(getStoredToken()));
      void validate();
    };

    sync();
    window.addEventListener("shillops-session", sync);
    return () => {
      cancelled = true;
      window.removeEventListener("shillops-session", sync);
    };
  }, []);

  return { connected, checking };
}

/** Full-page shell: shows connect gate until wallet session exists. */
export default function ConnectToContinue({
  title,
  kicker,
  description,
  gateTitle = "Connect your wallet",
  gateDescription = "Sign in with your wallet to buff the raid. No email — SIWE keeps your session secure.",
  children,
  backHref,
  backLabel = "← Back",
  footer
}: Props) {
  const { connected, checking } = useAuthedSession();

  return (
    <main className="container">
      {kicker && <div className="kicker">{kicker}</div>}
      <h1>{title}</h1>
      {description && <p className="muted page-lead">{description}</p>}

      {checking ? (
        <p className="muted">Checking session…</p>
      ) : !connected ? (
        <div className="card connect-gate">
          <div className="connect-gate-icon" aria-hidden>
            BUFF
          </div>
          <h2 className="connect-gate-title">{gateTitle}</h2>
          <p className="muted connect-gate-desc">{gateDescription}</p>
          <ConnectWalletButton />
          <div className="connect-gate-hints">
            <Link href="/app/onboarding" className="btn secondary">
              New here? Get buff →
            </Link>
          </div>
          {footer}
        </div>
      ) : (
        children
      )}

      {backHref && (
        <p className="page-back">
          <Link href={backHref}>{backLabel}</Link>
        </p>
      )}
    </main>
  );
}

/** Inline gate for sections that need wallet only for part of the page. */
export function WalletGate({
  title = "Connect to continue",
  description,
  children
}: {
  title?: string;
  description?: string;
  children: ReactNode;
}) {
  const { connected, checking } = useAuthedSession();
  if (checking) return <p className="muted">Checking session…</p>;
  if (connected) return <>{children}</>;
  return (
    <div className="card connect-gate connect-gate-inline">
      <div className="connect-gate-icon" aria-hidden>
        BUFF
      </div>
      <h3 className="connect-gate-title">{title}</h3>
      {description && <p className="muted connect-gate-desc">{description}</p>}
      <ConnectWalletButton />
    </div>
  );
}
