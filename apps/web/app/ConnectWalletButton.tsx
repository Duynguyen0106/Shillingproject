"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { API_BASE } from "../lib/config";
import { getStoredCommunityId } from "../lib/community";
import { clearSession, getStoredWallet, getStoredWalletLabel, shortAddress, storeSession } from "../lib/session";
import {
  FEATURED_WALLETS,
  friendlyWalletError,
  isLikelyMobile,
  matchFeatured,
  phantomBrowseUrl
} from "../lib/wallets";

type WalletProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  disconnect?: () => Promise<void>;
  accounts?: string[];
  session?: { peer?: { metadata?: { name?: string } } };
  chainId?: string | number;
  isPhantom?: boolean;
};

type DiscoveredWallet = {
  uuid: string;
  name: string;
  icon: string;
  rdns: string;
  provider: WalletProvider;
};

const PROJECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || "";

/** WalletConnect explorer ids to pin in the QR modal (EVM-capable; skip Phantom). */
const WC_RECOMMENDED = FEATURED_WALLETS.filter((w) => w.walletConnectId && !w.preferInjectedOrDeeplink).map(
  (w) => w.walletConnectId as string
);

let walletConnectProvider: WalletProvider | null = null;

function utf8ToHex(value: string): string {
  return `0x${Array.from(new TextEncoder().encode(value)).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function providerChainId(provider: WalletProvider): number | undefined {
  const raw = provider.chainId;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    const n = raw.startsWith("0x") ? parseInt(raw, 16) : Number(raw);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function readPhantomEthereum(): WalletProvider | null {
  if (typeof window === "undefined") return null;
  const phantom = (window as Window & {
    phantom?: { ethereum?: WalletProvider };
    ethereum?: WalletProvider & { providers?: WalletProvider[] };
  }).phantom?.ethereum;
  if (phantom && typeof phantom.request === "function") return phantom;
  const ethereum = (window as Window & { ethereum?: WalletProvider & { providers?: WalletProvider[]; isPhantom?: boolean } }).ethereum;
  if (ethereum?.isPhantom && typeof ethereum.request === "function") return ethereum;
  const multi = ethereum?.providers?.find((p) => p?.isPhantom && typeof p.request === "function");
  return multi ?? null;
}

function withPhantomFallback(discovered: DiscoveredWallet[]): DiscoveredWallet[] {
  if (discovered.some((w) => matchFeatured(w.rdns, w.name)?.id === "phantom")) {
    return discovered;
  }
  const provider = readPhantomEthereum();
  if (!provider) return discovered;
  return [
    {
      uuid: "phantom-injected",
      name: "Phantom",
      icon: "",
      rdns: "app.phantom",
      provider
    },
    ...discovered
  ];
}

function discoverInjectedWallets(): Promise<DiscoveredWallet[]> {
  return new Promise((resolve) => {
    const wallets = new Map<string, DiscoveredWallet>();
    const onAnnounce = (event: Event) => {
      const detail = (event as CustomEvent<{
        info: { uuid: string; name: string; icon: string; rdns: string };
        provider: WalletProvider;
      }>).detail;
      if (!detail?.info?.uuid || !detail.provider) return;
      wallets.set(detail.info.uuid, { ...detail.info, provider: detail.provider });
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    // Phantom sometimes announces slightly later than MetaMask.
    window.setTimeout(() => {
      window.dispatchEvent(new Event("eip6963:requestProvider"));
    }, 120);
    window.setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
      resolve(withPhantomFallback(Array.from(wallets.values()).sort((a, b) => a.name.localeCompare(b.name))));
    }, 450);
  });
}

async function siweLogin(address: string, provider: WalletProvider, walletLabel?: string) {
  let chainId = providerChainId(provider);
  if (chainId == null) {
    try {
      const hex = (await provider.request({ method: "eth_chainId" })) as string;
      chainId = parseInt(hex, 16);
    } catch {
      chainId = 1;
    }
  }
  const start = await fetch(`${API_BASE}/auth/siwe/start`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: address, chainId })
  });
  if (!start.ok) throw new Error("Could not start SIWE");
  const { message } = await start.json();
  let signature: string;
  try {
    signature = (await provider.request({
      method: "personal_sign",
      params: [message, address]
    })) as string;
  } catch {
    signature = (await provider.request({
      method: "personal_sign",
      params: [utf8ToHex(message), address]
    })) as string;
  }
  const verify = await fetch(`${API_BASE}/auth/siwe/verify`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, signature })
  });
  if (!verify.ok) throw new Error("Signature verification failed");
  const { token, user } = await verify.json();
  await fetch(`${API_BASE}/communities/${getStoredCommunityId()}/join`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ displayName: user.displayName })
  });
  storeSession(user.wallet, user.displayName || "Raider", token, walletLabel);
  return user.wallet as string;
}

export default function ConnectWalletButton({ compact = false }: { compact?: boolean }) {
  const [wallet, setWallet] = useState("");
  const [label, setLabel] = useState("");
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [injected, setInjected] = useState<DiscoveredWallet[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const sync = () => {
      setWallet(getStoredWallet());
      setLabel(getStoredWalletLabel());
    };
    sync();
    window.addEventListener("shillops-session", sync);
    return () => window.removeEventListener("shillops-session", sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    void discoverInjectedWallets().then(setInjected);
  }, [open]);

  async function connectInjected(item: DiscoveredWallet) {
    setBusy(true);
    const isPhantom = matchFeatured(item.rdns, item.name)?.id === "phantom" || item.name.toLowerCase().includes("phantom");
    setStatus(
      isPhantom
        ? "Connecting Phantom… pick an Ethereum account if Phantom asks."
        : `Connecting ${item.name}...`
    );
    try {
      const accounts = (await item.provider.request({ method: "eth_requestAccounts" })) as string[];
      const address = accounts?.[0];
      if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
        throw new Error(
          isPhantom
            ? "No Ethereum account selected in Phantom. Switch to an EVM account, then connect again."
            : "No account selected"
        );
      }
      const connected = await siweLogin(address, item.provider, item.name);
      setWallet(connected);
      setLabel(item.name);
      setOpen(false);
      setStatus("Wallet connected.");
    } catch (err) {
      setStatus(friendlyWalletError(err, item.name));
    } finally {
      setBusy(false);
    }
  }

  async function connectWalletConnect(preferredName?: string) {
    if (!PROJECT_ID || PROJECT_ID.startsWith("placeholder")) {
      setStatus("Mobile WalletConnect QR is unavailable on this build.");
      return;
    }
    setBusy(true);
    setStatus(preferredName ? `Opening ${preferredName} via WalletConnect...` : "Opening WalletConnect...");
    try {
      const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
      if (walletConnectProvider?.disconnect) {
        try {
          await walletConnectProvider.disconnect();
        } catch {
          /* already disconnected */
        }
      }
      const provider = await EthereumProvider.init({
        projectId: PROJECT_ID,
        chains: [1],
        optionalChains: [56, 137, 8453, 42161],
        showQrModal: true,
        // Prefer EVM wallets in the QR list. Phantom WC is Solana-only.
        qrModalOptions: WC_RECOMMENDED.length
          ? { explorerRecommendedWalletIds: WC_RECOMMENDED }
          : undefined,
        metadata: {
          name: "ShillBuff",
          description: "Buff the raid. Memecoin community missions.",
          url: window.location.origin,
          icons: [`${window.location.origin}/logo-buff.png`]
        }
      });
      walletConnectProvider = provider;
      await provider.connect();
      const address = provider.accounts[0];
      if (!address) throw new Error("No WalletConnect account");
      const peerName = provider.session?.peer?.metadata?.name || preferredName || "WalletConnect";
      const connected = await siweLogin(address, provider, peerName);
      setWallet(connected);
      setLabel(peerName);
      setOpen(false);
      setStatus("Wallet connected.");
    } catch (err) {
      setStatus(friendlyWalletError(err, preferredName || "WalletConnect"));
    } finally {
      setBusy(false);
    }
  }

  async function connectFeatured(walletId: string) {
    const featured = FEATURED_WALLETS.find((item) => item.id === walletId);
    if (!featured) return;

    // Always re-probe right before connect — Phantom may inject after modal open.
    const fresh = withPhantomFallback(await discoverInjectedWallets());
    setInjected(fresh);
    const detected = fresh.find((item) => matchFeatured(item.rdns, item.name)?.id === featured.id);
    if (detected) {
      await connectInjected(detected);
      return;
    }

    // Phantom: WalletConnect is Solana-only — open in-app browser on mobile, else install.
    if (featured.preferInjectedOrDeeplink) {
      if (isLikelyMobile()) {
        const target = phantomBrowseUrl(window.location.href, window.location.origin);
        setStatus(
          "Opening in Phantom… After it loads, switch to an Ethereum account if needed, then tap Connect again."
        );
        window.location.href = target;
        return;
      }
      window.open(featured.installUrl, "_blank", "noopener,noreferrer");
      setStatus(
        "Install Phantom and enable an Ethereum account, then return and connect. Mobile: open this site in Phantom’s browser (Solana-only accounts cannot sign in)."
      );
      return;
    }

    if (PROJECT_ID && !PROJECT_ID.startsWith("placeholder")) {
      await connectWalletConnect(featured.name);
      return;
    }
    window.open(featured.installUrl, "_blank", "noopener,noreferrer");
    setStatus(`Install ${featured.name}, then return and connect. Mobile WalletConnect QR is unavailable on this build.`);
  }

  async function disconnect() {
    if (walletConnectProvider?.disconnect) {
      try {
        await walletConnectProvider.disconnect();
      } catch {
        /* ignore */
      }
    }
    walletConnectProvider = null;
    clearSession();
    setWallet("");
    setLabel("");
    setStatus("Disconnected.");
  }

  const modal =
    open && mounted
      ? createPortal(
          <div
            className="modal-backdrop"
            onClick={() => {
              if (busy) return;
              setOpen(false);
              setStatus("");
            }}
          >
            <div
              className="card modal"
              role="dialog"
              aria-modal="true"
              aria-label="Connect a wallet"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === "Escape" && !busy) {
                  setOpen(false);
                  setStatus("");
                }
              }}
            >
              <h3>Connect a wallet</h3>
              <p className="muted">
                Sign-in is Ethereum SIWE (EVM). Phantom works only with an Ethereum account — Solana-only
                accounts show “Unsupported account.” Prefer MetaMask / Trust / WalletConnect if you only
                have Solana in Phantom.
                {PROJECT_ID && !PROJECT_ID.startsWith("placeholder")
                  ? " Mobile QR covers MetaMask, Trust, and other EVM wallets."
                  : " Mobile WalletConnect QR is unavailable on this build."}
              </p>
              {injected.length > 0 && (
                <>
                  <h4>Detected in this browser</h4>
                  <div className="wallet-grid">
                    {injected.map((item) => (
                      <button key={item.uuid} className="wallet-option" disabled={busy} onClick={() => void connectInjected(item)}>
                        {item.icon && /^(data:image\/|https:\/\/)/.test(item.icon) && (
                          <img src={item.icon} alt="" width={28} height={28} />
                        )}
                        <span>{item.name}</span>
                        <small>
                          {matchFeatured(item.rdns, item.name)?.id === "phantom" ? "EVM account required" : "Installed"}
                        </small>
                      </button>
                    ))}
                  </div>
                  {injected.some((item) => matchFeatured(item.rdns, item.name)?.id === "phantom") && (
                    <p className="muted wallet-evm-note">
                      Phantom detected — select an Ethereum account in Phantom before connecting. A Solana-only
                      account will show Phantom’s “Unsupported account” dialog.
                    </p>
                  )}
                </>
              )}
              <h4>Popular wallets</h4>
              <div className="wallet-grid">
                {FEATURED_WALLETS.map((item) => {
                  const detected = injected.some((inj) => matchFeatured(inj.rdns, inj.name)?.id === item.id);
                  const actionLabel = detected
                    ? "Connect"
                    : item.preferInjectedOrDeeplink
                      ? isLikelyMobile()
                        ? "Open in Phantom"
                        : "Install / Extension"
                      : "WalletConnect / Install";
                  return (
                    <button key={item.id} className="wallet-option" disabled={busy} onClick={() => void connectFeatured(item.id)}>
                      <span className="wallet-meta">
                        <span>{item.name}</span>
                        <small>{detected ? "Detected" : item.hint}</small>
                      </span>
                      <small>{actionLabel}</small>
                    </button>
                  );
                })}
                <button className="wallet-option" disabled={busy} onClick={() => void connectWalletConnect()}>
                  <span className="wallet-meta">
                    <span>WalletConnect</span>
                    <small>QR for any mobile wallet</small>
                  </span>
                  <small>{PROJECT_ID && !PROJECT_ID.startsWith("placeholder") ? "QR / mobile" : "QR unavailable"}</small>
                </button>
              </div>
              {injected.length === 0 && (
                <p className="muted">
                  {PROJECT_ID && !PROJECT_ID.startsWith("placeholder")
                    ? "No browser wallets detected. Pick a popular wallet or use WalletConnect QR."
                    : "No browser wallets detected. Install an EVM wallet (or open this site in Phantom with an Ethereum account)."}
                </p>
              )}
              <button
                className="btn secondary"
                onClick={() => {
                  setOpen(false);
                  setStatus("");
                }}
              >
                Close
              </button>
              {status ? <p className="wallet-connect-status">{status}</p> : null}
            </div>
          </div>,
          document.body
        )
      : null;

  if (wallet) {
    return (
      <span className={`row wallet-connected${compact ? " wallet-connected-compact" : ""}`} style={{ marginLeft: compact ? 0 : "auto" }}>
        <span className="badge wallet-badge">{label ? `${compact ? label.split(" ")[0] : label} · ${shortAddress(wallet)}` : shortAddress(wallet)}</span>
        {!compact && (
          <button className="btn secondary" onClick={() => void disconnect()}>
            Disconnect
          </button>
        )}
        {compact && (
          <button className="btn secondary wallet-disconnect-compact" type="button" onClick={() => void disconnect()} aria-label="Disconnect wallet">
            ✕
          </button>
        )}
        {modal}
      </span>
    );
  }

  return (
    <span className="row" style={{ marginLeft: compact ? 0 : "auto" }}>
      <button className={`btn${compact ? " btn-compact" : ""}`} disabled={busy} onClick={() => setOpen(true)}>
        {compact ? "Connect" : "Connect wallet"}
      </button>
      {status && !open && <span className="muted">{status}</span>}
      {modal}
    </span>
  );
}
