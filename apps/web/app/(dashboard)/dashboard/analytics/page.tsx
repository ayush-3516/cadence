"use client";

import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { Card } from "@cadence/ui";
import { useMrr } from "../../../../lib/hooks/useMrr.js";
import { useChurn } from "../../../../lib/hooks/useChurn.js";
import { useCohorts } from "../../../../lib/hooks/useCohorts.js";

export default function AnalyticsPage() {
  const mrr = useMrr();
  const churn = useChurn();
  const cohorts = useCohorts();
  const months = [...new Set(cohorts.data?.flatMap((row) => row.offsets.map((offset) => offset.month)) ?? [])].sort((a, b) => a - b);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl">Analytics</h1>
        <p className="mt-1 text-sm text-slate">Track recurring revenue and customer retention.</p>
      </div>

      <Card>
        <h2 className="font-display text-lg mb-3">Monthly recurring revenue</h2>
        {mrr.isLoading && <p role="status" className="text-sm text-slate">Loading revenue…</p>}
        {mrr.error && <p role="alert" className="text-sm text-slate">Could not load MRR. <button onClick={() => mrr.refetch()} className="text-sapphire">Retry revenue</button></p>}
        {mrr.data?.length === 0 && <p className="text-sm text-slate">No revenue history yet. Revenue will appear after subscriptions are indexed.</p>}
        {!!mrr.data?.length && (
          <div role="img" aria-label="Monthly recurring revenue in US dollars over time">
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={mrr.data}>
                <XAxis dataKey="date" tick={{ fontFamily: "var(--font-data)", fontSize: 11 }} />
                <YAxis tickFormatter={(value) => `$${value}`} tick={{ fontFamily: "var(--font-data)", fontSize: 11 }} />
                <Tooltip formatter={(value) => [`$${Number(value).toFixed(2)}`, "MRR"]} contentStyle={{ fontFamily: "var(--font-data)" }} />
                <Line type="monotone" dataKey="mrr_usd" stroke="#2F5BFF" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="font-display text-lg mb-3">Churn (30d)</h2>
        {churn.isLoading && <p role="status" className="text-sm text-slate">Loading churn…</p>}
        {churn.error && <p role="alert" className="text-sm text-slate">Could not load churn. <button onClick={() => churn.refetch()} className="text-sapphire">Retry churn</button></p>}
        {churn.data && (
          <dl className="grid gap-6 sm:grid-cols-2">
            <div><dt className="text-sm text-slate">Subscriber churn</dt><dd className="mt-1 font-data text-2xl tabular-nums">{(churn.data.churn_rate * 100).toFixed(1)}%</dd></div>
            <div><dt className="text-sm text-slate">Revenue churn</dt><dd className="mt-1 font-data text-2xl tabular-nums">{(churn.data.revenue_churn * 100).toFixed(1)}%</dd></div>
          </dl>
        )}
      </Card>

      <Card>
        <h2 className="font-display text-lg mb-3">Cohort retention</h2>
        {cohorts.isLoading && <p role="status" className="text-sm text-slate">Loading retention…</p>}
        {cohorts.error && <p role="alert" className="text-sm text-slate">Could not load cohorts. <button onClick={() => cohorts.refetch()} className="text-sapphire">Retry retention</button></p>}
        {cohorts.data?.length === 0 && <p className="text-sm text-slate">No cohorts yet. Retention will appear once customers subscribe.</p>}
        {!!cohorts.data?.length && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm font-data tabular-nums">
              <caption className="sr-only">Customer retention by signup cohort and month since signup</caption>
              <thead>
                <tr className="text-left text-slate border-b border-slate/15">
                  <th scope="col" className="pr-4 py-2">Cohort</th>
                  <th scope="col" className="pr-4 py-2">Size</th>
                  {months.map((month) => <th scope="col" key={month} className="pr-4 py-2">M{month}</th>)}
                </tr>
              </thead>
              <tbody>
                {cohorts.data?.map((row) => (
                  <tr key={row.cohort} className="border-b border-slate/10">
                    <th scope="row" className="pr-4 py-3 text-left font-normal">{row.cohort}</th>
                    <td className="pr-4 py-3">{row.cohort_size}</td>
                    {months.map((month) => {
                      const offset = row.offsets.find((entry) => entry.month === month);
                      return <td key={month} className="pr-4 py-3">{offset ? `${(offset.retention_pct * 100).toFixed(0)}%` : "—"}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
