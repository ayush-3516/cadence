import { useInfiniteQuery } from "@tanstack/react-query";
import { cadence } from "../cadence-client.js";

export function usePortalInvoices(address: string | undefined) {
  const query = useInfiniteQuery({
    queryKey: ["portal", "invoices", address],
    initialPageParam: "",
    queryFn: ({ pageParam }) => cadence.invoices.list({ subscriber: address!, ...(pageParam ? { startingAfter: pageParam } : {}) }),
    getNextPageParam: (page) => page.has_more ? page.next_cursor ?? undefined : undefined,
    enabled: address !== undefined,
  });
  return { ...query, data: query.data?.pages.flatMap((page) => page.data) };
}
