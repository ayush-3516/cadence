import { describe, expect, it, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { EmptyState } from "../src/EmptyState.js";

describe("EmptyState", () => {
  afterEach(() => cleanup());

  it("renders heading and description", () => {
    render(<EmptyState heading="No plans yet" description="Create your first plan to get started." />);
    expect(screen.getByText("No plans yet")).toBeDefined();
    expect(screen.getByText("Create your first plan to get started.")).toBeDefined();
  });

  it("omits the CTA link when no action is supplied", () => {
    render(<EmptyState heading="No plans yet" description="Create your first plan to get started." />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders a CTA link when an action is supplied", () => {
    render(<EmptyState heading="No plans yet" description="Create one." action={{ label: "New Plan", href: "/dashboard/plans/new" }} />);
    const link = screen.getByRole("link", { name: "New Plan" });
    expect(link.getAttribute("href")).toBe("/dashboard/plans/new");
  });
});
