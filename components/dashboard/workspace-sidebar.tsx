import Link from "next/link";
import {
  Activity,
  Bell,
  CalendarClock,
  CalendarDays,
  LayoutDashboard,
  Pill,
  UserRoundCheck,
} from "lucide-react";

import { LogoutButton } from "@/components/auth/logout-button";
import { Wordmark } from "@/components/brand/wordmark";

const navigation = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Your Medicine Library", href: "/medicines", icon: Pill },
  { label: "Expiry", href: "/expiry", icon: CalendarClock },
  { label: "Schedule", href: "/schedule", icon: CalendarDays },
  { label: "Reminders", href: "/reminders", icon: Bell },
  {
    label: "Reliable Contact",
    href: "/reliable-contact",
    icon: UserRoundCheck,
  },
  { label: "History", href: "/history", icon: Activity },
];

type WorkspaceSidebarProps = {
  activePath: string;
  displayName: string;
  displayEmail: string;
};

export function WorkspaceSidebar({
  activePath,
  displayName,
  displayEmail,
}: WorkspaceSidebarProps) {
  return (
    <aside className="flex shrink-0 flex-col border-b border-[#e5e0d7] bg-[#f6f3ee] md:sticky md:top-0 md:h-screen md:w-[232px] md:border-b-0 md:border-r">
      {/* Brand */}
      <div className="flex shrink-0 items-center justify-between border-b border-[#e5e0d7] px-5 py-5 md:px-6">
        <Wordmark />

        <div className="md:hidden">
          <LogoutButton />
        </div>
      </div>

      {/* Workspace navigation */}
      <div className="hidden min-h-0 flex-1 flex-col overflow-y-auto px-3 py-6 md:flex md:px-4">
        <p className="mb-3 shrink-0 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#858078]">
          Workspace
        </p>

        <nav aria-label="Workspace navigation" className="space-y-1">
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = item.href === activePath;

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${
                  isActive
                    ? "bg-[#dff0e9] font-medium text-[#205d4e]"
                    : "text-[#625e57] hover:bg-[#ebe7df] hover:text-[#25231f]"
                }`}
              >
                <Icon className="size-[17px] shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Actions section */}
        <p className="mb-3 mt-8 shrink-0 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#858078]">
          Actions
        </p>

        <nav aria-label="Actions" className="space-y-1">
          <Link
            href="/medicines/new"
            className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm text-[#625e57] transition-colors hover:bg-[#ebe7df] hover:text-[#25231f]"
          >
            <Pill className="size-[17px] shrink-0" />
            <span>Add medicine</span>
          </Link>
        </nav>
      </div>

      {/* Pinned account section */}
      <div className="mt-auto hidden shrink-0 border-t border-[#e5e0d7] bg-[#f6f3ee] p-5 md:block">
        <p className="truncate text-sm font-medium text-[#25231f]">
          {displayName}
        </p>

        <p
          className="mt-1 truncate text-xs text-[#858078]"
          title={displayEmail}
        >
          {displayEmail}
        </p>

        <div className="mt-4">
          <LogoutButton />
        </div>
      </div>
    </aside>
  );
}