"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  {
    href: "/dashboard",
    label: "Overview",
    icon: (
      <path d="M3 12h4v8H3v-8Zm7-6h4v14h-4V6Zm7 3h4v11h-4V9Z" strokeLinecap="round" strokeLinejoin="round" />
    ),
  },
  {
    href: "/dashboard/plans",
    label: "Plans",
    icon: <path d="M4 6h16M4 12h16M4 18h10" strokeLinecap="round" strokeLinejoin="round" />,
  },
  {
    href: "/dashboard/payouts",
    label: "Payouts",
    icon: <path d="M12 2v20m-6-6 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />,
  },
  {
    href: "/dashboard/subscriptions",
    label: "Subscriptions",
    icon: <path d="M17 8V6a5 5 0 0 0-10 0v2M5 8h14l-1 12H6L5 8Z" strokeLinecap="round" strokeLinejoin="round" />,
  },
  {
    href: "/dashboard/analytics",
    label: "Analytics",
    icon: <path d="M4 20V10m6 10V4m6 16v-7" strokeLinecap="round" strokeLinejoin="round" />,
  },
  {
    href: "/dashboard/developers",
    label: "Developers",
    icon: <path d="m8 9-4 3 4 3m8-6 4 3-4 3" strokeLinecap="round" strokeLinejoin="round" />,
  },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function DashboardNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Dashboard" className="shrink-0 border-b border-slate/15 p-4 md:w-56 md:border-b-0 md:border-r">
      <Link href="/dashboard" className="font-display text-lg inline-block mb-3 md:mb-6">Cadence</Link>
      <ul className="flex gap-1 overflow-x-auto md:flex-col">
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          const classes = active
            ? "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-body bg-sapphire/10 text-sapphire"
            : "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-body hover:bg-sapphire/10";
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={active ? "page" : undefined} className={`${classes} whitespace-nowrap`}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  {item.icon}
                </svg>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
