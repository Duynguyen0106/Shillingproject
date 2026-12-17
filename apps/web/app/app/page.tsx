import { redirect } from "next/navigation";

/** Mission board folded into Room → Shill track. */
export default function MissionBoardRedirect() {
  redirect("/app/chat");
}
