-- AlterTable GlobalKol weekly ranking fields
ALTER TABLE "GlobalKol" ADD COLUMN IF NOT EXISTS "rank" INTEGER;
ALTER TABLE "GlobalKol" ADD COLUMN IF NOT EXISTS "attentionScore" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "GlobalKol" ADD COLUMN IF NOT EXISTS "weekKey" TEXT;

CREATE INDEX IF NOT EXISTS "GlobalKol_active_rank_idx" ON "GlobalKol"("active", "rank");
CREATE INDEX IF NOT EXISTS "GlobalKol_weekKey_idx" ON "GlobalKol"("weekKey");

-- AlterTable ShortLink: campaign feed post binding
ALTER TABLE "ShortLink" ADD COLUMN IF NOT EXISTS "feedPostId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "ShortLink_communityId_feedPostId_key" ON "ShortLink"("communityId", "feedPostId");
CREATE INDEX IF NOT EXISTS "ShortLink_feedPostId_idx" ON "ShortLink"("feedPostId");

-- AlterTable ShortLinkClick: authenticated member attribution
ALTER TABLE "ShortLinkClick" ADD COLUMN IF NOT EXISTS "userId" TEXT;

CREATE INDEX IF NOT EXISTS "ShortLinkClick_shortLinkId_userId_idx" ON "ShortLinkClick"("shortLinkId", "userId");
CREATE INDEX IF NOT EXISTS "ShortLinkClick_shortLinkId_ipHash_idx" ON "ShortLinkClick"("shortLinkId", "ipHash");

-- CreateTable CommunityCampaign
CREATE TABLE IF NOT EXISTS "CommunityCampaign" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "feedPostId" TEXT NOT NULL,
    "shortLinkId" TEXT NOT NULL,
    "sharedByUserId" TEXT NOT NULL,
    "memberCountSnapshot" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CommunityCampaign_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CommunityCampaign_feedPostId_key" ON "CommunityCampaign"("feedPostId");
CREATE UNIQUE INDEX IF NOT EXISTS "CommunityCampaign_shortLinkId_key" ON "CommunityCampaign"("shortLinkId");
CREATE INDEX IF NOT EXISTS "CommunityCampaign_communityId_createdAt_idx" ON "CommunityCampaign"("communityId", "createdAt");

-- FKs (ignore if already present)
DO $$ BEGIN
  ALTER TABLE "ShortLink" ADD CONSTRAINT "ShortLink_feedPostId_fkey"
    FOREIGN KEY ("feedPostId") REFERENCES "FeedPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ShortLinkClick" ADD CONSTRAINT "ShortLinkClick_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "CommunityCampaign" ADD CONSTRAINT "CommunityCampaign_communityId_fkey"
    FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "CommunityCampaign" ADD CONSTRAINT "CommunityCampaign_feedPostId_fkey"
    FOREIGN KEY ("feedPostId") REFERENCES "FeedPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "CommunityCampaign" ADD CONSTRAINT "CommunityCampaign_shortLinkId_fkey"
    FOREIGN KEY ("shortLinkId") REFERENCES "ShortLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "CommunityCampaign" ADD CONSTRAINT "CommunityCampaign_sharedByUserId_fkey"
    FOREIGN KEY ("sharedByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
