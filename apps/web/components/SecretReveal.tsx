"use client";

import { useState } from "react";

export function SecretReveal({ label, value, onDismiss }: { label: string; value: string; onDismiss: () => void }) {
  const [message, setMessage] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("Copied to clipboard.");
    } catch {
      setMessage("Could not copy. Select and copy the value below.");
    }
  }

  return (
    <div className="mb-4 rounded-md border border-signal/30 bg-signal/10 p-4">
      <p className="font-body text-sm font-semibold">{label}</p>
      <p className="mb-2 text-xs text-slate">Copy this value now. It is shown only once.</p>
      <code className="block break-all font-data text-sm select-all">{value}</code>
      <div className="mt-3 flex gap-4 text-sm">
        <button type="button" onClick={copy} className="text-sapphire">Copy {label.toLowerCase()}</button>
        <button type="button" onClick={onDismiss} className="text-slate">Dismiss {label.toLowerCase()}</button>
      </div>
      <p role="status" className="mt-2 text-xs text-slate">{message}</p>
    </div>
  );
}
