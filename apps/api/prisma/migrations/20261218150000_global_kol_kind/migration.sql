-- AlterTable GlobalKol: person vs org for Top 100 filters
ALTER TABLE "GlobalKol" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'person';
