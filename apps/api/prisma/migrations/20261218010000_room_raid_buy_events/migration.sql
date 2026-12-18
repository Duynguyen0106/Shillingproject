-- CreateEnum ChatMessageKind
DO $$ BEGIN
  CREATE TYPE "ChatMessageKind" AS ENUM ('USER', 'RAID', 'BUY', 'SYSTEM');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AlterTable CommunityChatMessage: system/raid/buy lines
ALTER TABLE "CommunityChatMessage" ALTER COLUMN "userId" DROP NOT NULL;

ALTER TABLE "CommunityChatMessage"
  ADD COLUMN IF NOT EXISTS "kind" "ChatMessageKind" NOT NULL DEFAULT 'USER';

ALTER TABLE "CommunityChatMessage"
  ADD COLUMN IF NOT EXISTS "meta" JSONB;

DO $$ BEGIN
  ALTER TABLE "CommunityChatMessage" DROP CONSTRAINT "CommunityChatMessage_userId_fkey";
EXCEPTION WHEN undefined_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "CommunityChatMessage" ADD CONSTRAINT "CommunityChatMessage_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "CommunityChatMessage_communityId_kind_createdAt_idx"
  ON "CommunityChatMessage"("communityId", "kind", "createdAt");

-- CreateTable BuyEvent
CREATE TABLE IF NOT EXISTS "BuyEvent" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "txSig" TEXT NOT NULL,
    "buyer" TEXT NOT NULL,
    "side" TEXT NOT NULL DEFAULT 'buy',
    "amountToken" DOUBLE PRECISION,
    "amountSol" DOUBLE PRECISION,
    "amountUsd" DOUBLE PRECISION,
    "raw" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BuyEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "BuyEvent_communityId_txSig_key"
  ON "BuyEvent"("communityId", "txSig");

CREATE INDEX IF NOT EXISTS "BuyEvent_communityId_createdAt_idx"
  ON "BuyEvent"("communityId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "BuyEvent" ADD CONSTRAINT "BuyEvent_communityId_fkey"
    FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
