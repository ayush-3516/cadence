import { useInfiniteQuery } from "@tanstack/react-query";
import { cadence } from "../cadence-client.js";

export function usePortalSubscriptions(address: string | undefined) {
  const query = useInfiniteQuery({
    queryKey: ["portal", "subscriptions", address],
    initialPageParam: "",
    queryFn: ({ pageParam }) => pageParam ? cadence.customers.subscriptions(address!, { startingAfter: pageParam }) : cadence.customers.subscriptions(address!),
    getNextPageParam: (page) => page.has_more ? page.next_cursor ?? undefined : undefined,
    enabled: address !== undefined,
  });
  return { ...query, data: query.data?.pages.flatMap((page) => page.data) };
}
