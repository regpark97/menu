import { readFile } from "node:fs/promises";

// Apenas URL e chave PUBLICÁVEL, com os mesmos privilégios do visitante.
const config = JSON.parse(await readFile(new URL("./public-supabase.json", import.meta.url)));
const url = process.env.SUPABASE_URL || config.url;
const key = process.env.SUPABASE_PUBLISHABLE_KEY || config.publishableKey;
const response = await fetch(`${url}/rest/v1/public_menu?select=id,slug&limit=1`, {
  headers: { apikey: key },
  signal: AbortSignal.timeout(20_000),
});
if (!response.ok) throw new Error(`Consulta ao Supabase falhou: HTTP ${response.status}`);
const rows = await response.json();
if (!Array.isArray(rows) || rows.length === 0 || !rows[0].id || !rows[0].slug) {
  throw new Error("Nenhum cardápio ativo encontrado. Confira o banco e as views públicas.");
}
console.log("Supabase respondeu à consulta real de um cardápio ativo.");
