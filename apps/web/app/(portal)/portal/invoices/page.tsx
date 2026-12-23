"use client";

import { useAccount } from "wagmi";
import { ConnectKitButton } from "connectkit";
import { usePortalInvoices } from "../../../../lib/hooks/usePortalInvoices.js";

import { formatUsdc } from "../../../../lib/format.js";

export default function PortalInvoicesPage() {
  const { address, isConnected } = useAccount();
  const { data, isLoading, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = usePortalInvoices(address);

  if (!isConnected) {
    return (
      <div className="flex flex-col items-center mt-24 gap-4">
        <h1 className="font-display text-2xl">Invoices</h1>
        <p className="font-body text-slate">Connect your wallet to view your invoices.</p>
        <ConnectKitButton />
      </div>
    );
  }

  if (isLoading) return <p className="font-body text-slate">Loading…</p>;

  return (
    <div>
      <h1 className="font-display text-2xl mb-6">Invoices</h1>
      {error && <p role="alert" className="mb-4 text-sm text-signal">Could not load invoices. <button onClick={() => refetch()} className="underline">Retry invoices</button></p>}
      {data?.length === 0 && <p className="font-body text-slate">No invoices yet.</p>}
      <div className="overflow-x-auto"><table className="w-full text-sm font-body">
        <thead>
          <tr className="text-left text-slate border-b border-paper/15">
            <th className="py-2">Number</th>
            <th className="py-2">Date</th>
            <th className="py-2">Amount</th>
            <th className="py-2"></th>
          </tr>
        </thead>
        <tbody>
          {data?.map((invoice) => (
            <tr key={invoice.id} className="border-b border-paper/10">
              <td className="py-2 font-data">{invoice.number}</td>
              <td className="py-2 font-data tabular-nums">{new Date(invoice.issued_at).toLocaleDateString()}</td>
              <td className="py-2 font-data tabular-nums">{formatUsdc(invoice.amount)} USDC</td>
              <td className="py-2">
                {invoice.pdf_url ? (
                  <a href={invoice.pdf_url} target="_blank" rel="noreferrer" className="text-sapphire hover:underline text-xs">
                    Download
                  </a>
                ) : (
                  <span className="text-slate text-xs">Not available</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {hasNextPage && <button disabled={isFetchingNextPage} onClick={() => fetchNextPage()} className="mt-4 text-sm text-paper underline disabled:opacity-50">{isFetchingNextPage ? "Loading…" : "Load more invoices"}</button>}
    </div>
  );
}
