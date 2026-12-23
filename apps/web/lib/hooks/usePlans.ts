import { useApiList } from "./useApiList.js";

export interface Plan {
  onchain_plan_id: string;
  name: string | null;
  description: string | null;
  image_url: string | null;
  amount: string;
  token: string;
  period_seconds: number;
  trial_seconds: number;
  active: boolean;
  payout_split: string;
  dunning_ladder: string[];
  created_at: string | null;
  livemode: boolean;
}

export function usePlans() {
  return useApiList<Plan>(["plans"], "/v1/plans");
}
