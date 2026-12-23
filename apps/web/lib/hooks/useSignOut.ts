import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useDisconnect } from "wagmi";
import { apiFetch } from "../apiFetch.js";

export function useSignOut() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { disconnect } = useDisconnect();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    if (isPending) return;
    setIsPending(true);
    setError(null);
    try {
      await apiFetch("/v1/auth/logout", { method: "POST" });
      await queryClient.cancelQueries();
      disconnect();
      // Remove the previous account's data before showing the sign-in screen.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "merchant" });
      queryClient.setQueryData(["merchant"], null);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign out. Try again.");
    } finally {
      setIsPending(false);
    }
  }

  return { signOut, isPending, error };
}
