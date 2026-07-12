"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDisconnect } from "wagmi";
import { StatusBadge, Card } from "@cadence/ui";
import { useMerchant } from "../../../../lib/hooks/useMerchant.js";
import { apiFetch } from "../../../../lib/apiFetch.js";

export default function SettingsPage() {
  const { data: merchant } = useMerchant();
  const { disconnect } = useDisconnect();
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  async function handleDisconnect() {
    await apiFetch("/v1/auth/logout", { method: "POST" });
    disconnect();
    router.push("/dashboard");
  }

  function handleCopy() {
    if (!merchant) return;
    navigator.clipboard.writeText(merchant.ownerAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
            <span className="font-data text-sm">{merchant.ownerAddress}</span>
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
          onClick={handleDisconnect}
          className="self-start rounded-md border border-slate/25 px-4 py-2 font-body text-sm"
        >
          Disconnect
        </button>
      </Card>
    </div>
  );
}
