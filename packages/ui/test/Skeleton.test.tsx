import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { Skeleton } from "../src/Skeleton.js";

describe("Skeleton", () => {
  it("renders a pulsing placeholder with default sizing", () => {
    const { container } = render(<Skeleton />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).toContain("animate-pulse");
    expect(el.className).toContain("w-full");
    expect(el.className).toContain("h-4");
  });

  it("accepts custom width/height Tailwind classes", () => {
    const { container } = render(<Skeleton width="w-24" height="h-10" />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).toContain("w-24");
    expect(el.className).toContain("h-10");
  });
});
