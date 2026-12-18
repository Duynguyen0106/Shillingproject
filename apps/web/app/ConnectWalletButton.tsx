"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { API_BASE } from "../lib/config";
import { getStoredCommunityId } from "../lib/community";
import {
  clearSession,
  getStoredToken,
  getStoredWallet,
  getStoredWalletLabel,
  shortAddress,
  storeSession
} from "../lib/session";
import {
  FEATURED_WALLETS,
  bytesToBase58,
  isLikelyMobile,
  matchFeatured,
  phantomBrowseUrl,
  readPhantomSolana,
  type SolanaProvider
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
  // Prefer listing Phantom when Solana OR Ethereum inject is present.
  if (readPhantomSolana() || readPhantomEthereum()) {
    return [
      {
        uuid: "phantom-injected",
        name: "Phantom",
        icon: "",
        rdns: "app.phantom",
        provider: readPhantomEthereum() ?? ({ request: async () => [] } as WalletProvider)
      },
      ...discovered
    ];
  }
  return discovered;
}

function phantomSolanaDetected(): boolean {
  return Boolean(readPhantomSolana());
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

async function finishLogin(token: string, user: { wallet: string; displayName?: string | null }, walletLabel?: string) {
  await fetch(`${API_BASE}/communities/${getStoredCommunityId()}/join`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ displayName: user.displayName })
  });
  storeSession(user.wallet, user.displayName || "Raider", token, walletLabel);
  return user.wallet;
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
  return finishLogin(token, user, walletLabel);
}

async function siwsLogin(provider: SolanaProvider, walletLabel = "Phantom") {
  const connected = await provider.connect();
  const address = connected?.publicKey?.toString?.() || provider.publicKey?.toString?.();
  if (!address) throw new Error("No Solana account selected in Phantom");

  const start = await fetch(`${API_BASE}/auth/siws/start`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: address })
  });
  if (!start.ok) throw new Error("Could not start Solana sign-in");
  const { message } = (await start.json()) as { message: string };

  const encoded = new TextEncoder().encode(message);
  const signed = await provider.signMessage(encoded, "utf8");
  const signatureBytes = signed instanceof Uint8Array ? signed : signed.signature;
  if (!signatureBytes?.length) throw new Error("Phantom did not return a signature");
  const signature = bytesToBase58(signatureBytes);

  const verify = await fetch(`${API_BASE}/auth/siws/verify`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, signature })
  });
  if (!verify.ok) throw new Error("Solana signature verification failed");
  const { token, user } = await verify.json();
  return finishLogin(token, user, walletLabel);
}

export const OPEN_CONNECT_EVENT = "shillops-open-connect";

/** Only one ConnectWalletButton may portal the modal — AppShell + MobileNav both mount one. */
let walletModalHost: symbol | null = null;
/** Survives host remounts (hub lookup finishing) so the sheet does not vanish. */
let walletModalOpen = false;

/** Open the global connect-wallet modal (header ConnectWalletButton listens). */
export function openConnectWallet() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OPEN_CONNECT_EVENT));
}

export default function ConnectWalletButton({ compact = false }: { compact?: boolean }) {
  const [wallet, setWallet] = useState("");
  const [label, setLabel] = useState("");
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [injected, setInjected] = useState<DiscoveredWallet[]>([]);
  const [mounted, setMounted] = useState(false);
  const [ownsModal, setOwnsModal] = useState(false);
  const hostId = useRef(Symbol("wallet-modal-host"));
  /** Ignore backdrop dismiss right after open — Join's click can land on the new overlay. */
  const openedAt = useRef(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const id = hostId.current;
    if (!walletModalHost) walletModalHost = id;
    const mine = walletModalHost === id;
    setOwnsModal(mine);
    if (mine && walletModalOpen) {
      openedAt.current = Date.now();
      setOpen(true);
    }
    return () => {
      if (walletModalHost === id) walletModalHost = null;
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      // Wallet chrome alone is not a live session — require token/cookie flag.
      const next = getStoredWallet() && getStoredToken() ? getStoredWallet() : "";
      setWallet(next);
      setLabel(next ? getStoredWalletLabel() : "");
    };
    sync();
    window.addEventListener("shillops-session", sync);
    return () => window.removeEventListener("shillops-session", sync);
  }, []);

  useEffect(() => {
    if (!ownsModal) return;
    const onOpen = () => {
      openedAt.current = Date.now();
      walletModalOpen = true;
      setOpen(true);
    };
    window.addEventListener(OPEN_CONNECT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CONNECT_EVENT, onOpen);
  }, [ownsModal]);

  useEffect(() => {
    if (!open) return;
    void discoverInjectedWallets().then(setInjected);
  }, [open]);

  function closeModal() {
    walletModalOpen = false;
    setOpen(false);
  }

  async function connectPhantomSolana() {
    const solana = readPhantomSolana();
    if (!solana) throw new Error("Phantom Solana provider not found — open this site in Phantom’s browser.");
    setStatus("Connecting Phantom (Solana)… approve the sign-in.");
    const connected = await siwsLogin(solana, "Phantom");
    setWallet(connected);
    setLabel("Phantom");
    closeModal();
    setStatus("Solana wallet connected.");
  }

  async function connectInjected(item: DiscoveredWallet) {
    setBusy(true);
    const isPhantom = matchFeatured(item.rdns, item.name)?.id === "phantom" || item.name.toLowerCase().includes("phantom");
    setStatus(isPhantom ? "Connecting Phantom…" : `Connecting ${item.name}...`);
    try {
      // Phantom: prefer Solana SIWS so Solana-only accounts work.
      if (isPhantom && readPhantomSolana()) {
        await connectPhantomSolana();
        return;
      }
      const accounts = (await item.provider.request({ method: "eth_requestAccounts" })) as string[];
      const address = accounts[0];
      if (!address) throw new Error("No account selected");
      const connected = await siweLogin(address, item.provider, item.name);
      setWallet(connected);
      setLabel(item.name);
      closeModal();
      setStatus("Wallet connected.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Connect failed.");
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
      closeModal();
      setStatus("Wallet connected.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "WalletConnect failed.");
    } finally {
      setBusy(false);
    }
  }

  async function connectFeatured(walletId: string) {
    const featured = FEATURED_WALLETS.find((item) => item.id === walletId);
    if (!featured) return;

    // Phantom: Solana SIWS first when provider is present.
    if (featured.id === "phantom") {
      const solana = readPhantomSolana();
      if (solana) {
        setBusy(true);
        try {
          await connectPhantomSolana();
        } catch (err) {
          setStatus(err instanceof Error ? err.message : "Phantom Solana connect failed.");
        } finally {
          setBusy(false);
        }
        return;
      }
      // Fall through to ethereum inject / deeplink / install.
    }

    // Always re-probe right before connect — Phantom may inject after modal open.
    const fresh = withPhantomFallback(await discoverInjectedWallets());
    setInjected(fresh);
    const detected = fresh.find((item) => matchFeatured(item.rdns, item.name)?.id === featured.id);
    if (detected && featured.id !== "phantom") {
      await connectInjected(detected);
      return;
    }
    if (detected && featured.id === "phantom" && readPhantomEthereum()) {
      await connectInjected(detected);
      return;
    }

    // Phantom: open in-app browser on mobile, else install.
    if (featured.preferInjectedOrDeeplink) {
      if (isLikelyMobile()) {
        const target = phantomBrowseUrl(window.location.href, window.location.origin);
        setStatus("Opening this page inside Phantom… then tap Connect again to sign in with Solana.");
        window.location.href = target;
        return;
      }
      window.open(featured.installUrl, "_blank", "noopener,noreferrer");
      setStatus("Install the Phantom extension, then return and connect (Solana sign-in). Mobile: open this site in Phantom’s browser.");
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
    open && mounted && ownsModal
      ? createPortal(
          <div
            className="modal-backdrop"
            onClick={() => {
              if (busy) return;
              if (Date.now() - openedAt.current < 450) return;
              closeModal();
            }}
          >
            <div
              className="card modal wallet-modal"
              role="dialog"
              aria-modal="true"
              aria-label="Connect a wallet"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === "Escape" && !busy) closeModal();
              }}
            >
              <div className="wallet-modal-head">
                <h3>Connect a wallet</h3>
                <button
                  type="button"
                  className="wallet-modal-x"
                  aria-label="Close"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeModal();
                  }}
                >
                  ×
                </button>
              </div>
              <div className="wallet-modal-scroll">
              <p className="muted">
                Phantom signs in with Solana. Other wallets use Ethereum.
              </p>
              {(injected.length > 0 || phantomSolanaDetected()) && (
                <>
                  <h4>Detected in this browser</h4>
                  <div className="wallet-grid">
                    {phantomSolanaDetected() && !injected.some((item) => matchFeatured(item.rdns, item.name)?.id === "phantom") && (
                      <button className="wallet-option" disabled={busy} onClick={() => void connectFeatured("phantom")}>
                        <span>Phantom</span>
                        <small>Solana</small>
                      </button>
                    )}
                    {injected.map((item) => (
                      <button key={item.uuid} className="wallet-option" disabled={busy} onClick={() => void connectInjected(item)}>
                        {item.icon && /^(data:image\/|https:\/\/)/.test(item.icon) && (
                          <img src={item.icon} alt="" width={28} height={28} />
                        )}
                        <span>{item.name}</span>
                        <small>
                          {matchFeatured(item.rdns, item.name)?.id === "phantom"
                            ? phantomSolanaDetected()
                              ? "Solana"
                              : "EVM"
                            : "Installed"}
                        </small>
                      </button>
                    ))}
                  </div>
                </>
              )}
              <h4>Popular wallets</h4>
              <div className="wallet-grid">
                {FEATURED_WALLETS.map((item) => {
                  const detected =
                    injected.some((inj) => matchFeatured(inj.rdns, inj.name)?.id === item.id) ||
                    (item.id === "phantom" && phantomSolanaDetected());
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
                        <small>{detected ? (item.id === "phantom" ? "Solana ready" : "Detected") : item.hint}</small>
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
                <p className="muted">No browser wallet detected — pick one below.</p>
              )}
              {status ? <p>{status}</p> : null}
              </div>
              <button
                className="btn secondary wallet-modal-close"
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeModal();
                }}
              >
                Close
              </button>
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
      <button
        className={`btn${compact ? " btn-compact" : ""}`}
        disabled={busy}
        onClick={() => {
          if (ownsModal) {
            openedAt.current = Date.now();
            walletModalOpen = true;
            setOpen(true);
          } else openConnectWallet();
        }}
      >
        {compact ? "Connect" : "Connect wallet"}
      </button>
      {status && !open && <span className="muted">{status}</span>}
      {modal}
    </span>
  );
}
