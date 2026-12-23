import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import AnalyticsPage from "../app/(dashboard)/dashboard/analytics/page.js";

const hooks = vi.hoisted(() => ({ mrr: vi.fn(), churn: vi.fn(), cohorts: vi.fn() }));
vi.mock("../lib/hooks/useMrr.js", () => ({ useMrr: hooks.mrr }));
vi.mock("../lib/hooks/useChurn.js", () => ({ useChurn: hooks.churn }));
vi.mock("../lib/hooks/useCohorts.js", () => ({ useCohorts: hooks.cohorts }));

beforeEach(() => {
  hooks.mrr.mockReturnValue({ data: [], isLoading: false, error: null });
  hooks.churn.mockReturnValue({ data: { churn_rate: 0, revenue_churn: 0 }, isLoading: false, error: null });
  hooks.cohorts.mockReturnValue({ data: [], isLoading: false, error: null });
});
afterEach(() => cleanup());

describe("AnalyticsPage", () => {
  it("explains empty charts and retention instead of rendering blank visualizations", () => {
    render(<AnalyticsPage />);
    expect(screen.getByText(/No revenue history yet/)).toBeDefined();
    expect(screen.getByText(/No cohorts yet/)).toBeDefined();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("aligns differing cohort offsets under their correct month headings", () => {
    hooks.cohorts.mockReturnValue({ data: [
      { cohort: "2026-10", cohort_size: 10, offsets: [{ month: 0, retention_pct: 1 }, { month: 2, retention_pct: 0.6 }] },
      { cohort: "2026-11", cohort_size: 5, offsets: [{ month: 0, retention_pct: 1 }, { month: 1, retention_pct: 0.8 }] },
    ] });
    render(<AnalyticsPage />);
    expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Cohort", "Size", "M0", "M1", "M2"]);
    const rows = screen.getAllByRole("row");
    expect(within(rows[1]).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["10", "100%", "—", "60%"]);
    expect(within(rows[2]).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["5", "100%", "80%", "—"]);
  });

  it("offers a retry when revenue cannot load", () => {
    const refetch = vi.fn();
    hooks.mrr.mockReturnValue({ error: new Error("Offline"), refetch });
    render(<AnalyticsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Retry revenue" }));
    expect(refetch).toHaveBeenCalledOnce();
  });
});
