"use client";

import Link from "next/link";
import { useSubscriptions } from "../../../../lib/hooks/useSubscriptions.js";
import { StatusBadge, CadencePulse, Skeleton, EmptyState } from "@cadence/ui";

export default function SubscriptionsPage() {
  const { data, isLoading, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useSubscriptions();


  return (
    <div>
      <h1 className="font-display text-2xl mb-6">Subscriptions</h1>
      {error && <p role="alert" className="mb-4 text-sm text-slate">Could not load subscriptions. <button onClick={() => refetch()} className="text-sapphire">Retry subscriptions</button></p>}
      {isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton height="h-10" />
          <Skeleton height="h-10" />
          <Skeleton height="h-10" />
        </div>
      ) : data && data.length === 0 ? (
        <EmptyState heading="No subscriptions yet" description="Subscriptions appear here once a customer subscribes to one of your plans." />
      ) : (
        <div className="overflow-x-auto"><table className="w-full text-sm font-body">
          <thead>
            <tr className="text-left text-slate border-b border-slate/15">
              <th className="py-2">Subscriber</th>
              <th className="py-2">Status</th>
              <th className="py-2">Cadence</th>
            </tr>
          </thead>
          <tbody>
            {data?.map((sub) => (
              <tr key={sub.onchain_sub_id} className="border-b border-slate/10">
                <td className="py-2">
                  <Link href={`/dashboard/subscriptions/${sub.onchain_sub_id}`} className="text-sapphire hover:underline font-data">
                    {sub.subscriber}
                  </Link>
                </td>
                <td className="py-2"><StatusBadge status={sub.status} /></td>
                <td className="py-2 w-40">
                  {sub.period_seconds ? <CadencePulse periodSeconds={sub.period_seconds} currentPeriodEnd={sub.current_period_end} /> : <span className="text-slate">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {hasNextPage && <button disabled={isFetchingNextPage} onClick={() => fetchNextPage()} className="mt-4 text-sm text-sapphire disabled:opacity-50">{isFetchingNextPage ? "Loading…" : "Load more subscriptions"}</button>}
    </div>
  );
}
