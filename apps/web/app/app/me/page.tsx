"use client";

import ConnectWalletButton from "../../ConnectWalletButton";
import CopyLink from "../../CopyLink";
import FocusRaidCard from "../../FocusRaidCard";
import LinkXHandle from "../../LinkXHandle";
import StreakCounter from "../../StreakCounter";
import AchievementBadges, { useAchievements } from "../../AchievementBadges";
import ProofJobStatus from "../../ProofJobStatus";
import RedeemPoints from "../../RedeemPoints";
import BotIntegrationCard from "../../BotIntegrationCard";
import Link from "next/link";
import { useContributorProfile } from "../../../lib/useContributorProfile";
import { getStoredDisplayName, shortAddress } from "../../../lib/session";
import { roomEnterHref } from "../../../lib/community";
import { useOpsAccess } from "../../../lib/useOpsAccess";
import { saveDisplayName } from "../../JoinNameCard";
import { useEffect, useState } from "react";
import { ME_SHORTCUTS } from "../../../lib/navConfig";

function MeShortcuts() {
  return (
    <nav className="me-shortcuts" aria-label="Account shortcuts">
      {ME_SHORTCUTS.map((link) => (
        <Link key={link.href} href={link.href} className="me-shortcut">
          <strong>{link.label}</strong>
          {link.hint ? <span className="muted">{link.hint}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

function DisplayNameEditor({
  current,
  onSaved
}: {
  current?: string | null;
  onSaved: () => void;
}) {
  const [name, setName] = useState(current && current.toLowerCase() !== "raider" ? current : getStoredDisplayName(""));
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (current && current.toLowerCase() !== "raider") setName(current);
  }, [current]);

  async function save() {
    setBusy(true);
    const result = await saveDisplayName(name);
    setBusy(false);
    if (!result.ok) {
      setStatus(result.error);
      return;
    }
    setStatus("Name saved.");
    onSaved();
  }

  return (
    <div className="card join-name-card">
      <h2>Room name</h2>
      <label>
        Display name
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={32} />
      </label>
      <button type="button" className="btn" disabled={busy} onClick={() => void save()}>
        {busy ? "Saving…" : "Save name"}
      </button>
      {status ? <p className="muted">{status}</p> : null}
    </div>
  );
}

export default function MyOpsPage() {
  const { profile, rooms, communityId, loading, error, connected, wallet, label, reload, selectRoom } = useContributorProfile();
  const achievements = useAchievements();
  const { showOps } = useOpsAccess();
  const roomHref = roomEnterHref(communityId);
  const activeRoom = rooms.find((room) => room.id === communityId) ?? null;
  const canSetUpBots = showOps || activeRoom?.role === "lead";

  if (!connected) {
    return (
      <main className="container">
        <header className="page-header">
          <div className="kicker">your legend</div>
          <h1>my ops</h1>
        </header>
        <div className="card connect-gate connect-gate-inline">
          <p className="muted connect-gate-desc">Connect a wallet to see claims, submissions, and points.</p>
          <ConnectWalletButton />
        </div>
        <MeShortcuts />
      </main>
    );
  }

  return (
    <main className="container">
      <header className="page-header">
        <div className="kicker">your legend</div>
        <h1>my ops</h1>
        <p className="muted">
          {label ? `${label} · ` : ""}
          {wallet ? shortAddress(wallet) : ""}
          {profile?.displayName ? ` · ${profile.displayName}` : ""}
        </p>
      </header>
      {loading && !profile && <p className="muted">Loading your ops...</p>}
      {error && (
        <div className="card" role="alert">
          <p className="muted">{error}</p>
          <button type="button" className="btn secondary" onClick={() => void reload()}>
            Retry
          </button>
        </div>
      )}
      {rooms.length > 0 && (
        <div className="card me-room-switch">
          <div className="kicker">Room</div>
          <p className="muted">
            Points, rank, claims, and proofs below are for {activeRoom ? `$${activeRoom.ticker}` : "this room"}.
          </p>
          {rooms.length > 1 ? (
            <label>
              Showing
              <select
                value={communityId}
                onChange={(event) => {
                  const next = rooms.find((room) => room.id === event.target.value);
                  if (next) selectRoom(next);
                }}
              >
                {rooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    ${room.ticker} · {room.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      )}
      {!loading && !error && rooms.length === 0 && (
        <div className="card">
          <p className="muted">Join a coin room to see points, claims, and proofs for that mint.</p>
          <Link href="/app/leaderboard">Find a coin</Link>
        </div>
      )}
      {profile?.focus && <FocusRaidCard focus={profile.focus} compact />}
      <StreakCounter />
      <AchievementBadges earned={achievements} />
      {communityId ? <ProofJobStatus communityId={communityId} /> : null}
      <DisplayNameEditor current={profile?.displayName} onSaved={reload} />
      <LinkXHandle
        xHandle={profile?.xHandle}
        xVerified={profile?.xVerified}
        xVerifyToken={profile?.xVerifyToken}
        onUpdated={reload}
      />
      {profile?.nextPlay && (
        <div className="card next-play">
          <div className="kicker">Your next play</div>
          <h2>{profile.nextPlay.taskTitle}</h2>
          <p className="muted">{profile.nextPlay.missionTitle}</p>
          <Link href={`/app/missions/${profile.nextPlay.missionId}`}>Open this play</Link>
        </div>
      )}
      {communityId ? <div className="stats">
        <div className="stat">
          <span className="muted">Points</span>
          <strong>{profile?.points ?? 0}</strong>
          {typeof profile?.pointsAvailable === "number" && profile.pointsAvailable !== profile.points ? (
            <span className="muted">{profile.pointsAvailable} redeemable</span>
          ) : null}
        </div>
        <div className="stat">
          <span className="muted">Rank</span>
          <strong>{profile?.rank ? `#${profile.rank}` : "Unranked"}</strong>
        </div>
        <div className="stat">
          <span className="muted">Claims</span>
          <strong>{profile?.claims.length ?? 0}</strong>
        </div>
        <div className="stat">
          <span className="muted">Proofs</span>
          <strong>{profile?.submissions.length ?? 0}</strong>
        </div>
        <div className="stat">
          <span className="muted">Clicks</span>
          <strong>{profile?.clicks ?? 0}</strong>
        </div>
      </div> : null}
      {communityId ? (
        <p className="muted">Unique clicks on your personal CTA award 1 pt, or 2 pts on HIGH missions. Each link can earn up to 25 points a day.</p>
      ) : null}
      <p>
        <Link href="/app/leaderboard">Open board</Link>
      </p>
      {communityId ? <>
      <h2>Claimed missions</h2>
      {(profile?.claims.length ?? 0) === 0 && (
        <div className="card">
          <p className="muted">No claims yet.</p>
          <Link href={roomHref}>Open room → Shill track</Link>
        </div>
      )}
      {profile?.claims.map((claim) => {
        const link = profile.links?.find((item) => item.missionId === claim.missionId);
        return (
          <div key={claim.missionId} className="card">
            <h3>{claim.title}</h3>
            <div className="row">
              <span className={`badge ${claim.priority === "HIGH" ? "high" : ""}`}>{claim.priority}</span>
              <span>Status: {claim.status}</span>
              <Link href={`/app/missions/${claim.missionId}`}>Open mission</Link>
            </div>
            {link && <CopyLink code={link.code} clicks={link.clicks} />}
          </div>
        );
      })}
      <h2>Tracked CTAs</h2>
      {(profile?.links?.length ?? 0) === 0 && (
        <div className="card">
          <p className="muted">Claim a mission to get a unique short link. Clicks on that link count as your impact.</p>
        </div>
      )}
      {profile?.links?.map((link) => (
        <div key={link.code} className="card">
          <strong>{link.missionTitle || "Tracked link"}</strong>
          <CopyLink code={link.code} clicks={link.clicks} />
        </div>
      ))}
      <h2>Scored submissions</h2>
      {(profile?.submissions.length ?? 0) === 0 && (
        <div className="card">
          <p className="muted">Submit proof on a claimed mission to earn points.</p>
        </div>
      )}
      {profile?.submissions.map((submission) => (
        <div key={submission.id} className="card">
          <strong>{submission.taskTitle}</strong>
          <p className="muted">{submission.missionTitle}</p>
          <div className="row">
            <span>{submission.pointsAwarded} pts</span>
            {submission.isVerified && <span className="badge">Verified</span>}
            <a href={submission.proofUrl} target="_blank" rel="noreferrer">Proof</a>
            <Link href={`/app/missions/${submission.missionId}`}>Mission</Link>
          </div>
        </div>
      ))}
      {communityId ? <RedeemPoints communityId={communityId} /> : null}
      {communityId ? <BotIntegrationCard communityId={communityId} showSetup={canSetUpBots} /> : null}
      <MeShortcuts />
      <h2>Shill history</h2>
      {(profile?.shills?.length ?? 0) === 0 && (
        <div className="card">
          <p className="muted">No shills yet. Raid from the room and track them there.</p>
          <Link href={roomHref} className="btn">
            Open room
          </Link>
        </div>
      )}
      {profile?.shills?.map((shill) => (
        <div key={shill.id} className="card">
          <div className="row">
            {shill.reshill && <span className="badge">Reshill</span>}
            <strong>@{shill.post?.authorHandle ?? "post"}</strong>
          </div>
          {shill.post?.text && <p className="muted">{shill.post.text.slice(0, 160)}</p>}
          {shill.post?.url && <a href={shill.post.url} target="_blank" rel="noreferrer">Open post</a>}
        </div>
      ))}
      </> : null}
    </main>
  );
}
