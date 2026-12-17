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
    hint: "Extension or Phantom in-app browser",
    rdnsHints: ["app.phantom"],
    nameHints: ["phantom"],
    installUrl: "https://phantom.app/download",
    // Explorer id exists, but Phantom WC is Solana-only — do not use for EVM SIWE.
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
