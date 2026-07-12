import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { DashboardNav } from "../components/DashboardNav.js";

const mockUsePathname = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}));

// Exact class-token membership, not substring containment: the inactive
// treatment is "hover:bg-sapphire/10", which *contains* "bg-sapphire/10" as
// a substring, so a naive .toContain("bg-sapphire/10") false-positives on
// the inactive (hover-only) link too.
function hasClass(el: HTMLElement, className: string): boolean {
  return el.className.split(/\s+/).includes(className);
}

describe("DashboardNav", () => {
  afterEach(() => {
    cleanup();
  });

  it("highlights the active route's link", () => {
    mockUsePathname.mockReturnValue("/dashboard/plans");
    render(<DashboardNav />);
    const plansLink = screen.getByRole("link", { name: "Plans" });
    expect(hasClass(plansLink, "bg-sapphire/10")).toBe(true);
    const overviewLink = screen.getByRole("link", { name: "Overview" });
    expect(hasClass(overviewLink, "bg-sapphire/10")).toBe(false);
  });

  it("highlights Overview exactly on the /dashboard root, not on nested routes", () => {
    mockUsePathname.mockReturnValue("/dashboard/plans");
    render(<DashboardNav />);
    expect(hasClass(screen.getByRole("link", { name: "Overview" }), "bg-sapphire/10")).toBe(false);
  });
});
