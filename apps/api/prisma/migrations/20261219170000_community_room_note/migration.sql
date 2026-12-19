-- AlterTable Community: one CTO lead note shown on the hub and in the room
ALTER TABLE "Community" ADD COLUMN IF NOT EXISTS "roomNote" TEXT;
