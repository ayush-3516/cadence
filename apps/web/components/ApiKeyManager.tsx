"use client";

import { useState } from "react";
import type { ApiKey } from "../lib/hooks/useApiKeys.js";
import { SecretReveal } from "./SecretReveal.js";

export interface ApiKeyManagerProps {
  apiKeys: ApiKey[];
  createKey: (type: "secret" | "publishable") => Promise<{ id: string; key: string; prefix: string }>;
  revokeKey: (id: string) => Promise<void>;
}

export function ApiKeyManager({ apiKeys, createKey, revokeKey }: ApiKeyManagerProps) {
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(type: "secret" | "publishable") {
    if (pending) return;
    setPending(type);
    setError(null);
    try {
      const result = await createKey(type);
      setRevealedKey(result.key);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create key. Try again.");
    } finally {
      setPending(null);
    }
  }

  async function handleRevoke(id: string) {
    if (pending) return;
    setPending(id);
    setError(null);
    try {
      await revokeKey(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke key. Try again.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-4">
        <button disabled={!!pending || !!revealedKey} onClick={() => handleCreate("secret")} className="rounded-md bg-sapphire px-3 py-1.5 text-paper text-sm font-body disabled:opacity-50">
          Create secret key
        </button>
        <button disabled={!!pending || !!revealedKey} onClick={() => handleCreate("publishable")} className="rounded-md border border-sapphire px-3 py-1.5 text-sapphire text-sm font-body disabled:opacity-50">
          Create publishable key
        </button>
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-slate">{error}</p>}
      {revealedKey && (
        <SecretReveal key={revealedKey} label="API key" value={revealedKey} onDismiss={() => setRevealedKey(null)} />
      )}
      <table className="w-full text-sm font-body">
        <thead>
          <tr className="text-left text-slate border-b border-slate/15">
            <th className="py-2">Key</th>
            <th className="py-2">Type</th>
            <th className="py-2"></th>
          </tr>
        </thead>
        <tbody>
          {apiKeys.map((key) => (
            <tr key={key.id} className="border-b border-slate/10">
              <td className="py-2 font-data">{key.prefix}</td>
              <td className="py-2">{key.type}</td>
              <td className="py-2">
                <button disabled={!!pending} onClick={() => handleRevoke(key.id)} aria-label={`Revoke ${key.prefix}`} className="text-signal text-xs disabled:opacity-50">
                  {pending === key.id ? "Revoking…" : "Revoke"}
                </button>
              </td>
            </tr>
          ))}
          {apiKeys.length === 0 && <tr><td colSpan={3} className="py-4 text-slate">No API keys yet. Create a key to connect your application.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
