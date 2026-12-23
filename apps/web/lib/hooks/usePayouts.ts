import { useApiList } from "./useApiList.js";

export interface Payout {
  id: string;
  split_address: string;
  recipient: string;
  token: string;
  amount: string;
  usd_value: string | null;
  tx_hash: string | null;
  distributed_at: string;
}

export function usePayouts() {
  return useApiList<Payout>(["payouts"], "/v1/payouts");
}
