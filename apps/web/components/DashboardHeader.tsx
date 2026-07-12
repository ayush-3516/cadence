"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDisconnect } from "wagmi";
import Link from "next/link";
import { useMerchant } from "../lib/hooks/useMerchant.js";
import { apiFetch } from "../lib/apiFetch.js";

function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function DashboardHeader() {
  const { data: merchant } = useMerchant();
  const { disconnect } = useDisconnect();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  async function handleDisconnect() {
    await apiFetch("/v1/auth/logout", { method: "POST" });
    disconnect();
    router.push("/dashboard");
  }

  return (
    <header className="flex items-center justify-end border-b border-slate/15 px-8 py-4">
      {merchant && (
        <div className="relative">
          <button
            type="button"
            aria-label="Account menu"
            onClick={() => setMenuOpen((open) => !open)}
            className="flex flex-col items-end text-right"
          >
            <span className="font-body text-sm font-semibold">{merchant.name}</span>
            <span className="font-data text-xs text-slate">{truncateAddress(merchant.ownerAddress)}</span>
          </button>
          {menuOpen && (
            <div className="absolute right-0 mt-2 w-40 rounded-md border border-slate/15 bg-paper shadow-sm py-1 z-10">
              <Link href="/dashboard/settings" className="block px-3 py-2 text-sm font-body hover:bg-sapphire/10">
                Settings
              </Link>
              <button
                type="button"
                onClick={handleDisconnect}
                className="block w-full text-left px-3 py-2 text-sm font-body hover:bg-sapphire/10"
              >
                Disconnect
              </button>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
