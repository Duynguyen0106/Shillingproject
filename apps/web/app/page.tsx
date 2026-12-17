import Link from "next/link";
import ContractSearch from "./ContractSearch";

export default function LandingPage() {
  return (
    <div className="landing">
      <nav className="landing-nav">
        <div className="landing-nav-inner">
          <Link href="/" className="brand-mark" aria-label="ShillOps home">
            <span className="brand-mark-glyph" aria-hidden />
            <span className="brand-mark-text">
              shill<span className="brand-mark-accent">ops</span>
            </span>
          </Link>
          <div className="landing-nav-links">
            <Link href="/app/leaderboard">legends</Link>
            <Link href="/app/feed">live feed</Link>
            <Link href="/app" className="btn landing-nav-cta">
              enter raid
            </Link>
          </div>
        </div>
      </nav>

      <div className="landing-live-rail" aria-label="Demo activity examples">
        <div className="landing-ticker-rail">
          <span>demo · sample callouts</span>
          <span>$PEPE · focus raid live</span>
          <span>+240 pts · @raider</span>
          <span>whale buy · reply thread</span>
          <span>$WIF · 89 proved</span>
          <span>streak ×5 · rank #12</span>
          <span>$BONK · call everyone here</span>
          <span>$PEPE · focus raid live</span>
          <span>+240 pts · @raider</span>
          <span>whale buy · reply thread</span>
          <span>$WIF · 89 proved</span>
        </div>
      </div>

      <section className="landing-hero-stage" aria-label="Hero">
        <div className="landing-hero-atmosphere" aria-hidden>
          <div className="landing-grid-plane" />
        </div>

        <div className="landing-hero-copy">
          <p className="landing-brand-hero">shillops</p>
          <h1 className="landing-h1">where raiders become legends.</h1>
          <p className="landing-subtitle">
            Live KOL signals. One focus tweet. Points that redeem when on-chain claims are configured.
          </p>
          <div className="landing-hero-actions">
            <Link href="/app/onboarding" className="btn landing-btn-primary">
              start shilling
            </Link>
            <Link href="/app/feed" className="btn landing-btn-secondary">
              open live feed
            </Link>
          </div>
        </div>
      </section>

      <section className="landing-section">
        <div className="landing-section-inner">
          <p className="landing-eyebrow">the loop</p>
          <h2 className="landing-h2">signal → focus → prove → climb</h2>
          <ol className="landing-loop">
            <li>
              <strong>Join a mint</strong>
              <span>Connect with SIWE and bind a community ticker.</span>
            </li>
            <li>
              <strong>Ride the feed</strong>
              <span>KOL posts land live. Leads lock one focus raid.</span>
            </li>
            <li>
              <strong>Prove the reply</strong>
              <span>Paste your X status URL. Auto-score runs when X linking is verified on this deploy.</span>
            </li>
            <li>
              <strong>Become a legend</strong>
              <span>Points, streaks, seasons — redeem when the claim signer is live.</span>
            </li>
          </ol>
        </div>
      </section>

      <section className="landing-section landing-section-alt">
        <div className="landing-section-inner landing-split">
          <div>
            <p className="landing-eyebrow">social-first raids</p>
            <h2 className="landing-h2">never miss the call</h2>
            <p className="landing-body">
              A pump-style live stream of callouts, with fomo-grade legend boards. One composition
              for the room: everyone on the same tweet until the lead moves focus.
            </p>
          </div>
          <ul className="landing-callout-preview" aria-hidden>
            <li className="landing-callout-row">
              <span className="callout-handle">@cz_binance</span>
              <span className="callout-text">Whale buy narrative — reply here only</span>
              <span className="callout-pnl up">+120</span>
            </li>
            <li className="landing-callout-row">
              <span className="callout-handle">@elonmusk</span>
              <span className="callout-text">Focus raid · 142 raiders · 12m left</span>
              <span className="callout-pnl live">LIVE</span>
            </li>
            <li className="landing-callout-row">
              <span className="callout-handle">you</span>
              <span className="callout-text">Proof scored · streak day 5</span>
              <span className="callout-pnl up">+240</span>
            </li>
          </ul>
        </div>
      </section>

      <section className="landing-section">
        <div className="landing-section-inner landing-search-section">
          <p className="landing-eyebrow">find your mint</p>
          <h2 className="landing-h2">paste a contract</h2>
          <p className="landing-body" style={{ textAlign: "center", maxWidth: 440, margin: "0 auto 1.25rem" }}>
            DexScreener URL or CA binds you to that community.
          </p>
          <div className="landing-search-wrap">
            <ContractSearch />
          </div>
        </div>
      </section>

      <section className="landing-cta-section">
        <div className="landing-cta-inner">
          <p className="landing-brand-hero landing-brand-hero-sm">shillops</p>
          <h2 className="landing-cta-h2">make your name on the raid.</h2>
          <p className="landing-cta-sub">Connect a wallet, verify X, and climb the board with every proved shill.</p>
          <div className="landing-hero-actions">
            <Link href="/app/onboarding" className="btn landing-btn-primary">
              enter onboarding
            </Link>
            <Link href="/app/leaderboard" className="btn landing-btn-secondary">
              view legends
            </Link>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <span className="brand-mark">
            <span className="brand-mark-glyph" aria-hidden />
            <span className="brand-mark-text">
              shill<span className="brand-mark-accent">ops</span>
            </span>
          </span>
          <div className="landing-footer-links">
            <Link href="/app/feed">feed</Link>
            <Link href="/app/leaderboard">legends</Link>
            <Link href="/app">missions</Link>
            <Link href="/app/me">my ops</Link>
          </div>
          <div className="landing-footer-copy">© 2026 ShillOps. DYOR. Not financial advice.</div>
        </div>
      </footer>
    </div>
  );
}
