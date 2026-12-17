import { createHmac } from "crypto";
import { describe, expect, it, vi } from "vitest";
import {
  extractRadarCandidates,
  ingestRadarPost,
  normalizeTwittrTweet,
  normalizeWeirXPost,
  verifyRadarHmac,
  verifyTwittrApiSignature,
  verifyWeirSignature
} from "./xradar";

const SECRET = "whsec_testsecret0123456789abcdef0123456789abcdef";

function signTwittr(raw: Buffer, secret = SECRET, t = Math.floor(Date.now() / 1000)) {
  const v1 = createHmac("sha256", secret)
    .update(`${t}.`)
    .update(raw)
    .digest("hex");
  return { header: `t=${t},v1=${v1}`, t, v1 };
}

function signWeir(raw: Buffer, eventId: string, secret = SECRET, t = Math.floor(Date.now() / 1000)) {
  const signature = createHmac("sha256", secret)
    .update(`${t}.${eventId}.`)
    .update(raw)
    .digest("hex");
  return { signature, timestamp: String(t), eventId };
}

describe("x radar webhook signatures", () => {
  it("verifies TwittrAPI t=,v1= HMAC over raw body", () => {
    const raw = Buffer.from('{"event":"tweet","tweet":{"id":"1"}}');
    const { header } = signTwittr(raw);
    expect(verifyTwittrApiSignature(header, raw, SECRET)).toBe(true);
    expect(verifyTwittrApiSignature(header, Buffer.from('{"tampered":true}'), SECRET)).toBe(false);
    expect(verifyTwittrApiSignature(header, raw, "wrong")).toBe(false);
  });

  it("rejects stale TwittrAPI timestamps", () => {
    const raw = Buffer.from("{}");
    const old = Math.floor(Date.now() / 1000) - 600;
    const { header } = signTwittr(raw, SECRET, old);
    expect(verifyTwittrApiSignature(header, raw, SECRET)).toBe(false);
  });

  it("verifies Weir timestamp.eventId.body HMAC", () => {
    const raw = Buffer.from('{"type":"monitor.result.created"}');
    const { signature, timestamp, eventId } = signWeir(raw, "evt_1");
    expect(verifyWeirSignature(signature, timestamp, eventId, raw, SECRET)).toBe(true);
    expect(verifyWeirSignature(signature, timestamp, "evt_other", raw, SECRET)).toBe(false);
  });

  it("verifies generic body-only radar HMAC", () => {
    const raw = Buffer.from('{"url":"https://x.com/a/status/1","text":"hi","authorHandle":"a"}');
    const hex = createHmac("sha256", SECRET).update(raw).digest("hex");
    expect(verifyRadarHmac(hex, raw, SECRET)).toBe(true);
    expect(verifyRadarHmac(`sha256=${hex}`, raw, SECRET)).toBe(true);
  });
});

describe("x radar payload normalize", () => {
  it("normalizes a TwittrAPI tweet into a feed post", () => {
    const post = normalizeTwittrTweet(
      {
        id: "2019881223666233717",
        url: "https://x.com/XDevelopers/status/2019881223666233717",
        text: "Officially launching",
        createdAt: "2026-02-06T21:09:45Z",
        author: { id: "2244994945", username: "XDevelopers", name: "Developers", followers: 1000 },
        counts: { likes: 2, replies: 1, retweets: 3, quotes: 0, views: 50 }
      },
      "2244994945"
    );
    expect(post?.authorHandle).toBe("xdevelopers");
    expect(post?.likeCount).toBe(2);
    expect(post?.url).toContain("/status/2019881223666233717");
  });

  it("normalizes a Weir X post shape", () => {
    const post = normalizeWeirXPost({
      id: "1948372615540293",
      text: "Per-seat pricing was the wrong call.",
      url: "https://x.com/patio11/status/1948372615540293",
      createdAt: "2026-07-30T11:44:51.000Z",
      author: { id: "9412", username: "patio11", name: "Patrick", followersCount: 412903 },
      likeCount: 1876,
      retweetCount: 233,
      replyCount: 134,
      viewCount: 91204
    });
    expect(post?.authorHandle).toBe("patio11");
    expect(post?.authorFollowers).toBe(412903);
  });

  it("extracts TwittrAPI, Weir batch, and flat payloads", () => {
    const twittr = extractRadarCandidates({
      event: "tweet",
      id: "1849203",
      monitoredUserId: "2244994945",
      tweet: {
        id: "99",
        url: "https://x.com/kol/status/99",
        text: "$PEPE",
        author: { username: "kol", id: "1" },
        replyTo: null,
        retweetOf: null
      }
    });
    expect(twittr.candidates).toHaveLength(1);
    expect(twittr.candidates[0].post.authorHandle).toBe("kol");

    const weir = extractRadarCandidates({
      type: "monitor.result.created",
      id: "evt_1",
      data: {
        results: [
          {
            id: "1948372615540293",
            text: "hello",
            url: "https://x.com/patio11/status/1948372615540293",
            author: { id: "9412", username: "patio11", name: "P" }
          },
          {
            id: "abc",
            title: "reddit post",
            author: "someone",
            subreddit: "saas",
            permalink: "/r/saas/comments/1"
          }
        ]
      }
    });
    expect(weir.candidates).toHaveLength(1);
    expect(weir.candidates[0].post.authorHandle).toBe("patio11");

    const flat = extractRadarCandidates({
      url: "https://x.com/whale/status/42",
      text: "gm",
      authorHandle: "whale"
    });
    expect(flat.candidates[0].post.id).toBe("42");

    expect(extractRadarCandidates({ event: "test" }).isTest).toBe(true);
  });
});

describe("ingestRadarPost fan-out", () => {
  it("routes a watched KOL tweet into matching communities and skips replies", async () => {
    const feedCreate = vi.fn().mockResolvedValue({
      id: "fp-1",
      kind: "KOL_POST",
      url: "https://x.com/kol/status/1",
      authorHandle: "kol",
      text: "gm",
      postedAt: new Date(),
      kolWatchId: "kw-1"
    });
    const prisma = {
      kolWatch: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "kw-1",
            communityId: "c1",
            handle: "kol",
            xUserId: null,
            community: { id: "c1", ticker: "PEPE", contractAddress: null }
          }
        ]),
        update: vi.fn().mockResolvedValue({}),
        findUnique: vi.fn().mockResolvedValue(null),
        findFirst: vi.fn().mockResolvedValue(null)
      },
      feedPost: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: feedCreate,
        update: vi.fn()
      },
      community: { findUnique: vi.fn() }
    };

    const ok = await ingestRadarPost(
      prisma as never,
      {
        id: "1",
        url: "https://x.com/kol/status/1",
        authorHandle: "kol",
        authorId: "99",
        text: "gm",
        postedAt: new Date()
      },
      {}
    );
    expect(ok.communities).toHaveLength(1);
    expect(ok.communities[0].communityId).toBe("c1");
    expect(feedCreate).toHaveBeenCalled();
    expect(prisma.kolWatch.update).toHaveBeenCalled();

    const skipped = await ingestRadarPost(
      prisma as never,
      {
        id: "2",
        url: "https://x.com/kol/status/2",
        authorHandle: "kol",
        text: "reply",
        postedAt: new Date()
      },
      { isReply: true }
    );
    expect(skipped.skipped).toBe("reply");
  });

  it("skips when no community watches the handle", async () => {
    const prisma = {
      kolWatch: { findMany: vi.fn().mockResolvedValue([]) },
      community: { findUnique: vi.fn() }
    };
    const result = await ingestRadarPost(
      prisma as never,
      {
        id: "1",
        url: "https://x.com/nobody/status/1",
        authorHandle: "nobody",
        text: "hi",
        postedAt: new Date()
      },
      {}
    );
    expect(result.skipped).toBe("no_kol_watch");
  });
});
