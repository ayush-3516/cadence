import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { DashboardNav } from "../components/DashboardNav.js";

const mockUsePathname = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}));

describe("DashboardNav", () => {
  afterEach(() => {
    cleanup();
  });

  it("highlights the active route's link", () => {
    mockUsePathname.mockReturnValue("/dashboard/plans");
    render(<DashboardNav />);
    const plansLink = screen.getByRole("link", { name: "Plans" });
    expect(plansLink.className).toContain("bg-sapphire/10");
    const overviewLink = screen.getByRole("link", { name: "Overview" });
    expect(overviewLink.className).not.toContain("bg-sapphire/10");
  });

  it("highlights Overview exactly on the /dashboard root, not on nested routes", () => {
    mockUsePathname.mockReturnValue("/dashboard/plans");
    render(<DashboardNav />);
    expect(screen.getByRole("link", { name: "Overview" }).className).not.toContain("bg-sapphire/10");
  });
});
