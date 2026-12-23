import { useInfiniteQuery } from "@tanstack/react-query";
import { apiFetch } from "../apiFetch.js";

interface PageEnvelope<T> {
  data: T[];
  has_more: boolean;
  next_cursor: string | null;
}

export function useApiList<T>(queryKey: readonly string[], path: string) {
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) => apiFetch(`${path}${pageParam ? `?starting_after=${encodeURIComponent(pageParam)}` : ""}`, { signal }) as Promise<PageEnvelope<T>>,
    getNextPageParam: (page) => page.has_more ? page.next_cursor ?? undefined : undefined,
  });
  return { ...query, data: query.data?.pages.flatMap((page) => page.data) };
}
