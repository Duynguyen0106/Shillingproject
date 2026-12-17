"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

/** Find is demoted — redirect to Home (trending). CA search lives in the header. */
export default function DiscoverPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/app/leaderboard");
  }, [router]);

  return (
    <main className="container">
      <header className="page-header">
        <div className="kicker">moved</div>
        <h1>Trending is Home</h1>
        <p className="muted page-lead">
          Coin search is the compact “Paste CA” control in the top bar. Redirecting to trending…
        </p>
      </header>
      <Link className="btn" href="/app/leaderboard">
        Open Home →
      </Link>
    </main>
  );
}
