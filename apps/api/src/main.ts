import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { createApp, tickFeeds } from "./app";
import { configuredFeedProvider } from "./xfeed";
import { startCron } from "./cron";

const port = Number(process.env.PORT || 4000);
const prisma = new PrismaClient();
const app = createApp(prisma);

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`API listening on http://localhost:${port}`);
});

startCron(prisma);

// Live X KOL poll is opt-in. Default product is weekly Top 100 directory + member-shared campaigns.
const liveKolPoll = process.env.ENABLE_LIVE_KOL_POLL === "1" || process.env.ENABLE_LIVE_KOL_POLL === "true";
if (liveKolPoll && configuredFeedProvider() !== "none") {
  // Default 2 min — fixed top-100 poll cost instead of per-community fan-out
  const ms = Number(process.env.FEED_POLL_MS || 120_000);
  const poll = () => {
    void tickFeeds(prisma).catch((error) => {
      // eslint-disable-next-line no-console
      console.error("feed poll failed", error);
    });
  };
  poll();
  setInterval(poll, Number.isFinite(ms) && ms >= 15_000 ? ms : 120_000);
} else if (!liveKolPoll) {
  // eslint-disable-next-line no-console
  console.log("Live KOL poll disabled (set ENABLE_LIVE_KOL_POLL=1 to enable). Weekly directory + campaigns active.");
}
