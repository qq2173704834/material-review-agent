import { BookOpen, ClipboardCheck, LayoutDashboard, Compass, GraduationCap } from "lucide-react";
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
    "home" | "learn" | "tasks" | "setup" | "task-detail" | "exams" | "me" | "admin" | "campus";
  children: ReactNode;
}

const navigationItems = [
  { page: "home", href: "/", title: "首页", icon: LayoutDashboard },
  { page: "exams", href: "/exams", title: "考试中心", icon: Compass },
  { page: "campus", href: "/campus", title: "校园通知", icon: GraduationCap },
  { page: "learn", href: "/learn", title: "学习资源", icon: BookOpen },
  { page: "me", href: "/me", title: "我的备考", icon: ClipboardCheck },
] as const;

export function AppShell({ activePage, children }: AppShellProps): ReactElement {
  return (
    <AccountSessionProvider>
      <div className="app-frame min-h-screen lg:grid lg:grid-cols-[224px_minmax(0,1fr)]">
        <a
          href="#main-content"
          className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          跳到主要内容
        </a>
        <aside className="app-sidebar flex flex-col border-b border-border bg-card lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:border-r lg:border-b-0">
          <Link
            href="/"
            className="flex items-center gap-3 px-5 py-6 lg:px-6 lg:py-8"
            aria-label="考试与学习平台首页"
          >
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-white shadow-sm">
              <ClipboardCheck className="size-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-semibold tracking-wide">考试与学习</span>
              <span className="mt-0.5 block text-[10px] tracking-[0.18em] text-muted-foreground">
                EXAMS & LEARNING
              </span>
            </span>
          </Link>

          <nav
            aria-label="主导航"
            className="hidden w-full grid-cols-3 items-center gap-1 px-3 pb-3 md:flex md:flex-wrap lg:mt-3 lg:block lg:space-y-2 lg:px-4"
          >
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
                  "flex flex-col items-center gap-1 rounded-lg px-2 py-3 text-sm transition-colors sm:flex-row sm:gap-3 sm:px-3",
                  activePage === page ||
                    (page === "me" && (activePage === "tasks" || activePage === "task-detail"))
                    ? "bg-primary/8 font-medium text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                <span className="text-xs sm:text-sm">{title}</span>
              </Link>
            ))}
            <AccountNavigation />
          </nav>
        </aside>

        <div className="min-w-0">
          <header className="app-topbar flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-border bg-card/80 px-5 py-3 lg:px-9">
            <p className="text-sm text-muted-foreground">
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
                        : activePage === "campus"
                          ? "校园通知"
                          : activePage === "admin"
                            ? "内容管理"
                            : "审查任务"}
            </p>
            <AccountMenu />
          </header>
          <main
            id="main-content"
            tabIndex={-1}
            className="app-main mx-auto max-w-[1520px] px-4 pt-6 pb-28 outline-none sm:px-7 lg:px-9 lg:pt-8"
          >
            <ScheduleRefresh />
            {["me", "tasks", "task-detail"].includes(activePage) && <PreparationNavigation />}
            {children}
          </main>
        </div>
        <nav className="mobile-bottom-nav" aria-label="手机主导航">
          <Link href="/" aria-current={activePage === "home" ? "page" : undefined}>
            <LayoutDashboard size={18} aria-hidden="true" />
            <span>首页</span>
          </Link>
          <Link href="/exams" aria-current={activePage === "exams" ? "page" : undefined}>
            <Compass size={18} aria-hidden="true" />
            <span>考试</span>
          </Link>
          <AssistantNavButton />
          <Link href="/learn" aria-current={activePage === "learn" ? "page" : undefined}>
            <BookOpen size={18} aria-hidden="true" />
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
            <ClipboardCheck size={18} aria-hidden="true" />
            <span>我的</span>
          </Link>
        </nav>
      </div>
    </AccountSessionProvider>
  );
}
