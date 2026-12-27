import {
  BookOpen,
  ClipboardCheck,
  LayoutDashboard,
  Compass,
  Fish,
  GraduationCap,
  Sailboat,
} from "lucide-react";
import { AssistantNavButton } from "@/components/assistant-nav-button";
import Link from "next/link";
import {
  AccountMenu,
  AccountNavigation,
  AccountSessionProvider,
} from "@/components/account-session";

import { PreparationNavigation } from "@/components/preparation-navigation";
import { ScheduleRefresh } from "@/components/schedule-refresh";
import { cn } from "@/lib/utils";

import type { ReactElement, ReactNode } from "react";

interface AppShellProps {
  activePage:
    | "home"
    | "learn"
    | "tasks"
    | "setup"
    | "task-detail"
    | "exams"
    | "me"
    | "partner"
    | "admin"
    | "campus";
  children: ReactNode;
}

const navigationItems = [
  { page: "home", href: "/", title: "首页", icon: LayoutDashboard },
  { page: "exams", href: "/exams", title: "考试中心", icon: Compass },
  { page: "campus", href: "/campus", title: "校园通知", icon: GraduationCap },
  { page: "learn", href: "/learn", title: "学习资源", icon: BookOpen },
  { page: "me", href: "/me", title: "我的备考", icon: ClipboardCheck },
  { page: "partner", href: "/partner", title: "我的伙伴", icon: Fish },
] as const;

export function AppShell({ activePage, children }: AppShellProps): ReactElement {
  return (
    <AccountSessionProvider>
      <div className="app-frame">
        <a
          href="#main-content"
          className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          跳到主要内容
        </a>
        <aside className="app-sidebar">
          <Link href="/" className="app-brand" aria-label="考试与学习平台首页">
            <span className="app-brand-mark">
              <span className="app-brand-sun" aria-hidden="true" />
              <Sailboat size={23} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-semibold tracking-wide">考试与学习</span>
              <span className="mt-0.5 block text-[10px] tracking-[0.18em] text-muted-foreground">
                EXAMS & LEARNING
              </span>
            </span>
          </Link>

          <nav aria-label="主导航" className="app-primary-nav">
            {navigationItems.map(({ page, href, title, icon: Icon }) => (
              <Link
                key={page}
                href={href}
                prefetch={page === "campus" ? false : undefined}
                aria-current={
                  activePage === page ||
                  (page === "me" && (activePage === "tasks" || activePage === "task-detail"))
                    ? "page"
                    : undefined
                }
                className={cn(
                  "app-nav-item",
                  activePage === page ||
                    (page === "me" && (activePage === "tasks" || activePage === "task-detail"))
                    ? "is-active"
                    : undefined,
                )}
              >
                <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
                <span>{title}</span>
              </Link>
            ))}
            <AccountNavigation />
          </nav>
        </aside>

        <div className="app-content min-w-0">
          <header className="app-topbar">
            <p className="app-breadcrumb">
              考试与学习 <span className="mx-2 text-border">/</span>{" "}
              {activePage === "home"
                ? "首页"
                : activePage === "learn"
                  ? "学习资源"
                  : activePage === "setup"
                    ? "服务维护"
                    : activePage === "exams"
                      ? "考试中心"
                      : activePage === "me"
                        ? "我的备考"
                        : activePage === "partner"
                          ? "我的伙伴"
                          : activePage === "campus"
                            ? "校园通知"
                            : activePage === "admin"
                              ? "内容管理"
                              : "审查任务"}
            </p>
            <Link
              href="/campus"
              className="app-campus-shortcut"
              aria-label="校园通知"
              title="校园通知"
              prefetch={false}
            >
              <GraduationCap size={20} strokeWidth={1.8} aria-hidden="true" />
            </Link>
            <AccountMenu />
          </header>
          <main id="main-content" tabIndex={-1} className="app-main outline-none">
            <ScheduleRefresh />
            {["me", "tasks", "task-detail"].includes(activePage) && <PreparationNavigation />}
            {children}
          </main>
        </div>
        <nav className="mobile-bottom-nav" aria-label="手机主导航">
          <Link href="/" aria-current={activePage === "home" ? "page" : undefined}>
            <LayoutDashboard size={20} strokeWidth={1.8} aria-hidden="true" />
            <span>首页</span>
          </Link>
          <Link href="/exams" aria-current={activePage === "exams" ? "page" : undefined}>
            <Compass size={20} strokeWidth={1.8} aria-hidden="true" />
            <span>考试</span>
          </Link>
          <AssistantNavButton />
          <Link href="/learn" aria-current={activePage === "learn" ? "page" : undefined}>
            <BookOpen size={20} strokeWidth={1.8} aria-hidden="true" />
            <span>学习</span>
          </Link>
          <Link
            href="/me"
            aria-current={
              activePage === "me" || activePage === "tasks" || activePage === "task-detail"
                ? "page"
                : undefined
            }
          >
            <ClipboardCheck size={20} strokeWidth={1.8} aria-hidden="true" />
            <span>我的</span>
          </Link>
        </nav>
      </div>
    </AccountSessionProvider>
  );
}
