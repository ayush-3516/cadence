"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMerchant } from "../lib/hooks/useMerchant.js";
import { useSignOut } from "../lib/hooks/useSignOut.js";

function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function DashboardHeader() {
  const { data: merchant } = useMerchant();
  const { signOut, isPending, error } = useSignOut();
  const [menuOpen, setMenuOpen] = useState(false);

  const accountRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function closeOutside(event: PointerEvent) {
      if (!accountRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  return (
    <header className="flex items-center justify-end border-b border-slate/15 px-4 sm:px-8 py-4">
      {merchant && (
        <div ref={accountRef} className="relative">
          <button
            type="button"
            ref={buttonRef}
            aria-label="Account menu"
            aria-expanded={menuOpen}
            aria-controls="account-actions"
            onClick={() => setMenuOpen((open) => !open)}
            className="flex flex-col items-end text-right"
          >
            <span className="font-body text-sm font-semibold">{merchant.name}</span>
            <span className="font-data text-xs text-slate">{truncateAddress(merchant.ownerAddress)}</span>
          </button>
          {menuOpen && (
            <div id="account-actions" className="absolute right-0 mt-2 w-40 rounded-md border border-slate/15 bg-paper shadow-sm py-1 z-10">
              <Link href="/dashboard/settings" onClick={() => setMenuOpen(false)} className="block px-3 py-2 text-sm font-body hover:bg-sapphire/10">
                Settings
              </Link>
              <button
                type="button"
                onClick={signOut}
                disabled={isPending}
                className="block w-full text-left px-3 py-2 text-sm font-body hover:bg-sapphire/10"
              >
                {isPending ? "Disconnecting…" : "Disconnect"}
              </button>
              {error && <p role="alert" className="px-3 py-2 text-xs text-slate">{error}</p>}
            </div>
          )}
        </div>
      )}
    </header>
  );
}
