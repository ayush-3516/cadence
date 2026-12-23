"use client";

import { useState } from "react";
import { useApiKeys } from "../../../../lib/hooks/useApiKeys.js";
import { useWebhookEndpoints } from "../../../../lib/hooks/useWebhookEndpoints.js";
import { useWebhookDeliveries } from "../../../../lib/hooks/useWebhookDeliveries.js";
import { ApiKeyManager } from "../../../../components/ApiKeyManager.js";
import { WebhookEndpointForm } from "../../../../components/WebhookEndpointForm.js";
import { SecretReveal } from "../../../../components/SecretReveal.js";
import { Card } from "@cadence/ui";

export default function DevelopersPage() {
  const apiKeys = useApiKeys();
  const endpoints = useWebhookEndpoints();
  const deliveries = useWebhookDeliveries();
  const [signingSecret, setSigningSecret] = useState<string | null>(null);
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const [replayError, setReplayError] = useState<string | null>(null);
  const [replayMessage, setReplayMessage] = useState("");

  async function replay(id: string) {
    if (replayingId) return;
    setReplayingId(id);
    setReplayError(null);
    setReplayMessage("");
    try {
      await deliveries.replay(id);
      setReplayMessage("Delivery queued for replay.");
    } catch (err) {
      setReplayError(err instanceof Error ? err.message : "Could not replay delivery. Try again.");
    } finally {
      setReplayingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl">Developers</h1>
        <p className="mt-1 text-sm text-slate">Connect your application and monitor billing events.</p>
      </div>

      <Card>
        <h2 className="font-display text-lg mb-3">API keys</h2>
        {apiKeys.isLoading && <p role="status" className="text-sm text-slate">Loading API keys…</p>}
        {apiKeys.error && <p role="alert" className="text-sm text-slate">Could not load API keys. <button onClick={() => apiKeys.refetch()} className="text-sapphire">Retry API keys</button></p>}
        {apiKeys.data && <ApiKeyManager apiKeys={apiKeys.data} createKey={apiKeys.createKey} revokeKey={apiKeys.revokeKey} />}
      </Card>

      <Card>
        <h2 className="font-display text-lg mb-3">Webhook endpoints</h2>
        {signingSecret ? (
          <SecretReveal label="Signing secret" value={signingSecret} onDismiss={() => setSigningSecret(null)} />
        ) : (
          <WebhookEndpointForm onSubmit={async (url) => {
            const endpoint = await endpoints.createEndpoint(url);
            setSigningSecret(endpoint.signingSecret);
          }} />
        )}
        {endpoints.isLoading && <p role="status" className="text-sm text-slate">Loading endpoints…</p>}
        {endpoints.error && <p role="alert" className="text-sm text-slate">Could not load endpoints. <button onClick={() => endpoints.refetch()} className="text-sapphire">Retry endpoints</button></p>}
        {endpoints.data?.length === 0 && <p className="text-sm text-slate">No webhook endpoints yet. Add a URL to receive billing events.</p>}
        <ul className="text-sm font-data divide-y divide-slate/10">
          {endpoints.data?.map((ep) => (
            <li key={ep.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="min-w-0 break-all">{ep.url}</span>
              <span className="rounded-full bg-sapphire/10 px-2 py-1 text-xs capitalize">{ep.status}</span>
            </li>
          ))}
        </ul>
        {endpoints.hasNextPage && <button disabled={endpoints.isFetchingNextPage} onClick={() => endpoints.fetchNextPage()} className="mt-3 text-sm text-sapphire disabled:opacity-50">{endpoints.isFetchingNextPage ? "Loading…" : "Load more endpoints"}</button>}
      </Card>

      <Card>
        <h2 className="font-display text-lg mb-3">Delivery log</h2>
        {deliveries.isLoading && <p role="status" className="text-sm text-slate">Loading deliveries…</p>}
        {deliveries.error && <p role="alert" className="text-sm text-slate">Could not load deliveries. <button onClick={() => deliveries.refetch()} className="text-sapphire">Retry deliveries</button></p>}
        {replayError && <p role="alert" className="mb-3 text-sm text-slate">{replayError}</p>}
        <p role="status" className="text-sm text-slate">{replayMessage}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm font-body">
            <thead>
              <tr className="text-left text-slate border-b border-slate/15">
                <th scope="col" className="py-2 pr-4">Event</th>
                <th scope="col" className="py-2 pr-4">Status</th>
                <th scope="col" className="py-2 pr-4">Attempts</th>
                <th scope="col" className="py-2 pr-4">Response</th>
                <th scope="col" className="py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {deliveries.data?.map((d) => (
                <tr key={d.id} className="border-b border-slate/10">
                  <td className="py-3 pr-4 font-data">{d.eventType}</td>
                  <td className="py-3 pr-4 capitalize">{d.status}</td>
                  <td className="py-3 pr-4 font-data tabular-nums">{d.attempts}</td>
                  <td className="py-3 pr-4 font-data">{d.responseCode ?? "—"}</td>
                  <td className="py-3">
                    {(d.status === "failed" || d.status === "dead") && (
                      <button disabled={replayingId !== null} onClick={() => replay(d.id)} aria-label={`Replay ${d.eventType} delivery ${d.id}`} className="text-sapphire text-xs disabled:opacity-50">
                        {replayingId === d.id ? "Replaying…" : "Replay"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {deliveries.data?.length === 0 && <tr><td colSpan={5} className="py-6 text-slate">No deliveries yet. Billing events will appear here once sent to an endpoint.</td></tr>}
            </tbody>
          </table>
        </div>
        {deliveries.hasNextPage && <button disabled={deliveries.isFetchingNextPage} onClick={() => deliveries.fetchNextPage()} className="mt-3 text-sm text-sapphire disabled:opacity-50">{deliveries.isFetchingNextPage ? "Loading…" : "Load more deliveries"}</button>}
      </Card>
    </div>
  );
}
