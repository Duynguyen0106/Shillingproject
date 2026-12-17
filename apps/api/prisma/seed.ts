/**
 * Prisma seed — creates demo data for local dev & fresh deployments.
 * Run: npx tsx prisma/seed.ts   OR   npx prisma db seed
 */
import { readFileSync } from "fs";
import { join } from "path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function loadTopKols(): { handle: string; displayName?: string }[] {
  const paths = [
    join(__dirname, "../data/top-crypto-kols.json"),
    join(process.cwd(), "data/top-crypto-kols.json"),
    join(process.cwd(), "apps/api/data/top-crypto-kols.json")
  ];
  for (const p of paths) {
    try {
      return JSON.parse(readFileSync(p, "utf8"));
    } catch {
      /* next */
    }
  }
  return [];
}

async function main() {
  console.log("🌱 Seeding database…");

  // ── Global top-100 crypto KOLs (live poll set) ───────────────────
  const topKols = loadTopKols().slice(0, 100);
  for (const k of topKols) {
    const handle = k.handle.trim().replace(/^@/, "").toLowerCase();
    if (!handle) continue;
    await (prisma as any).globalKol.upsert({
      where: { handle },
      create: { handle, displayName: k.displayName || null, active: true },
      update: { displayName: k.displayName || undefined, active: true }
    });
  }
  console.log(`  ✓ Global KOLs: ${topKols.length}`);

  // ── Demo community ───────────────────────────────────────────────
  const community = await prisma.community.upsert({
    where: { id: "demo-community" },
    create: {
      id: "demo-community",
      name: "ShillOps Demo",
      ticker: "DEMO",
      description: "The official ShillOps demo community. Join to test all features.",
      chainId: "base",
      contractAddress: "0x0000000000000000000000000000000000000000",
      dexUrl: "https://dexscreener.com",
    },
    update: {},
  });
  console.log(`  ✓ Community: ${community.name}`);

  // ── Demo KOL watches ────────────────────────────────────────────
  const kols = [
    { handle: "elonmusk", displayName: "Elon Musk" },
    { handle: "cz_binance", displayName: "CZ" },
    { handle: "VitalikButerin", displayName: "Vitalik Buterin" },
  ];
  const kolRecords: { id: string; handle: string }[] = [];
  for (const k of kols) {
    const row = await prisma.kolWatch.upsert({
      where: { communityId_handle: { communityId: community.id, handle: k.handle.toLowerCase() } },
      create: { communityId: community.id, handle: k.handle.toLowerCase(), displayName: k.displayName },
      update: {},
    });
    kolRecords.push({ id: row.id, handle: row.handle });
  }
  console.log(`  ✓ Demo KOL watches (bookmarks only): ${kols.length}`);

  // ── Demo missions ────────────────────────────────────────────────
  const missions = [
    {
      title: "Reply to KOL alpha post",
      description: "Reply to a high-profile CT post mentioning $DEMO and our community link.",
      priority: "HIGH" as const,
      urgency: 80,
      tasks: [
        { title: "Reply with $DEMO mention", actionType: "REPLY" as const, platform: "X" as const, basePoints: 50 },
        { title: "Quote-tweet with community context", actionType: "SHARE" as const, platform: "X" as const, basePoints: 30 },
      ],
    },
    {
      title: "Shill the DEX listing",
      description: "Share the DEX listing across CT to drive volume and awareness.",
      priority: "MEDIUM" as const,
      urgency: 50,
      tasks: [
        { title: "Post DexScreener link with commentary", actionType: "SHARE" as const, platform: "X" as const, basePoints: 30 },
        { title: "Drop chart in Discord/Telegram", actionType: "SHARE" as const, platform: "TELEGRAM" as const, basePoints: 20 },
      ],
    },
    {
      title: "Invite new holders",
      description: "Bring 3 new wallets into the community. Use your referral link.",
      priority: "LOW" as const,
      urgency: 20,
      tasks: [
        { title: "Share referral link", actionType: "INVITE" as const, platform: "X" as const, basePoints: 20 },
      ],
    },
  ];

  for (const m of missions) {
    const existing = await prisma.mission.findFirst({ where: { communityId: community.id, title: m.title } });
    if (!existing) {
      await prisma.mission.create({
        data: {
          communityId: community.id,
          title: m.title,
          description: m.description,
          priority: m.priority,
          urgency: m.urgency,
          status: "ACTIVE",
          tasks: { create: m.tasks },
        },
      });
    }
  }
  console.log(`  ✓ Missions: ${missions.length}`);

  // ── Demo feed posts (so /app/feed works without X API keys) ─────
  const elon = kolRecords.find((k) => k.handle === "elonmusk");
  const cz = kolRecords.find((k) => k.handle === "cz_binance");
  const vitalik = kolRecords.find((k) => k.handle === "vitalikbuterin");
  const demoPosts = [
    {
      url: "https://x.com/elonmusk/status/1000000000000000001",
      kind: "KOL_POST" as const,
      authorHandle: "elonmusk",
      authorName: "Elon Musk",
      authorFollowers: 180_000_000,
      text: "Markets are heating up. Who's ready for the next wave? $DEMO",
      likeCount: 4200,
      replyCount: 890,
      retweetCount: 1200,
      quoteCount: 310,
      viewCount: 2_500_000,
      kolWatchId: elon?.id ?? null,
      postedAt: new Date(Date.now() - 2 * 3600_000),
    },
    {
      url: "https://x.com/cz_binance/status/1000000000000000002",
      kind: "KOL_POST" as const,
      authorHandle: "cz_binance",
      authorName: "CZ",
      authorFollowers: 9_000_000,
      text: "Community > hype. Build in public, ship daily. Looking at $DEMO ops.",
      likeCount: 1800,
      replyCount: 420,
      retweetCount: 650,
      quoteCount: 95,
      viewCount: 890_000,
      kolWatchId: cz?.id ?? null,
      postedAt: new Date(Date.now() - 5 * 3600_000),
    },
    {
      url: "https://x.com/VitalikButerin/status/1000000000000000003",
      kind: "MENTION" as const,
      authorHandle: "VitalikButerin",
      authorName: "Vitalik Buterin",
      authorFollowers: 5_500_000,
      text: "Interesting coordination experiment around 0x0000000000000000000000000000000000000000 — community ops matter.",
      likeCount: 960,
      replyCount: 210,
      retweetCount: 340,
      quoteCount: 70,
      viewCount: 410_000,
      kolWatchId: vitalik?.id ?? null,
      postedAt: new Date(Date.now() - 26 * 3600_000),
    },
  ];

  for (const post of demoPosts) {
    await prisma.feedPost.upsert({
      where: { communityId_url: { communityId: community.id, url: post.url } },
      create: {
        communityId: community.id,
        url: post.url,
        kind: post.kind,
        authorHandle: post.authorHandle,
        authorName: post.authorName,
        authorFollowers: post.authorFollowers,
        text: post.text,
        likeCount: post.likeCount,
        replyCount: post.replyCount,
        retweetCount: post.retweetCount,
        quoteCount: post.quoteCount,
        viewCount: post.viewCount,
        postedAt: post.postedAt,
        kolWatchId: post.kolWatchId,
      },
      update: {
        text: post.text,
        likeCount: post.likeCount,
        replyCount: post.replyCount,
        retweetCount: post.retweetCount,
        quoteCount: post.quoteCount,
        viewCount: post.viewCount,
        kolWatchId: post.kolWatchId,
      },
    });
  }
  console.log(`  ✓ Demo feed posts: ${demoPosts.length}`);

  // ── Achievements ────────────────────────────────────────────────
  const achievements = [
    { slug: "first-shill",     title: "First Blood",       description: "Complete your first shill",           icon: "🩸" },
    { slug: "first-proof",     title: "Proof of Work",     description: "Submit your first verified proof",     icon: "✅" },
    { slug: "streak-7",        title: "Week Warrior",      description: "Maintain a 7-day activity streak",    icon: "🔥" },
    { slug: "streak-30",       title: "Monthly Grinder",   description: "Maintain a 30-day streak",            icon: "💎" },
    { slug: "100-shills",      title: "Centurion",         description: "Submit 100 shills",                   icon: "💯" },
    { slug: "top-raider",      title: "Top Raider",        description: "Reach rank #1 on the leaderboard",    icon: "🥇" },
    { slug: "whale-tier",      title: "Whale",             description: "Reach whale holder tier",             icon: "🐋" },
    { slug: "first-referral",  title: "Recruiter",         description: "Refer your first raider",             icon: "🔗" },
    { slug: "season-winner",   title: "Season Champion",   description: "Finish #1 in a season",               icon: "🏆" },
    { slug: "alliance-raid",   title: "Alliance Forged",   description: "Participate in an alliance raid",     icon: "⚔️" },
  ];

  for (const a of achievements) {
    await prisma.achievement.upsert({
      where: { slug: a.slug },
      create: a,
      update: { title: a.title, description: a.description, icon: a.icon },
    });
  }
  console.log(`  ✓ Achievements: ${achievements.length}`);

  // ── Demo announcement ────────────────────────────────────────────
  const annoCount = await prisma.announcement.count({ where: { communityId: community.id } });
  if (annoCount === 0) {
    await prisma.announcement.create({
      data: {
        communityId: community.id,
        text: "🚀 Welcome to ShillOps Demo! Connect your wallet, verify your X, and start raiding. Earn points → redeem tokens.",
        pinned: true,
      },
    });
    console.log("  ✓ Demo announcement created");
  }

  // ── Demo season ──────────────────────────────────────────────────
  const now = new Date();
  const seasonEnd = new Date(now.getTime() + 14 * 24 * 3600_000);
  const existingSeason = await (prisma as any).season.findFirst({ where: { communityId: community.id } });
  if (!existingSeason) {
    await (prisma as any).season.create({
      data: { communityId: community.id, label: "Season 1 — Demo", startsAt: now, endsAt: seasonEnd, status: "active" },
    });
    console.log("  ✓ Demo season created");
  }

  console.log("✅ Seed complete.");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
