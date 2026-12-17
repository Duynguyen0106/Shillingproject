import { nanoid } from "nanoid";
import type { PrismaClient } from "@prisma/client";

export type CampaignProgress = {
  campaignId: string;
  communityId: string;
  feedPostId: string;
  targetUrl: string;
  trackUrl: string;
  shortCode: string;
  sharedByUserId: string;
  memberCount: number;
  uniqueClicks: number;
  percent: number;
  youClicked: boolean;
  createdAt: string;
  post: {
    id: string;
    url: string;
    authorHandle: string;
    text: string;
    kind: string;
  };
};

const campaignInclude = {
  shortLink: { select: { code: true, targetUrl: true } },
  feedPost: {
    select: { id: true, url: true, authorHandle: true, text: true, kind: true }
  }
} as const;

export function campaignPercent(uniqueClicks: number, memberCount: number): number {
  if (memberCount <= 0) return 0;
  return Math.min(100, Math.round((uniqueClicks / memberCount) * 1000) / 10);
}

export async function countUniqueCampaignClicks(
  prisma: PrismaClient,
  shortLinkId: string
): Promise<number> {
  const byUser = await prisma.shortLinkClick.groupBy({
    by: ["userId"],
    where: { shortLinkId, userId: { not: null } },
    _count: { _all: true }
  });
  if (byUser.length > 0) return byUser.length;

  // Fallback when clicks were anonymous: unique ip fingerprints.
  const byIp = await prisma.shortLinkClick.groupBy({
    by: ["ipHash"],
    where: { shortLinkId, ipHash: { not: null } },
    _count: { _all: true }
  });
  return byIp.length;
}

export async function serializeCampaign(
  prisma: PrismaClient,
  campaign: {
    id: string;
    communityId: string;
    feedPostId: string;
    shortLinkId: string;
    sharedByUserId: string;
    memberCountSnapshot: number;
    createdAt: Date;
    shortLink: { code: string; targetUrl: string };
    feedPost: {
      id: string;
      url: string;
      authorHandle: string;
      text: string;
      kind: string;
    };
  },
  opts: { appUrl: string; viewerUserId?: string | null }
): Promise<CampaignProgress> {
  const memberCount = Math.max(
    campaign.memberCountSnapshot,
    await prisma.communityMember.count({ where: { communityId: campaign.communityId } })
  );
  const uniqueClicks = await countUniqueCampaignClicks(prisma, campaign.shortLinkId);
  const youClicked = opts.viewerUserId
    ? Boolean(
        await prisma.shortLinkClick.findFirst({
          where: { shortLinkId: campaign.shortLinkId, userId: opts.viewerUserId },
          select: { id: true }
        })
      )
    : false;

  return {
    campaignId: campaign.id,
    communityId: campaign.communityId,
    feedPostId: campaign.feedPostId,
    targetUrl: campaign.shortLink.targetUrl,
    trackUrl: `${opts.appUrl.replace(/\/$/, "")}/r/${campaign.shortLink.code}`,
    shortCode: campaign.shortLink.code,
    sharedByUserId: campaign.sharedByUserId,
    memberCount,
    uniqueClicks,
    percent: campaignPercent(uniqueClicks, memberCount),
    youClicked,
    createdAt: campaign.createdAt.toISOString(),
    post: {
      id: campaign.feedPost.id,
      url: campaign.feedPost.url,
      authorHandle: campaign.feedPost.authorHandle,
      text: campaign.feedPost.text,
      kind: campaign.feedPost.kind
    }
  };
}

/**
 * Create (or return) a community shill campaign for a shared feed post.
 * Tracked short link targets the X status URL; % = unique member clicks / members.
 */
export async function ensureCampaignForPost(
  prisma: PrismaClient,
  input: {
    communityId: string;
    feedPostId: string;
    targetUrl: string;
    sharedByUserId: string;
  }
) {
  const existing = await prisma.communityCampaign.findUnique({
    where: { feedPostId: input.feedPostId },
    include: campaignInclude
  });
  if (existing) return existing;

  const memberCountSnapshot = await prisma.communityMember.count({
    where: { communityId: input.communityId }
  });

  const shortLink =
    (await prisma.shortLink.findFirst({
      where: { communityId: input.communityId, feedPostId: input.feedPostId }
    })) ??
    (await prisma.shortLink.create({
      data: {
        communityId: input.communityId,
        feedPostId: input.feedPostId,
        userId: input.sharedByUserId,
        targetUrl: input.targetUrl,
        code: nanoid(8)
      }
    }));

  try {
    return await prisma.communityCampaign.create({
      data: {
        communityId: input.communityId,
        feedPostId: input.feedPostId,
        shortLinkId: shortLink.id,
        sharedByUserId: input.sharedByUserId,
        memberCountSnapshot
      },
      include: campaignInclude
    });
  } catch {
    // Race: another request created it
    const raced = await prisma.communityCampaign.findUnique({
      where: { feedPostId: input.feedPostId },
      include: campaignInclude
    });
    if (!raced) throw new Error("Failed to create campaign");
    return raced;
  }
}

export async function listCommunityCampaigns(
  prisma: PrismaClient,
  communityId: string,
  opts: { appUrl: string; viewerUserId?: string | null; limit?: number }
) {
  const campaigns = await prisma.communityCampaign.findMany({
    where: { communityId },
    include: campaignInclude,
    orderBy: { createdAt: "desc" },
    take: opts.limit ?? 40
  });
  return Promise.all(campaigns.map((c) => serializeCampaign(prisma, c, opts)));
}
