"use client";

import { useState, useEffect, useCallback } from "react";
import { API_BASE } from "../../../../lib/config";
import { authHeaders } from "../../../../lib/session";
import { getStoredCommunityId } from "../../../../lib/community";
import ConnectToContinue from "../../../ConnectToContinue";

interface KOL {
  id: string;
  handle: string;
  displayName: string | null;
  followers: number | null;
  verified: boolean;
  lastFetchedAt: string | null;
}

type ManagePayload = {
  bookmarks?: KOL[];
  globalKols?: KOL[];
  note?: string;
};

export default function KolManagerPage() {
  const [bookmarks, setBookmarks] = useState<KOL[]>([]);
  const [globalKols, setGlobalKols] = useState<KOL[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [newHandle, setNewHandle] = useState("");
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const communityId = getStoredCommunityId();

  const load = useCallback(() => {
    if (!communityId) { setLoading(false); return; }
    fetch(`${API_BASE}/communities/${communityId}/kols/manage`, { headers: authHeaders() })
      .then(async (r) => {
        if (!r.ok) return null;
        return r.json() as Promise<ManagePayload | KOL[]>;
      })
      .then((d) => {
        if (!d) return;
        if (Array.isArray(d)) {
          setBookmarks(d);
          return;
        }
        setBookmarks(Array.isArray(d.bookmarks) ? d.bookmarks : []);
        setGlobalKols(Array.isArray(d.globalKols) ? d.globalKols : []);
        setNote(d.note || null);
      })
      .finally(() => setLoading(false));
  }, [communityId]);

  useEffect(() => { load(); }, [load]);

  const add = async () => {
    if (!newHandle) return;
    setAdding(true); setMsg(null);
    const res = await fetch(`${API_BASE}/communities/${communityId}/kols/manage`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ handle: newHandle, displayName: newName || undefined })
    });
    if (res.ok) {
      setMsg("Bookmark added — use it to filter the feed. Live detection still uses the global top 100.");
      setNewHandle(""); setNewName("");
      load();
    } else {
      const e = await res.json().catch(() => ({}));
      setMsg(e.error || "Failed");
    }
    setAdding(false);
  };

  const remove = async (handle: string) => {
    await fetch(`${API_BASE}/communities/${communityId}/kols/manage/${handle}`, {
      method: "DELETE", headers: authHeaders()
    });
    setBookmarks((k) => k.filter((x) => x.handle !== handle));
  };

  return (
    <ConnectToContinue
      title="KOL Manager"
      kicker="Live detection"
      description="The raid feed auto-polls a curated top 100 crypto KOLs globally. Share any other X post from the feed page. Community bookmarks below are filter-only — they are not live-polled."
      gateDescription="Connect wallet to view the global KOL list and community bookmarks."
      backHref="/app/admin/dashboard"
      backLabel="← Back to admin"
    >
      {loading && <p className="muted">Loading…</p>}
      {note && <p className="muted">{note}</p>}

      <div className="card" style={{ marginTop: "1rem" }}>
        <h2>Global top 100 (read-only)</h2>
        <p className="muted" style={{ fontSize: "0.85rem" }}>
          Edit <code>apps/api/data/top-crypto-kols.json</code> and reseed to change this set.
        </p>
        {!loading && globalKols.length === 0 && (
          <p className="muted">No global KOLs seeded yet.</p>
        )}
        <div className="kol-grid" style={{ marginTop: "0.75rem" }}>
          {globalKols.map((kol) => (
            <div key={kol.id} className="kol-card">
              <span>
                <strong>@{kol.handle}</strong>
                {kol.verified && <span className="badge ok">Verified</span>}
                <small>
                  {kol.displayName ? `${kol.displayName} · ` : ""}
                  {kol.followers != null ? `${kol.followers.toLocaleString()} followers` : "followers pending"}
                </small>
              </span>
            </div>
          ))}
        </div>
      </div>

      <h2 style={{ marginTop: "1.5rem" }}>Community bookmarks</h2>
      <p className="muted">Optional filters for this mint — not polled live. Prefer sharing an X URL on the feed.</p>
      {!loading && bookmarks.length === 0 && (
        <div className="card"><p className="muted">No community bookmarks yet.</p></div>
      )}

      {bookmarks.map((kol) => (
        <div key={kol.id} className="card kol-card">
          <div className="kol-header">
            <div>
              <span className="kol-handle">@{kol.handle}</span>
              {kol.displayName && <span className="muted"> · {kol.displayName}</span>}
              {kol.verified && <span className="badge" style={{ marginLeft: "0.4rem" }}>✓</span>}
            </div>
            <button className="btn" style={{ background: "#450a0a", fontSize: "0.75rem", padding: "0.2rem 0.6rem" }} onClick={() => remove(kol.handle)}>Remove</button>
          </div>
          {kol.followers != null && <p className="muted" style={{ fontSize: "0.8rem" }}>{kol.followers.toLocaleString()} followers</p>}
          {kol.lastFetchedAt && <p className="muted" style={{ fontSize: "0.75rem" }}>Last checked: {new Date(kol.lastFetchedAt).toLocaleString()}</p>}
        </div>
      ))}

      <div className="card" style={{ marginTop: "1.5rem" }}>
        <h2>Add bookmark</h2>
        <div className="form-group">
          <label>X handle (without @)</label>
          <input className="input" value={newHandle} onChange={(e) => setNewHandle(e.target.value)} placeholder="elonmusk" />
        </div>
        <div className="form-group">
          <label>Display name (optional)</label>
          <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Elon Musk" />
        </div>
        <button className="btn" onClick={add} disabled={adding}>Add bookmark</button>
        {msg && <p className="muted" style={{ marginTop: "0.5rem" }}>{msg}</p>}
      </div>
    </ConnectToContinue>
  );
}
