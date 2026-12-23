import { useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../apiFetch.js";
import { useApiList } from "./useApiList.js";

export interface WebhookDelivery {
  id: string;
  endpointId: string;
  eventId: string;
  eventType: string;
  status: "pending" | "succeeded" | "failed" | "dead";
  attempts: number;
  nextAttemptAt: string | null;
  responseCode: number | null;
  responseBody: string | null;
  createdAt: string;
  updatedAt: string;
}

export function useWebhookDeliveries() {
  const queryClient = useQueryClient();
  const query = useApiList<WebhookDelivery>(["webhook-deliveries"], "/v1/webhook-deliveries");

  async function replay(id: string): Promise<void> {
    await apiFetch(`/v1/webhook-deliveries/${id}/replay`, { method: "POST" });
    await queryClient.invalidateQueries({ queryKey: ["webhook-deliveries"] });
  }

  return { ...query, replay };
}
