import { useQuery } from "@tanstack/react-query";
import { apiFetch, ApiError } from "../apiFetch.js";

export interface Merchant {
  id: string;
  name: string;
  ownerAddress: string;
  livemode: boolean;
}

export function useMerchant() {
  return useQuery({
    queryKey: ["merchant"],
    queryFn: ({ signal }) => apiFetch("/v1/merchants/me", { signal }) as Promise<Merchant | null>,
    retry: (failures, error) => !(error instanceof ApiError && (error.status === 401 || error.code === "merchant_not_found")) && failures < 2,
  });
}
