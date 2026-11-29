import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const insert = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ insert }) } }));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  insert.mockReset().mockResolvedValue({ error: null });
  sessionStorage.clear();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Telemetria resiliente", () => {
  it("mantém a sessão em memória se o armazenamento estiver bloqueado", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw Error("blocked");
    });
    const telemetry = await import("@/lib/telemetry");
    telemetry.initTelemetry({ tenantId: "t", tableRef: null });
    const id = telemetry.getSessionId();
    expect(telemetry.getSessionId()).toBe(id);
    telemetry.initTelemetry({ tenantId: "t", tableRef: null });
    await telemetry.flush();
    expect(insert).toHaveBeenCalledOnce();
  });
  it("encerra as tentativas de um lote após cinco falhas", async () => {
    insert.mockRejectedValue(Error("offline"));
    const telemetry = await import("@/lib/telemetry");
    telemetry.initTelemetry({ tenantId: "t", tableRef: null });
    await vi.advanceTimersByTimeAsync(240_000);
    expect(insert).toHaveBeenCalledTimes(5);
  });
  it("limita a fila e não envia requisições simultâneas", async () => {
    let finish!: (value: { error: null }) => void;
    insert.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const telemetry = await import("@/lib/telemetry");
    telemetry.initTelemetry({ tenantId: "t", tableRef: null });
    for (let index = 0; index < 300; index++) telemetry.track("favorite");
    expect(insert).toHaveBeenCalledOnce();
    finish({ error: null });
    await Promise.resolve();
    await Promise.resolve();
    for (let index = 0; index < 5; index++) await telemetry.flush();
    const sent = insert.mock.calls.flatMap((call) => call[0] as unknown[]);
    expect(sent).toHaveLength(201);
    expect(insert.mock.calls.every((call) => call[0].length <= 50)).toBe(true);
  });
});
