/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  TELEMETRIA — o motor invisível de inteligência do BUPIN
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *  Como funciona (o ciclo de vida de um evento):
 *
 *   1. A rota /c/$slug chama `initTelemetry()` assim que o cardápio carrega,
 *      registrando tenant e mesa. Isso dispara um `session_start` — mas só
 *      uma vez por aba (flag no sessionStorage), para não inflar a métrica
 *      quando o cliente alterna entre o hub e o feed.
 *
 *   2. Conforme o cliente navega, `track()` enfileira eventos: views de
 *      pratos, swipes, troca de categoria, favoritos, personalizações,
 *      cliques em Wi-Fi/Google. Nada sai do celular na hora.
 *
 *   3. `flush()` drena a fila em lotes para a tabela `telemetry_events`:
 *      - de 4 em 4 segundos (timer), e
 *      - imediatamente quando a aba fica oculta (visibilitychange) — o
 *        cliente pode fechar o cardápio a qualquer momento, então os
 *        últimos gestos não podem esperar o próximo tick.
 *
 *   4. Se o envio falha (rede instável no salão), o lote VOLTA para a
 *      frente da fila, com espera progressiva e até cinco tentativas:
 *      se a aba fechar, perde-se apenas o que estava na fila.
 *
 *  Filtro de atenção (`isValidAttention`): tempos entre 400ms e 120s são
 *  considerados atenção real. Isso descarta scroll acidental (< 400ms) e
 *  celular esquecido aberto em cima da mesa (> 120s) — os dois sujariam
 *  a métrica de tempo médio que o dono vê no painel.
 *
 *  Privacidade: não há identificação do cliente. Cada evento carrega apenas
 *  um `session_id` anônimo (uuid por aba), a mesa e o contexto do gesto.
 */

import { supabase } from "@/integrations/supabase/client";
import { isValidAttention } from "./format";

/** Todos os gestos que o sistema sabe medir. */
type EventType =
  | "session_start" // abertura do cardápio (1x por aba)
  | "product_view" // prato em foco ≥65% da tela, com duração de atenção
  | "swipe" // rolagem entre pratos (frente/trás)
  | "category_change" // clique numa pílula de categoria
  | "favorite" // coração ativado
  | "customize_open" // abertura da gaveta "Deixe do seu jeito"
  | "wifi_open" // abertura do modal de Wi-Fi
  | "review_click" // clique em "Avaliar no Google"
  | "modifier_select"; // adicional marcado/desmarcado na personalização

type Ctx = { tenantId: string; tableRef: string | null };

type PendingEvent = { row: Record<string, unknown>; queuedAt: number; attempts: number };
const MAX_QUEUE = 200;
const MAX_BATCH = 50;
const MAX_AGE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;
let ctx: Ctx | null = null;
let queue: PendingEvent[] = [];
let timer: ReturnType<typeof setInterval> | null = null;
let sending = false;
let nextAttempt = 0;
let failures = 0;
let memorySession: string | null = null;
const startedTenants = new Set<string>();

/** Mantém o cardápio utilizável quando o navegador bloqueia sessionStorage. */
export function getSessionId(): string {
  if (memorySession) return memorySession;
  try {
    memorySession = sessionStorage.getItem("sf_session") || crypto.randomUUID();
    sessionStorage.setItem("sf_session", memorySession);
  } catch {
    memorySession ??= crypto.randomUUID();
  }
  return memorySession;
}

export function initTelemetry(c: Ctx) {
  ctx = c;
  if (!timer) {
    timer = setInterval(() => void flush(), 4000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") void flush();
    });
  }
  const key = "sf_started_" + c.tenantId;
  if (startedTenants.has(c.tenantId)) return;
  startedTenants.add(c.tenantId);
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    /* A memória da aba evita duplicar a sessão. */
  }
  track("session_start");
}

export function track(
  event_type: EventType,
  data: {
    product_id?: string;
    category_id?: string | null;
    duration_ms?: number;
    metadata?: Record<string, unknown>;
  } = {},
) {
  if (!ctx) return;
  if (
    event_type === "product_view" &&
    (data.duration_ms == null || !isValidAttention(data.duration_ms))
  )
    return;
  queue.push({
    queuedAt: Date.now(),
    attempts: 0,
    row: {
      tenant_id: ctx.tenantId,
      session_id: getSessionId(),
      table_ref: ctx.tableRef,
      event_type,
      product_id: data.product_id ?? null,
      category_id: data.category_id ?? null,
      duration_ms: data.duration_ms != null ? Math.round(data.duration_ms) : null,
      metadata: data.metadata ?? {},
    },
  });
  queue = queue.slice(-MAX_QUEUE);
  if (event_type !== "product_view") void flush();
}

/** Uma requisição por vez, até 5 tentativas por evento e espera progressiva. */
export async function flush() {
  if (sending || Date.now() < nextAttempt) return;
  queue = queue.filter(
    (event) => Date.now() - event.queuedAt < MAX_AGE_MS && event.attempts < MAX_ATTEMPTS,
  );
  if (!queue.length) return;
  const batch = queue.splice(0, MAX_BATCH);
  sending = true;
  try {
    const { error } = await supabase
      .from("telemetry_events")
      .insert(batch.map((event) => event.row) as never);
    if (error) throw error;
    failures = 0;
    nextAttempt = 0;
  } catch {
    failures += 1;
    nextAttempt = Date.now() + Math.min(60_000, 3000 * 2 ** Math.min(failures - 1, 5));
    for (const event of batch) event.attempts += 1;
    queue = [...batch.filter((event) => event.attempts < MAX_ATTEMPTS), ...queue].slice(-MAX_QUEUE);
  } finally {
    sending = false;
  }
}
