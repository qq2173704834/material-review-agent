import type { ReactElement } from "react";
import { headers } from "next/headers";
import { UserRound } from "lucide-react";
import { AccountForm } from "@/components/account-forms";
import { sessionAccount } from "@/lib/server/account-auth";
import { AccountReadTokens } from "@/components/account-read-tokens";
import { listReadTokens } from "@/lib/server/mcp-tokens";
import { AppShell } from "@/components/app-shell";
import styles from "./account-page.module.css";
export const dynamic = "force-dynamic";
export default async function Page(): Promise<ReactElement> {
  const account = sessionAccount(new Request("http://local", { headers: await headers() }));
  return (
    <AppShell activePage="me">
      <section className={`auth-page ${styles.accountShell} mx-auto px-5 py-12`}>
        <span className={styles.titleIcon} aria-hidden="true">
          <UserRound />
        </span>
        <p className={styles.accountIdentity}>
          当前账号：{account?.username} · {account?.nickname}
        </p>
        <AccountForm mode="account" />
        {account && <AccountReadTokens tokens={listReadTokens(account.id)} />}
      </section>
    </AppShell>
  );
}
