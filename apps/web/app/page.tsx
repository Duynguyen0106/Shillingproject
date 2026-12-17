import Link from "next/link";
import ContractSearch from "./ContractSearch";

export default function LandingPage() {
  return (
    <div className="landing">

      {/* ── NAV ── */}
      <nav className="landing-nav">
        <div className="landing-nav-inner">
          <span className="landing-logo">
            <span className="landing-logo-icon">⚡</span>
            Shill<span className="landing-logo-accent">Ops</span>
          </span>
          <div className="landing-nav-links">
            <Link href="/app/leaderboard">Communities</Link>
            <Link href="/app/feed">Raid Feed</Link>
            <Link href="/app">Missions</Link>
            <Link href="/app/me">My Ops</Link>
            <Link href="/app" className="btn landing-nav-cta">Launch App</Link>
          </div>
        </div>
      </nav>

      {/* ── HERO ── */}
      <section className="landing-hero">
        <div className="landing-hero-inner">
          <div className="landing-kicker">Memecoin Alpha Infrastructure</div>
          <h1 className="landing-h1">
            Coordinate raids.<br />
            Earn points.<br />
            <span className="landing-h1-accent">Redeem your coin.</span>
          </h1>
          <p className="landing-subtitle">
            ShillOps turns on-chain signals — whale buys, KOL posts, ticker spikes — into
            structured shill missions. Connect your wallet, verify your X, and raid coordinated
            with your community in real time.
          </p>
          <div className="landing-hero-actions">
            <Link href="/app/leaderboard" className="btn landing-btn-primary">Browse Communities →</Link>
            <Link href="/app/feed" className="btn landing-btn-secondary">Open Raid Feed</Link>
            <Link href="/app/onboarding" className="btn landing-btn-secondary">Get Started</Link>
          </div>
          <div className="landing-hero-stats">
            <div className="landing-stat">
              <span className="landing-stat-num">Real-time</span>
              <span className="landing-stat-label">Live scoreboard</span>
            </div>
            <div className="landing-stat-divider" />
            <div className="landing-stat">
              <span className="landing-stat-num">Auto-score</span>
              <span className="landing-stat-label">X reply detection</span>
            </div>
            <div className="landing-stat-divider" />
            <div className="landing-stat">
              <span className="landing-stat-num">Points → Coin</span>
              <span className="landing-stat-label">Token redemption</span>
            </div>
          </div>
        </div>

        {/* Decorative graphic */}
        <div className="landing-hero-visual" aria-hidden>
          <div className="lhv-card lhv-card-1">
            <div className="lhv-row">
              <span className="lhv-dot green" />
              <span className="lhv-label">FOCUS RAID LIVE</span>
            </div>
            <div className="lhv-post">🐋 Whale buy detected — $PEPE</div>
            <div className="lhv-meta">142 raiders · 89 proved · 12 min left</div>
          </div>
          <div className="lhv-card lhv-card-2">
            <div className="lhv-row">
              <span className="lhv-dot orange" />
              <span className="lhv-label">MISSION ACTIVE</span>
            </div>
            <div className="lhv-post">Reply the whale buy narrative</div>
            <div className="lhv-progress">
              <div className="lhv-bar" style={{ width: "68%" }} />
            </div>
            <div className="lhv-meta">68 / 100 shills</div>
          </div>
          <div className="lhv-card lhv-card-3">
            <div className="lhv-row">
              <span className="lhv-dot blue" />
              <span className="lhv-label">YOU EARNED</span>
            </div>
            <div className="lhv-points">+240 pts</div>
            <div className="lhv-meta">Streak: 🔥 5 days · Rank #12</div>
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS ── */}
      <section className="landing-section">
        <div className="landing-section-inner">
          <div className="landing-section-label">How it works</div>
          <h2 className="landing-h2">Signal → Mission → Shill → Points</h2>
          <div className="landing-steps">
            {[
              {
                num: "01",
                title: "Join a community",
                body: "Connect your wallet with SIWE, pick a community (or create one from a token), and land on the mission board."
              },
              {
                num: "02",
                title: "Mission spawned",
                body: "Leads and signals create timed missions: reply the narrative, quote-tweet a KOL post, shill the CA. Claim your slot."
              },
              {
                num: "03",
                title: "Focus raid called",
                body: "The CTO lead can call a focus raid — concentrating replies under a single high-value tweet for coordinated social proof."
              },
              {
                num: "04",
                title: "Submit proof",
                body: "Paste your X reply URL or link your X account for auto-detection when an X API key is configured. Leads can approve pending proofs."
              },
              {
                num: "05",
                title: "Points & leaderboard",
                body: "Verified shills earn points. Track your rank, streak, and badges on the live scoreboard."
              },
              {
                num: "06",
                title: "Redeem your coin",
                body: "When on-chain redemption is configured, points convert to the community coin. Until then, points stay on the leaderboard."
              }
            ].map((step) => (
              <div key={step.num} className="landing-step">
                <div className="landing-step-num">{step.num}</div>
                <div>
                  <div className="landing-step-title">{step.title}</div>
                  <div className="landing-step-body">{step.body}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FEATURES ── */}
      <section className="landing-section landing-section-alt">
        <div className="landing-section-inner">
          <div className="landing-section-label">Features</div>
          <h2 className="landing-h2">Everything your raid needs</h2>
          <div className="landing-features">
            {[
              { icon: "🎯", title: "Focus Raid Scoreboard", body: "Live counter of raiders, proofs, and time remaining for every active focus raid." },
              { icon: "🔗", title: "X Account Linking", body: "Link your X handle. With an X API key configured, replies can be auto-detected; otherwise paste proof URLs." },
              { icon: "📡", title: "Live SSE Feed", body: "Server-sent events push new KOL posts, shill activity, and focus changes to your browser instantly." },
              { icon: "🏆", title: "Streak & Achievements", body: "Daily streak tracking, milestone badges, and a community leaderboard to keep raiders engaged." },
              { icon: "📢", title: "Community Announcements", body: "CTO leads can post pinned announcements visible to all community members on the mission board." },
              { icon: "🛡️", title: "SIWE Auth + EIP-6963", body: "Sign-In With Ethereum via any wallet (MetaMask, Phantom, Coinbase Wallet) using the EIP-6963 multi-wallet standard." },
              { icon: "💰", title: "Token Redemption", body: "Optional on-chain redeem when CLAIM_SIGNER_KEY and the redeemer contract are configured." },
              { icon: "📊", title: "Attribution Tracking", body: "Every shill link is tracked. See exactly how many clicks your personal CTA generated for the community." },
              { icon: "⚡", title: "Missions & Signals", body: "Create missions from the builder, or ingest signals via the admin API when a shared secret is set." }
            ].map((f) => (
              <div key={f.title} className="landing-feature">
                <div className="landing-feature-icon">{f.icon}</div>
                <div className="landing-feature-title">{f.title}</div>
                <div className="landing-feature-body">{f.body}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FIND YOUR COMMUNITY ── */}
      <section className="landing-section">
        <div className="landing-section-inner landing-search-section">
          <div className="landing-section-label">Find your mint</div>
          <h2 className="landing-h2">Search by contract or ticker</h2>
          <p className="landing-subtitle" style={{ maxWidth: 480, textAlign: "center" }}>
            Enter a DexScreener contract address, paste the URL, or search by ticker to join the community bound to that mint.
          </p>
          <div className="landing-search-wrap">
            <ContractSearch />
          </div>
        </div>
      </section>

      {/* ── CTA BOTTOM ── */}
      <section className="landing-cta-section">
        <div className="landing-cta-inner">
          <h2 className="landing-cta-h2">Ready to raid?</h2>
          <p className="landing-cta-sub">Connect your wallet, verify your X account, and start earning points on every shill.</p>
          <div className="landing-hero-actions">
            <Link href="/app/onboarding" className="btn landing-btn-primary">Start Onboarding →</Link>
            <Link href="/app/feed" className="btn landing-btn-secondary">Open Raid Feed</Link>
          </div>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <span className="landing-logo">
            <span className="landing-logo-icon">⚡</span>
            Shill<span className="landing-logo-accent">Ops</span>
          </span>
          <div className="landing-footer-links">
            <Link href="/app/leaderboard">Communities</Link>
            <Link href="/app/feed">Raid Feed</Link>
            <Link href="/app">Missions</Link>
            <Link href="/app/leaderboard">Leaderboard</Link>
            <Link href="/app/me">My Ops</Link>
          </div>
          <div className="landing-footer-copy">© 2026 ShillOps. DYOR. Not financial advice.</div>
        </div>
      </footer>
    </div>
  );
}
