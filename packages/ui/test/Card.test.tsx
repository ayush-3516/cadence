import { describe, expect, it, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Card } from "../src/Card.js";

describe("Card", () => {
  // @testing-library/react's auto-cleanup relies on globalThis.afterEach,
  // which isn't registered here since this project's vitest config doesn't
  // set test.globals: true. Without explicit cleanup, the first test's DOM
  // leaks into the second (both render text "Hello").
  afterEach(() => {
    cleanup();
  });

  it("renders children inside an elevated surface", () => {
    render(<Card>Hello</Card>);
    const el = screen.getByText("Hello");
    expect(el.className).toContain("rounded-lg");
    expect(el.className).toContain("border");
    expect(el.className).toContain("shadow-sm");
  });

  it("appends a caller-supplied className", () => {
    render(<Card className="grid grid-cols-4">Hello</Card>);
    expect(screen.getByText("Hello").className).toContain("grid-cols-4");
  });
});
