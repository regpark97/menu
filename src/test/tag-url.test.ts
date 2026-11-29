import { describe, expect, it } from "vitest";
import { safeExternalUrl } from "@/lib/tag-url";
describe("Destinos de tags externas", () => {
  it.each([
    "javascript:alert(1)",
    "data:text/html,test",
    "/admin",
    "https://user:password@example.com",
  ])("recusa %s", (url) => {
    expect(safeExternalUrl(url)).toBeNull();
  });
  it("permite um destino web absoluto", () => {
    expect(safeExternalUrl("https://example.com/menu?t=1")).toBe("https://example.com/menu?t=1");
  });
});
