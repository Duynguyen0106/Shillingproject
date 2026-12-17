-- CreateTable
CREATE TABLE "GlobalKol" (
    "id" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "displayName" TEXT,
    "xUserId" TEXT,
    "bio" TEXT,
    "profileImageUrl" TEXT,
    "followers" INTEGER,
    "following" INTEGER,
    "statusesCount" INTEGER,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastFetchedAt" TIMESTAMP(3),

    CONSTRAINT "GlobalKol_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GlobalKolPost" (
    "id" TEXT NOT NULL,
    "globalKolId" TEXT NOT NULL,
    "xPostId" TEXT,
    "url" TEXT NOT NULL,
    "authorHandle" TEXT NOT NULL,
    "authorName" TEXT,
    "authorFollowers" INTEGER NOT NULL DEFAULT 0,
    "text" TEXT NOT NULL,
    "likeCount" INTEGER NOT NULL DEFAULT 0,
    "replyCount" INTEGER NOT NULL DEFAULT 0,
    "retweetCount" INTEGER NOT NULL DEFAULT 0,
    "quoteCount" INTEGER NOT NULL DEFAULT 0,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "postedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GlobalKolPost_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "FeedPost" ADD COLUMN "sharedByWallet" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "GlobalKol_handle_key" ON "GlobalKol"("handle");

-- CreateIndex
CREATE INDEX "GlobalKol_active_lastFetchedAt_idx" ON "GlobalKol"("active", "lastFetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "GlobalKolPost_url_key" ON "GlobalKolPost"("url");

-- CreateIndex
CREATE INDEX "GlobalKolPost_postedAt_idx" ON "GlobalKolPost"("postedAt");

-- CreateIndex
CREATE INDEX "GlobalKolPost_authorHandle_postedAt_idx" ON "GlobalKolPost"("authorHandle", "postedAt");

-- AddForeignKey
ALTER TABLE "GlobalKolPost" ADD CONSTRAINT "GlobalKolPost_globalKolId_fkey" FOREIGN KEY ("globalKolId") REFERENCES "GlobalKol"("id") ON DELETE CASCADE ON UPDATE CASCADE;
