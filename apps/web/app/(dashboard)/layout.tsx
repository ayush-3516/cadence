"use client";

import { SignInButton } from "../../components/SignInButton.js";
import { CreateMerchantPrompt } from "../../components/CreateMerchantPrompt.js";
import { DashboardNav } from "../../components/DashboardNav.js";
import { DashboardHeader } from "../../components/DashboardHeader.js";
import { ApiError } from "../../lib/apiFetch.js";
import { useMerchant } from "../../lib/hooks/useMerchant.js";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { data: merchant, error, isPending, refetch } = useMerchant();
  const checkMerchant = () => { void refetch(); };

  if (isPending) {
    return <div role="status" className="p-8 font-body text-slate">Loading…</div>;
  }

  if (error instanceof ApiError && error.code === "merchant_not_found") {
    return <CreateMerchantPrompt onCreated={checkMerchant} />;
  }

  if (error && !(error instanceof ApiError && error.status === 401)) {
    return <div className="p-8"><p role="alert" className="mb-4">Could not load your account. Check your connection and try again.</p><button onClick={checkMerchant} className="text-sapphire">Retry</button></div>;
  }

  if (!merchant || error) {
    return (
      <div className="flex flex-col items-center mt-24 gap-4">
        <h1 className="font-display text-2xl">Sign in to Cadence</h1>
        <SignInButton onSignedIn={() => checkMerchant()} />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <DashboardNav />
      <div className="min-w-0 flex-1 flex flex-col">
        <DashboardHeader />
        <main id="main-content" className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
