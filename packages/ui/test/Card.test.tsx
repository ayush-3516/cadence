import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Card } from "../src/Card.js";

describe("Card", () => {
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
