// Função "cotacoes": busca no servidor cotações da B3 e dos EUA, dólar, CDI, Selic e IPCA.
// Só atende quem está logado no app (a chave pública sozinha não basta).
import { buscarTudo } from "./mercado.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, erro: "use POST" }, 405);

  try {
    // O gateway aceitaria a chave pública (anon); aqui exigimos um usuário de verdade.
    const quem = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
      headers: { Authorization: req.headers.get("Authorization") ?? "", apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "" },
    });
    if (!quem.ok) return json({ ok: false, erro: "não autorizado" }, 401);

    let corpo: { tickers?: unknown } = {};
    try { corpo = await req.json(); } catch { /* corpo vazio: só indicadores */ }
    const tickers = Array.isArray(corpo.tickers) ? corpo.tickers.map(String).slice(0, 30) : [];

    // BRAPI_TOKEN é opcional (secret do projeto): com ele a brapi vira a 1ª fonte das ações da B3.
    const resultado = await buscarTudo({ tickers, fetchFn: fetch, brapiToken: Deno.env.get("BRAPI_TOKEN") ?? "" });
    return json(resultado);
  } catch (e) {
    return json({ ok: false, erro: e instanceof Error ? e.message : "erro inesperado" }, 500);
  }
});
