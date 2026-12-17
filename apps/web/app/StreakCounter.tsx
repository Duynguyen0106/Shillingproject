"use client";

import { useEffect, useState } from "react";
import { API_BASE } from "../lib/config";
import { authHeaders } from "../lib/session";

type StreakData = {
  currentStreak: number;
  longestStreak: number;
  lastActivityDate?: string | null;
};

export default function StreakCounter() {
  const [streak, setStreak] = useState<StreakData | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/me/streak`, { headers: authHeaders() })
      .then((r) => r.ok ? r.json() : null)
      .then(setStreak)
      .catch(() => undefined);
  }, []);

  if (!streak || streak.currentStreak === 0) return null;

  const mark = streak.currentStreak >= 30 ? "SZN" : streak.currentStreak >= 7 ? "HOT" : streak.currentStreak >= 3 ? "ON" : "DAY";

  return (
    <div className="streak-counter">
      <span className="streak-icon">{mark}</span>
      <div>
        <strong>{streak.currentStreak}-day streak</strong>
        {streak.longestStreak > streak.currentStreak && (
          <span className="muted"> · best: {streak.longestStreak}</span>
        )}
      </div>
    </div>
  );
}
