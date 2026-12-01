// Busca de dados de mercado para a função "cotacoes" do Supabase (roda no servidor).
// Fica em JavaScript puro e recebe o "fetch" de fora para poder ser testada sem internet.

const UA = "Mozilla/5.0 (compatible; MeuFinanceiro/1.0)";

// B3: PETR4, VALE3, KLBN11, BOVA11, AAPL34 (BDR), PETR4F (fracionário). EUA: AAPL, MSFT, BRK-B.
export function classificarTicker(entrada) {
  const t = String(entrada || "").trim().toUpperCase();
  if (!/^[A-Z0-9.\-]{1,12}$/.test(t)) return null;
  const b3 = t.match(/^([A-Z]{4}\d{1,2})F?$/);
  if (b3) return { ticker: t, mercado: "B3", simbolo: `${b3[1]}.SA`, moeda: "BRL" };
  if (/^[A-Z]{1,5}([.\-][A-Z])?$/.test(t)) return { ticker: t, mercado: "EUA", simbolo: t.replace(".", "-"), moeda: "USD" };
  return null;
}

// Resposta do Yahoo Finance (gráfico de 1 dia): preço atual e fechamento anterior.
export function parseYahoo(json) {
  const m = json?.chart?.result?.[0]?.meta;
  const preco = Number(m?.regularMarketPrice);
  if (!(preco > 0)) return null;
  const anterior = Number(m.previousClose ?? m.chartPreviousClose);
  return {
    preco,
    anterior: anterior > 0 ? anterior : null,
    variacao: anterior > 0 ? preco / anterior - 1 : null,
    moeda: m.currency || null,
    em: m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString() : null,
  };
}

// Resposta da brapi (cotações da B3).
export function parseBrapi(json) {
  const r = json?.results?.[0];
  const preco = Number(r?.regularMarketPrice);
  if (!(preco > 0)) return null;
  const pct = Number(r.regularMarketChangePercent);
  const anterior = Number(r.regularMarketPreviousClose);
  return {
    preco,
    anterior: anterior > 0 ? anterior : null,
    variacao: Number.isFinite(pct) ? pct / 100 : null,
    moeda: r.currency || "BRL",
    em: r.regularMarketTime || null,
  };
}

// Séries do Banco Central (SGS): [{"data":"21/11/2026","valor":"14.90"}]
export function ultimoValorSGS(json) {
  const v = parseFloat(Array.isArray(json) ? json[json.length - 1]?.valor : NaN);
  return Number.isFinite(v) ? v : null;
}

// IPCA mensal (série 433): acumula os 12 últimos meses.
export function ipca12Meses(json) {
  if (!Array.isArray(json) || json.length < 12) return null;
  const meses = json.slice(-12).map((x) => parseFloat(x.valor));
  if (meses.some((v) => !Number.isFinite(v))) return null;
  return Math.round((meses.reduce((acc, v) => acc * (1 + v / 100), 1) - 1) * 10000) / 100;
}

export async function buscarTudo({ tickers = [], fetchFn, brapiToken = "", agora = () => new Date().toISOString() }) {
  const pegarJson = async (url) => {
    const r = await fetchFn(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };
  const yahoo = async (simbolo) => parseYahoo(await pegarJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(simbolo)}?interval=1d&range=1d`));
  const brapi = async (ticker) => parseBrapi(await pegarJson(`https://brapi.dev/api/quote/${encodeURIComponent(ticker.replace(/F$/, ""))}?token=${encodeURIComponent(brapiToken)}`));
  const sgs = (serie, n = 1) => pegarJson(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${serie}/dados/ultimos/${n}?formato=json`);

  const cotacoes = {};
  const erros = {};
  const lista = [...new Set(tickers.map((t) => String(t || "").trim().toUpperCase()))].filter(Boolean).slice(0, 30);

  await Promise.all(lista.map(async (t) => {
    const c = classificarTicker(t);
    if (!c) { erros[t] = "código inválido"; return; }
    let dado = null, fonte = null;
    if (c.mercado === "B3" && brapiToken) {
      try { dado = await brapi(c.ticker); fonte = "brapi"; } catch (e) { /* tenta o Yahoo */ }
    }
    if (!dado) {
      try { dado = await yahoo(c.simbolo); fonte = "yahoo"; } catch (e) { erros[t] = `sem cotação (${e.message})`; return; }
    }
    if (!dado) { erros[t] = "sem cotação"; return; }
    cotacoes[t] = { ...dado, moeda: dado.moeda || c.moeda, mercado: c.mercado, fonte };
  }));

  const indicadores = {};
  const tarefas = {
    cdiAnual: async () => ultimoValorSGS(await sgs(4389)),
    selicMeta: async () => ultimoValorSGS(await sgs(432)),
    ipca12m: async () => ipca12Meses(await sgs(433, 12)),
    dolar: async () => {
      try { const d = await yahoo("BRL=X"); if (d) return d.preco; } catch (e) { /* tenta o Banco Central */ }
      return ultimoValorSGS(await sgs(1)); // dólar comercial (venda)
    },
  };
  await Promise.all(Object.entries(tarefas).map(async ([nome, fn]) => {
    try { const v = await fn(); if (v !== null && v !== undefined) indicadores[nome] = v; else erros[nome] = "indisponível"; }
    catch (e) { erros[nome] = e.message; }
  }));

  return { ok: true, em: agora(), cotacoes, indicadores, erros };
}
