import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../apiFetch.js";

export interface Merchant {
  id: string;
  name: string;
  ownerAddress: string;
  livemode: boolean;
}

export function useMerchant() {
  return useQuery({
    queryKey: ["merchant"],
    queryFn: () => apiFetch("/v1/merchants/me") as Promise<Merchant>,
  });
}
