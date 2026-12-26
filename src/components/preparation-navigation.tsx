"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, ChartNoAxesColumn, Target } from "lucide-react";
import type { ReactElement } from "react";

const preparationTabs = [
  { href: "/me", label: "考试目标", icon: Target },
  { href: "/me/schedule", label: "我的日程", icon: CalendarDays },
  { href: "/me/records", label: "学习记录", icon: ChartNoAxesColumn },
] as const;

export function PreparationNavigation(): ReactElement {
  const pathname = usePathname();
  return (
    <nav className="page-tabs mb-6" aria-label="我的备考导航">
      {preparationTabs.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={
            href === "/me"
              ? pathname !== "/me/schedule" && pathname !== "/me/records"
                ? "page"
                : undefined
              : pathname === href
                ? "page"
                : undefined
          }
        >
          <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
