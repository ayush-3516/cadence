import { useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../apiFetch.js";
import { useApiList } from "./useApiList.js";

export interface WebhookEndpoint {
  id: string;
  merchantId: string;
  url: string;
  enabledEvents: string[];
  status: "enabled" | "disabled";
  livemode: boolean;
  createdAt: string;
  updatedAt: string;
}

export function useWebhookEndpoints() {
  const queryClient = useQueryClient();
  const query = useApiList<WebhookEndpoint>(["webhook-endpoints"], "/v1/webhook-endpoints");

  async function createEndpoint(url: string, enabledEvents?: string[]): Promise<WebhookEndpoint & { signingSecret: string }> {
    const result = (await apiFetch("/v1/webhook-endpoints", { method: "POST", body: JSON.stringify({ url, enabledEvents }) })) as WebhookEndpoint & {
      signingSecret: string;
    };
    await queryClient.invalidateQueries({ queryKey: ["webhook-endpoints"] });
    return result;
  }

  return { ...query, createEndpoint };
}
