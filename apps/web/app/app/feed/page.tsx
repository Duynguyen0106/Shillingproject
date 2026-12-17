import { redirect } from "next/navigation";

/** Shill feed folded into Room — track quests, missions, and shills there. */
export default function RaidFeedRedirect() {
  redirect("/app/chat");
}
