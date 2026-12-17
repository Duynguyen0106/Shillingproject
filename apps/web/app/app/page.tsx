import Link from "next/link";
import ActivityFeed from "../ActivityFeed";
import AnnouncementBanner from "../AnnouncementBanner";
import FocusRaidCard from "../FocusRaidCard";
import TokenPriceCard from "../TokenPriceCard";
import { getRequestCommunityId } from "../../lib/communityServer";
import { apiGetSafe } from "../../lib/api";
import { formatRemaining } from "../../lib/missionTime";
import type { FocusRaid } from "../../lib/shillAction";

type Mission = {
  id: string;
  title: string;
  description: string;
  priority: string;
  urgency: number;
  status: string;
  claimsCount?: number;
  checkInCount?: number;
  remainingMs?: number | null;
  shortLinks?: { code: string; clicks?: number }[];
};

export default async function MissionBoardPage() {
  const communityId = getRequestCommunityId();
  const [missions, community] = await Promise.all([
    apiGetSafe<Mission[]>(`/communities/${communityId}/missions?status=active`, []),
    apiGetSafe<{ focus?: FocusRaid | null; ticker?: string; contractAddress?: string; chainId?: string; dexUrl?: string }>(`/communities/${communityId}`, { focus: null })
  ]);
  const sorted = [...missions].sort((a, b) => b.urgency - a.urgency);
  return (
    <main className="container">
      <header className="page-header">
        <div className="kicker">scored plays</div>
        <h1>mission board</h1>
        <p className="muted page-lead">
          Focus raids start in the <Link href="/app/feed">live feed</Link>. This board is where claims and points settle.
        </p>
      </header>
      {community.focus && <FocusRaidCard focus={community.focus} />}
      <TokenPriceCard
        contractAddress={community.contractAddress}
        chainId={community.chainId}
        ticker={community.ticker || "TOKEN"}
        dexUrl={community.dexUrl}
      />
      <AnnouncementBanner communityId={communityId} />
      {sorted.length === 0 && (
        <div className="card">
          <p>No community bound yet, so a daily pulse could not be created. Bind a mint first, then ingest a signal to overlay a raid.</p>
          <Link href="/">Find a contract</Link>
        </div>
      )}
      <div className="feed-stream">
        {sorted.map((m) => (
          <article key={m.id} className="feed-callout">
            <div className="feed-callout-top">
              <span className={`badge ${m.priority === "HIGH" ? "high" : ""}`}>{m.priority}</span>
              <strong>{m.title.replace(/^pulse:[^\s]+/i, "Daily pulse").replace(/:\d{4}-\d{2}-\d{2}$/, "")}</strong>
              <span className={`callout-pnl ${m.priority === "HIGH" ? "live" : "flat"}`}>
                {typeof m.remainingMs === "number" ? formatRemaining(m.remainingMs) : m.status}
              </span>
            </div>
            <p className="feed-callout-body muted">{m.description}</p>
            <div className="feed-callout-meta">
              <span>urgency {m.urgency}</span>
              <span>{m.claimsCount ?? 0} claims</span>
              {typeof m.checkInCount === "number" && <span>{m.checkInCount} in</span>}
              {typeof m.shortLinks?.[0]?.clicks === "number" && <span>{m.shortLinks[0].clicks} clicks</span>}
            </div>
            <div className="row">
              <Link className={`btn${m.priority === "HIGH" ? "" : " secondary"}`} href={`/app/missions/${m.id}`}>
                Open mission
              </Link>
            </div>
          </article>
        ))}
      </div>
      <ActivityFeed communityId={communityId} />
    </main>
  );
}
