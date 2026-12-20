-- Room moderation, read state, and soft-deleted chat
ALTER TABLE "CommunityChatMessage" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
ALTER TABLE "CommunityMember" ADD COLUMN IF NOT EXISTS "lastReadAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "CommunityChatReport" (
  "id" TEXT NOT NULL,
  "communityId" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "reporterId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommunityChatReport_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CommunityChatReport_messageId_reporterId_key" ON "CommunityChatReport"("messageId", "reporterId");
CREATE INDEX IF NOT EXISTS "CommunityChatReport_communityId_createdAt_idx" ON "CommunityChatReport"("communityId", "createdAt");

CREATE TABLE IF NOT EXISTS "CommunityChatMute" (
  "id" TEXT NOT NULL,
  "communityId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "mutedUntil" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommunityChatMute_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CommunityChatMute_communityId_userId_key" ON "CommunityChatMute"("communityId", "userId");
CREATE INDEX IF NOT EXISTS "CommunityChatMute_communityId_mutedUntil_idx" ON "CommunityChatMute"("communityId", "mutedUntil");

CREATE TABLE IF NOT EXISTS "CommunityBan" (
  "id" TEXT NOT NULL,
  "communityId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommunityBan_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CommunityBan_communityId_userId_key" ON "CommunityBan"("communityId", "userId");

ALTER TABLE "CommunityChatReport" DROP CONSTRAINT IF EXISTS "CommunityChatReport_communityId_fkey";
ALTER TABLE "CommunityChatReport" ADD CONSTRAINT "CommunityChatReport_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommunityChatReport" DROP CONSTRAINT IF EXISTS "CommunityChatReport_messageId_fkey";
ALTER TABLE "CommunityChatReport" ADD CONSTRAINT "CommunityChatReport_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "CommunityChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommunityChatReport" DROP CONSTRAINT IF EXISTS "CommunityChatReport_reporterId_fkey";
ALTER TABLE "CommunityChatReport" ADD CONSTRAINT "CommunityChatReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CommunityChatMute" DROP CONSTRAINT IF EXISTS "CommunityChatMute_communityId_fkey";
ALTER TABLE "CommunityChatMute" ADD CONSTRAINT "CommunityChatMute_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommunityChatMute" DROP CONSTRAINT IF EXISTS "CommunityChatMute_userId_fkey";
ALTER TABLE "CommunityChatMute" ADD CONSTRAINT "CommunityChatMute_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CommunityBan" DROP CONSTRAINT IF EXISTS "CommunityBan_communityId_fkey";
ALTER TABLE "CommunityBan" ADD CONSTRAINT "CommunityBan_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommunityBan" DROP CONSTRAINT IF EXISTS "CommunityBan_userId_fkey";
ALTER TABLE "CommunityBan" ADD CONSTRAINT "CommunityBan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
