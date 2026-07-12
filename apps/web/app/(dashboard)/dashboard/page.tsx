"use client";

import { Card, Skeleton, formatCurrency } from "@cadence/ui";
import { useAnalyticsSummary } from "../../../lib/hooks/useAnalyticsSummary.js";

export default function DashboardOverviewPage() {
  const { data, isLoading, error } = useAnalyticsSummary();

  if (error) return <p className="font-body text-signal">Could not load analytics summary.</p>;

  return (
    <div>
      <h1 className="font-display text-2xl mb-6">Overview</h1>
      <div className="grid grid-cols-4 gap-4">
        {isLoading || !data ? (
          <>
            <Card><Skeleton height="h-3" width="w-16" className="mb-2" /><Skeleton height="h-6" /></Card>
            <Card><Skeleton height="h-3" width="w-16" className="mb-2" /><Skeleton height="h-6" /></Card>
            <Card><Skeleton height="h-3" width="w-16" className="mb-2" /><Skeleton height="h-6" /></Card>
            <Card><Skeleton height="h-3" width="w-16" className="mb-2" /><Skeleton height="h-6" /></Card>
          </>
        ) : (
          <>
            <Card>
              <div className="text-xs text-slate font-body">MRR</div>
              <div className="font-data text-xl tabular-nums">{formatCurrency(data.mrr_usd)}</div>
            </Card>
            <Card>
              <div className="text-xs text-slate font-body">ARR</div>
              <div className="font-data text-xl tabular-nums">{formatCurrency(data.arr_usd)}</div>
            </Card>
            <Card>
              <div className="text-xs text-slate font-body">Active subscriptions</div>
              <div className="font-data text-xl tabular-nums">{data.active_subscriptions}</div>
            </Card>
            <Card>
              <div className="text-xs text-slate font-body">ARPU</div>
              <div className="font-data text-xl tabular-nums">{formatCurrency(data.arpu_usd)}</div>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
