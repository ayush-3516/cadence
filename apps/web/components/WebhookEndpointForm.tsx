"use client";

import { useState } from "react";

export interface WebhookEndpointFormProps {
  onSubmit: (url: string) => Promise<void>;
}

export function WebhookEndpointForm({ onSubmit }: WebhookEndpointFormProps) {
  const [url, setUrl] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit(url);
      setUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add endpoint. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mb-4">
      <label htmlFor="webhook-url" className="block text-sm font-body mb-2">Endpoint URL</label>
      <div className="flex flex-col gap-2 sm:flex-row">
      <input
        id="webhook-url"
        type="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://example.com/webhook"
        required
        aria-describedby={error ? "webhook-error" : undefined}
        aria-invalid={!!error}
        className="min-w-0 flex-1 rounded-md border border-slate/30 px-3 py-2 text-sm font-data"
      />
      <button type="submit" disabled={isSubmitting} className="rounded-md bg-sapphire px-3 py-1.5 text-paper text-sm font-body">
        {isSubmitting ? "Adding…" : "Add endpoint"}
      </button>
      </div>
      {error && <p id="webhook-error" role="alert" className="mt-2 text-sm text-slate">{error}</p>}
    </form>
  );
}
