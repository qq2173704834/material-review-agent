import { Sailboat } from "lucide-react";
import type { ReactElement } from "react";
import { AccountForm } from "@/components/account-forms";
import { StudyHeroScene } from "@/components/study-hero-scene";
import { LoginHorizon } from "./login-horizon";
import { LoginScenery } from "./login-scenery";

export const dynamic = "force-dynamic";

export default function Page(): ReactElement {
  return (
    <main className="login-page">
      <header className="login-heading">
        <p>
          <Sailboat aria-hidden="true" size={24} />
          考试与学习 · 大学生备考中心
        </p>
        <h1>
          让每一步备考都有<span>方向</span>
        </h1>
      </header>
      <section className="login-card">
        <AccountForm mode="login" />
      </section>
      <LoginScenery>
        <LoginHorizon />
        <StudyHeroScene panoramic />
      </LoginScenery>
    </main>
  );
}
