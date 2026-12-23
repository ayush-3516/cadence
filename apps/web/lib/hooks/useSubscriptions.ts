import { useApiList } from "./useApiList.js";

export interface Subscription {
  id: string;
  onchain_sub_id: string;
  onchain_plan_id: string;
  subscriber: string;
  status: string;
  current_period_end: string;
  period_seconds?: number;
  created_at: string | null;
}

export function useSubscriptions() {
  return useApiList<Subscription>(["subscriptions"], "/v1/subscriptions");
}
