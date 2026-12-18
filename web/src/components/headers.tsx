/**
 * headers.tsx: the top bar for logged-in pages (with a bottom tab bar on
 * phones), and the simpler top bar for public pages (landing, pricing, login).
 */
import Link from "next/link";
import type { Access } from "@/lib/access";
import { daysLeft } from "@/lib/access";
import type { CurrentUser } from "@/lib/session";
import { Logo, chip, btn } from "./bits";
import { ThemeToggle } from "./theme-controls";

export type NavKey = "matches" | "predict" | "plans" | "account";
const NAV: [NavKey, string, string][] = [
  ["matches", "Matches", "/matches"],
  ["predict", "Predict", "/predict"],
  ["plans", "Plans", "/pricing"],
];

function planChip(access: Access): string {
  if (access.status === "trialing") return `${access.planName} trial · ${daysLeft(access)} days`;
  if (access.status === "active") return access.planName;
  return "Free plan";
}

export function AppHeader({ user, access, active }: { user: CurrentUser; access: Access; active: NavKey }) {
  const initials = user.email.slice(0, 2).toUpperCase();
  return (
    <>
      <header className="glass flex flex-wrap items-center gap-4 rounded-[22px] py-2.5 pr-3 pl-5">
        <Link href="/matches"><Logo /></Link>
        {/* Desktop links; on phones the bottom tab bar replaces them. */}
        <nav aria-label="Main" className="hidden gap-1 md:flex">
          {NAV.map(([key, label, href]) => (
            <Link key={key} href={href} aria-current={key === active ? "page" : undefined}
                  className={`rounded-full px-4 py-2.5 text-sm ${key === active ? "bg-solid font-semibold text-solid-ink" : "font-medium text-muted"}`}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2.5">
          <Link href="/pricing" className={`${chip} hidden sm:inline-flex`}>{planChip(access)}</Link>
          <ThemeToggle />
          <Link href="/account" aria-label="Account"
                className={`hidden size-11 place-items-center rounded-full text-[13px] font-bold md:grid ${active === "account" ? "bg-solid text-solid-ink ring-2 ring-accent-ink" : "bg-solid text-solid-ink"}`}>
            {initials}
          </Link>
        </div>
      </header>
      <nav aria-label="Main" className="glass fixed inset-x-3 bottom-3 z-20 grid grid-cols-4 gap-1 rounded-full p-1.5 md:hidden">
        {[...NAV, ["account", "Account", "/account"] as [NavKey, string, string]].map(([key, label, href]) => (
          <Link key={key} href={href} aria-current={key === active ? "page" : undefined}
                className={`rounded-full py-3 text-center text-[13px] ${key === active ? "bg-solid font-semibold text-solid-ink" : "text-muted"}`}>
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}

export function PublicHeader({ loggedIn = false }: { loggedIn?: boolean }) {
  return (
    <header className="glass flex flex-wrap items-center gap-4 rounded-[22px] py-2.5 pr-3 pl-5">
      <Link href="/"><Logo /></Link>
      <nav aria-label="Main" className="hidden gap-1 md:flex">
        <Link href="/#how" className="px-4 py-2.5 text-sm font-medium text-muted">How it works</Link>
        <Link href="/pricing" className="px-4 py-2.5 text-sm font-medium text-muted">Pricing</Link>
      </nav>
      <div className="ml-auto flex items-center gap-2.5">
        <ThemeToggle />
        {loggedIn ? (
          <Link href="/matches" className={`${btn} min-h-11 text-sm`}>Open matches</Link>
        ) : (
          <>
            <Link href="/login" className="px-3 py-3 text-sm font-semibold">Log in</Link>
            <Link href="/signup" className={`${btn} hidden min-h-11 text-sm sm:inline-flex`}>Start free trial</Link>
          </>
        )}
      </div>
    </header>
  );
}

/** Page frame: centred column, room at the bottom for the phone tab bar. */
export function Frame({ children, tabs = false }: { children: React.ReactNode; tabs?: boolean }) {
  return <div className={`mx-auto flex w-full max-w-[1200px] flex-col gap-5 px-4 pt-4 sm:px-6 sm:pt-6 ${tabs ? "pb-28 md:pb-10" : "pb-10"}`}>{children}</div>;
}
