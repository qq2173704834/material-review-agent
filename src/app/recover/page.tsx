import type { ReactElement } from "react";
import { KeyRound } from "lucide-react";
import { AccountForm } from "@/components/account-forms";
import styles from "./recover-page.module.css";
export default function Page(): ReactElement {
  return (
    <main className={`auth-page ${styles.recoverShell} mx-auto px-5 py-12`}>
      <span className={styles.titleIcon} aria-hidden="true">
        <KeyRound />
      </span>
      <AccountForm mode="recover" />
    </main>
  );
}
