export type FeaturedWallet = {
  id: string;
  name: string;
  hint: string;
  rdnsHints: string[];
  nameHints?: string[];
  installUrl: string;
  /** WalletConnect explorer id when EVM WC is supported. */
  walletConnectId?: string;
  /**
   * Phantom (and similar) should not use WalletConnect for EVM SIWE —
   * WC pairing for Phantom is Solana-only.
   */
  preferInjectedOrDeeplink?: boolean;
};

export const FEATURED_WALLETS: FeaturedWallet[] = [
  {
    id: "phantom",
    name: "Phantom",
    hint: "Solana sign-in (Phantom browser / extension)",
    rdnsHints: ["app.phantom"],
    nameHints: ["phantom"],
    installUrl: "https://phantom.app/download",
    // WC explorer id exists, but Phantom WC pairing is Solana — we use injected SIWS instead.
    walletConnectId: "a797aa35c0fadbfc1a53e7f675162ed5226968b44a19ee3d24385c64d1d3c393",
    preferInjectedOrDeeplink: true
  },
  {
    id: "metamask",
    name: "MetaMask",
    hint: "Browser extension + mobile",
    rdnsHints: ["io.metamask", "io.metamask.flask"],
    nameHints: ["metamask"],
    installUrl: "https://metamask.io/download/",
    walletConnectId: "c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96"
  },
  {
    id: "trust",
    name: "Trust Wallet",
    hint: "Mobile + extension",
    rdnsHints: ["com.trustwallet.app"],
    nameHints: ["trust"],
    installUrl: "https://trustwallet.com/download",
    walletConnectId: "4622a2b2d6af1c9844944291e5e7351a6aa24cd7b23099efac1b2fd875da31a0"
  },
  {
    id: "coinbase",
    name: "Coinbase Wallet",
    hint: "Browser + Smart Wallet",
    rdnsHints: ["com.coinbase.wallet"],
    nameHints: ["coinbase"],
    installUrl: "https://www.coinbase.com/wallet",
    walletConnectId: "fd20dc426fb37566d803205b19bbc1d4096b248ac04548e3cfb6b3a38bd033aa"
  },
  {
    id: "rabby",
    name: "Rabby",
    hint: "DeFi-focused extension",
    rdnsHints: ["io.rabby"],
    nameHints: ["rabby"],
    installUrl: "https://rabby.io/"
  },
  {
    id: "okx",
    name: "OKX Wallet",
    hint: "Exchange wallet",
    rdnsHints: ["com.okex.wallet"],
    nameHints: ["okx"],
    installUrl: "https://www.okx.com/web3"
  }
];

export function matchFeatured(rdns?: string, name?: string) {
  const hay = `${rdns ?? ""} ${name ?? ""}`.toLowerCase();
  return FEATURED_WALLETS.find(
    (wallet) =>
      wallet.rdnsHints.some((hint) => hay.includes(hint.toLowerCase())) ||
      (wallet.nameHints ?? []).some((hint) => hay.includes(hint.toLowerCase())) ||
      hay.includes(wallet.name.toLowerCase())
  );
}

export function phantomBrowseUrl(pageUrl: string, refOrigin: string): string {
  return `https://phantom.app/ul/browse/${encodeURIComponent(pageUrl)}?ref=${encodeURIComponent(refOrigin)}`;
}

export function isLikelyMobile(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export type SolanaProvider = {
  isPhantom?: boolean;
  publicKey?: { toString: () => string } | null;
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: { toString: () => string } }>;
  disconnect?: () => Promise<void>;
  signMessage: (message: Uint8Array, display?: "utf8" | "hex") => Promise<{ signature: Uint8Array } | Uint8Array>;
};

export function readPhantomSolana(): SolanaProvider | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    phantom?: { solana?: SolanaProvider };
    solana?: SolanaProvider;
  };
  const phantom = w.phantom?.solana;
  if (phantom && typeof phantom.connect === "function" && typeof phantom.signMessage === "function") {
    return phantom;
  }
  const generic = w.solana;
  if (generic?.isPhantom && typeof generic.connect === "function" && typeof generic.signMessage === "function") {
    return generic;
  }
  return null;
}

export function bytesToBase58(bytes: Uint8Array): string {
  const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros += 1;
  const digits = [0];
  for (let i = zeros; i < bytes.length; i += 1) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j += 1) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let out = "";
  for (let i = 0; i < zeros; i += 1) out += "1";
  for (let i = digits.length - 1; i >= 0; i -= 1) out += ALPHABET[digits[i]];
  return out;
}
