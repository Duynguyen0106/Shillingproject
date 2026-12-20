"use client";

import { FormEvent, useEffect, useState } from "react";
import { API_BASE } from "../lib/config";
import { authHeaders } from "../lib/session";

type ReportRow = {
  id: string;
  reason: string;
  messageId: string;
  body: string;
  author?: { wallet?: string; displayName?: string | null } | null;
};

export default function RoomLeadTools({
  communityId,
  pinMissionId,
  talkTrack,
  xCommunityUrl,
  openReports,
  onStatus,
  onSaved
}: {
  communityId: string;
  pinMissionId?: string | null;
  talkTrack?: string | null;
  xCommunityUrl?: string | null;
  openReports?: number;
  onStatus: (message: string) => void;
  onSaved: () => void;
}) {
  const [pin, setPin] = useState(talkTrack || "");
  const [xUrl, setXUrl] = useState(xCommunityUrl || "");
  const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState<ReportRow[]>([]);

  useEffect(() => {
    setPin(talkTrack || "");
  }, [talkTrack]);

  useEffect(() => {
    setXUrl(xCommunityUrl || "");
  }, [xCommunityUrl]);

  useEffect(() => {
    if (!openReports) {
      setReports([]);
      return;
    }
    fetch(`${API_BASE}/communities/${communityId}/chat/reports`, {
      headers: authHeaders(),
      cache: "no-store"
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { reports?: ReportRow[] } | null) => {
        if (body?.reports) setReports(body.reports);
      })
      .catch(() => undefined);
  }, [communityId, openReports]);

  async function savePin(event: FormEvent) {
    event.preventDefault();
    if (!pinMissionId || !pin.trim()) return;
    setBusy(true);
    const res = await fetch(`${API_BASE}/missions/${pinMissionId}/pin`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ body: pin.trim() })
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      onStatus(body.error || "Could not save the talk track.");
      return;
    }
    onStatus("Talk track saved.");
    onSaved();
  }

  async function saveX(event: FormEvent) {
    event.preventDefault();
    if (!xUrl.trim()) return;
    setBusy(true);
    const res = await fetch(`${API_BASE}/communities/${communityId}/x-community`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ url: xUrl.trim() })
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      onStatus(body.error || "Could not link the X Community.");
      return;
    }
    onStatus("X Community linked.");
    onSaved();
  }

  async function deleteReported(messageId: string) {
    setBusy(true);
    const res = await fetch(`${API_BASE}/communities/${communityId}/chat/${messageId}`, {
      method: "DELETE",
      headers: authHeaders()
    });
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      onStatus(body.error || "Could not delete that message.");
      return;
    }
    setReports((current) => current.filter((row) => row.messageId !== messageId));
    onSaved();
  }

  return (
    <details className="card room-lead-tools" aria-label="Lead tools">
      <summary>
        Lead tools
        {openReports ? <span className="muted"> · {openReports} report{openReports === 1 ? "" : "s"}</span> : null}
      </summary>
      <div className="room-lead-tools-body">
        {pinMissionId ? (
          <form className="room-note-form" onSubmit={(event) => void savePin(event)}>
            <label>
              Talk track
              <input
                className="input"
                value={pin}
                maxLength={280}
                onChange={(event) => setPin(event.target.value)}
                placeholder="One line the room should reply with"
              />
            </label>
            <button className="btn secondary btn-compact" type="submit" disabled={busy || !pin.trim()}>
              Save talk track
            </button>
          </form>
        ) : (
          <p className="muted">Start a raid to pin a talk track.</p>
        )}

        <form className="room-note-form" onSubmit={(event) => void saveX(event)}>
          <label>
            X Community URL
            <input
              className="input"
              value={xUrl}
              onChange={(event) => setXUrl(event.target.value)}
              placeholder="https://x.com/i/communities/…"
            />
          </label>
          <button className="btn secondary btn-compact" type="submit" disabled={busy || !xUrl.trim()}>
            {xCommunityUrl ? "Update X Community" : "Link X Community"}
          </button>
        </form>

        {xCommunityUrl ? (
          <p>
            <a href={xCommunityUrl} target="_blank" rel="noreferrer">
              Open X Community
            </a>
          </p>
        ) : null}

        {reports.length > 0 ? (
          <div className="room-report-list">
            <strong>Reports</strong>
            {reports.map((report) => (
              <article key={report.id} className="room-report-row">
                <p>{report.body}</p>
                <p className="muted">{report.reason}</p>
                <button
                  type="button"
                  className="btn secondary btn-compact"
                  disabled={busy}
                  onClick={() => void deleteReported(report.messageId)}
                >
                  Delete message
                </button>
              </article>
            ))}
          </div>
        ) : null}
      </div>
    </details>
  );
}
