"use client";

import { useState } from "react";
import { StatusBadge, Card } from "@cadence/ui";
import { useMerchant } from "../../../../lib/hooks/useMerchant.js";
import { useSignOut } from "../../../../lib/hooks/useSignOut.js";

export default function SettingsPage() {
  const { data: merchant } = useMerchant();
  const { signOut, isPending, error } = useSignOut();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  async function handleCopy() {
    if (!merchant) return;
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(merchant.ownerAddress);
      setCopied(true);
    } catch {
      setCopyError("Could not copy. Select and copy the wallet address.");
    }
  }

  if (!merchant) return null;

  return (
    <div>
      <h1 className="font-display text-2xl mb-6">Settings</h1>
      <Card className="max-w-xl flex flex-col gap-4">
        <div>
          <div className="text-xs text-slate font-body">Business name</div>
          <div className="font-body">{merchant.name}</div>
        </div>
        <div>
          <div className="text-xs text-slate font-body">Wallet address</div>
          <div className="flex items-center gap-2">
            <span className="min-w-0 break-all font-data text-sm">{merchant.ownerAddress}</span>
            <button type="button" onClick={handleCopy} className="text-xs text-sapphire font-body">
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
        <div>
          <div className="text-xs text-slate font-body">Mode</div>
          <StatusBadge status={merchant.livemode ? "active" : "paused"} />
        </div>
        <button
          type="button"
          onClick={signOut}
          disabled={isPending}
          className="self-start rounded-md border border-slate/25 px-4 py-2 font-body text-sm"
        >
          {isPending ? "Disconnecting…" : "Disconnect"}
        </button>
        {(error || copyError) && <p role="alert" className="text-sm text-slate">{error || copyError}</p>}
      </Card>
    </div>
  );
}
