import Link from "next/link";
import BrandMark from "./BrandMark";

export default function LandingPage() {
  return (
    <div className="landing">
      <nav className="landing-nav">
        <div className="landing-nav-inner">
          <BrandMark />
          <div className="landing-nav-links">
            <Link href="/app/leaderboard">trending</Link>
            <Link href="/app/chat">room</Link>
            <Link href="/app/leaderboard" className="btn landing-nav-cta">
              see trending
            </Link>
          </div>
        </div>
      </nav>

      <div className="landing-live-rail" aria-label="Demo activity examples">
        <div className="landing-ticker-rail">
          <span>buff · sample callouts</span>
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

      <section className="landing-hero-stage landing-hero-buff" aria-label="Hero">
        <div className="landing-hero-atmosphere" aria-hidden>
          <div className="landing-grid-plane" />
        </div>
        <div className="landing-hero-mascot" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-buff.png" alt="" width={280} height={280} />
        </div>

        <div className="landing-hero-copy">
          <p className="landing-brand-hero">
            shill<span className="landing-buff-word">buff</span>
          </p>
          <h1 className="landing-h1">where raiders get buff.</h1>
          <p className="landing-subtitle">
            Top trending coins. Join a mint’s community — see X talk, chat with members, move together.
          </p>
          <div className="landing-hero-actions">
            <Link href="/app/leaderboard" className="btn landing-btn-primary">
              see trending
            </Link>
            <Link href="/app/chat" className="btn landing-btn-secondary">
              open room
            </Link>
          </div>
        </div>
      </section>

      <section className="landing-section">
        <div className="landing-section-inner">
          <p className="landing-eyebrow">the loop</p>
          <h2 className="landing-h2">trending → join → room</h2>
          <ol className="landing-loop">
            <li>
              <strong>See what’s hot</strong>
              <span>Open Home for top trending coins (Dex bootstrap today).</span>
            </li>
            <li>
              <strong>Join the mint</strong>
              <span>Each token has one community — like an X community for that CA.</span>
            </li>
            <li>
              <strong>Read & talk</strong>
              <span>Recent X posts and mentions, member chat, and clear coin info in one room.</span>
            </li>
            <li>
              <strong>Paste a CA anytime</strong>
              <span>Use the compact search in the top bar — no giant search block.</span>
            </li>
          </ol>
        </div>
      </section>

      <section className="landing-cta-section">
        <div className="landing-cta-inner">
          <p className="landing-brand-hero landing-brand-hero-sm">
            shill<span className="landing-buff-word">buff</span>
          </p>
          <h2 className="landing-cta-h2">pick a coin. join the room.</h2>
          <p className="landing-cta-sub">Trending first. Community next. Chat and X activity in one place.</p>
          <div className="landing-hero-actions">
            <Link href="/app/leaderboard" className="btn landing-btn-primary">
              see trending
            </Link>
            <Link href="/app/onboarding" className="btn landing-btn-secondary">
              enter onboarding
            </Link>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <BrandMark href="/" />
          <div className="landing-footer-links">
            <Link href="/app/leaderboard">home</Link>
            <Link href="/app/chat">room</Link>
            <Link href="/app/me">me</Link>
          </div>
          <div className="landing-footer-copy">© 2026 ShillBuff. Buff the raid. DYOR. Not financial advice.</div>
        </div>
      </footer>
    </div>
  );
}
