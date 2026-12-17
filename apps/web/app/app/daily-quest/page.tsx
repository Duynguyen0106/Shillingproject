import { redirect } from "next/navigation";

/** Daily quest lives in Room → Shill track. */
export default function DailyQuestRedirect() {
  redirect("/app/chat");
}
