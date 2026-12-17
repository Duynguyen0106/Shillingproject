-- CreateTable CommunityChatMessage
CREATE TABLE IF NOT EXISTS "CommunityChatMessage" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CommunityChatMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "CommunityChatMessage_communityId_createdAt_idx"
  ON "CommunityChatMessage"("communityId", "createdAt");
CREATE INDEX IF NOT EXISTS "CommunityChatMessage_userId_createdAt_idx"
  ON "CommunityChatMessage"("userId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "CommunityChatMessage" ADD CONSTRAINT "CommunityChatMessage_communityId_fkey"
    FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "CommunityChatMessage" ADD CONSTRAINT "CommunityChatMessage_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
