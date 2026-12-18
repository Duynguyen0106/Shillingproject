"use client";

import OnboardingWizard from "../../OnboardingWizard";
import { useRouter } from "next/navigation";

export default function OnboardingPage() {
  const router = useRouter();
  return (
    <main className="container">
      <div className="kicker">Welcome</div>
      <h1>Get started with ShillBuff</h1>
      <OnboardingWizard onDone={() => router.push("/app/chat?enter=1")} />
    </main>
  );
}
