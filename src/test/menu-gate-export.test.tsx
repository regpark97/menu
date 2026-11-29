import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Tables } from "@/integrations/supabase/types";
const mocks = vi.hoisted(() => ({ range: vi.fn(), csv: vi.fn(() => "csv") }));
const lead = {
  id: "a",
  full_name: "Cliente Teste",
  whatsapp: "11999999999",
  created_at: "2026-11-29T12:00:00Z",
};
vi.mock("@/lib/leads-csv", () => ({ leadsToCsv: mocks.csv }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        lte: () => builder,
        order: () => builder,
        limit: async () => ({ data: [lead], error: null }),
        range: mocks.range,
      };
      return builder;
    },
  },
}));
import { MenuGateAdminCard } from "@/components/MenuGateAdminCard";
afterEach(() => vi.restoreAllMocks());
describe("Exportação completa de contatos", () => {
  it("busca todas as páginas, independentemente dos 50 contatos da tela", async () => {
    const rows = Array.from({ length: 501 }, (_, i) => ({ ...lead, id: String(i) }));
    mocks.range
      .mockResolvedValueOnce({ data: rows.slice(0, 500), error: null })
      .mockResolvedValueOnce({ data: rows.slice(500), error: null });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:csv");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MenuGateAdminCard
          tenant={{ id: "t", slug: "moinho", menu_gate_enabled: false } as Tables<"tenants">}
        />
      </QueryClientProvider>,
    );
    await screen.findByText("Cliente Teste");
    fireEvent.click(screen.getByRole("button", { name: /Baixar todos os contatos/ }));
    await waitFor(() => expect(mocks.csv).toHaveBeenCalledWith(rows));
    expect(mocks.range).toHaveBeenNthCalledWith(1, 0, 499);
    expect(mocks.range).toHaveBeenNthCalledWith(2, 500, 999);
  });
});
