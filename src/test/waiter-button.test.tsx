import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/hooks/use-menu-language", () => ({
  useMenuLanguage: () => ({ t: (key: string) => key }),
}));
import { WaiterButton } from "@/components/WaiterButton";

afterEach(() => vi.useRealTimers());
describe("Chamada de equipe", () => {
  it("libera o botão depois de receber o cooldown já na primeira chamada", async () => {
    vi.useFakeTimers();
    rpc.mockResolvedValue({ error: { message: "Aguarde alguns instantes" } });
    render(<WaiterButton tenantId="tenant" />);
    fireEvent.click(screen.getByRole("button", { name: "waiterTeam" }));
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "waiterTeam" })[0]!);
    });
    expect(screen.getByRole("button", { name: "waiterBill" })).toBeDisabled();
    await act(async () => {
      vi.advanceTimersByTime(120_000);
    });
    expect(screen.getByRole("button", { name: "waiterBill" })).toBeEnabled();
  });
  it("libera o envio quando a rede lança uma exceção", async () => {
    rpc.mockRejectedValue(new Error("offline"));
    render(<WaiterButton tenantId="tenant" />);
    fireEvent.click(screen.getByRole("button", { name: "waiterTeam" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "waiterBill" }));
    });
    expect(screen.getByRole("button", { name: "waiterBill" })).toBeEnabled();
  });
});
