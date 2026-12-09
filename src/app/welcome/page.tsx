import { WelcomeFlow } from "@/components/welcome-flow";
import { sessionAccount } from "@/lib/server/account-auth";
import { studentGoals } from "@/lib/server/student-goals";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactElement } from "react";

export const dynamic = "force-dynamic";

export default async function Page(): Promise<ReactElement> {
  const account = sessionAccount(new Request("http://local", { headers: await headers() }));
  if (!account) redirect("/login?next=%2Fwelcome");
  if (studentGoals(account.id).some((goal) => goal.state === "active")) redirect("/");
  return <WelcomeFlow />;
}
