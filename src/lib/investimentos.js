import { hojeISO } from "./datas.js";

export const TIPOS_INVEST = [
  { id: "acao", nome: "Ação / FII / EUA", cor: "#2F5D8A" },
  { id: "cdb", nome: "CDB / renda fixa", cor: "#3E6F5C" },
  { id: "cdi", nome: "Conta/caixinha (CDI)", cor: "#C98A3A" },
  { id: "outro", nome: "Outro", cor: "#6B6459" },
];

export const diasDesde = (iso, hoje = hojeISO()) => Math.max(0, Math.round((new Date(hoje + "T00:00:00") - new Date(iso + "T00:00:00")) / 86400000));

// Ticker brasileiro (PETR4, KLBN11, BOVA11, AAPL34) ou americano (AAPL, MSFT)?
export const ehTickerEUA = (t) => !!t && !/^[A-Z]{4}\d{1,2}F?$/.test(String(t).trim().toUpperCase());

// Tabela regressiva do IR sobre o rendimento: quanto mais tempo aplicado, menor a alíquota.
export const aliquotaIR = (dias) => (dias <= 180 ? 0.225 : dias <= 360 ? 0.2 : dias <= 720 ? 0.175 : 0.15);

// Junta a resposta da função "cotacoes" (servidor) com o que o app já tinha guardado.
export function aplicarMercado(mercado = {}, resposta, hoje = hojeISO()) {
  if (!resposta?.ok) return mercado;
  const novo = { ...mercado, cotacoes: { ...(mercado.cotacoes || {}) } };
  for (const [t, c] of Object.entries(resposta.cotacoes || {})) {
    novo.cotacoes[t] = { preco: c.preco, anterior: c.anterior ?? null, variacao: c.variacao ?? null, moeda: c.moeda || "BRL", fonte: c.fonte || null, em: resposta.em };
  }
  const i = resposta.indicadores || {};
  if (i.cdiAnual != null) { novo.cdiAnual = i.cdiAnual; novo.cdiEm = hoje; }
  if (i.selicMeta != null) novo.selicMeta = i.selicMeta;
  if (i.ipca12m != null) novo.ipca12m = i.ipca12m;
  if (i.dolar != null) novo.dolar = i.dolar;
  novo.atualizadoEm = resposta.em;
  return novo;
}

// Calcula quanto foi investido e quanto vale hoje.
// - Ações: quantidade x cotação (dos EUA, convertida pelo dólar); mostra a variação do dia.
// - Renda fixa: estimativa pelo CDI aporte a aporte; com IR estimado (tabela regressiva), é o valor se resgatasse hoje.
export function calcularAtivo(a, mercado, hoje = hojeISO()) {
  if (a.tipo === "acao") {
    const ticker = (a.ticker || "").toUpperCase();
    const cot = mercado?.cotacoes?.[ticker];
    const eua = cot ? cot.moeda === "USD" : ehTickerEUA(ticker);
    const fx = eua ? mercado?.dolar || 0 : 1; // sem dólar ainda: não dá para converter
    const qtd = a.quantidade || 0;
    const preco = cot?.preco ?? a.precoMedio ?? 0;
    const deltaDia = cot?.anterior ? qtd * (cot.preco - cot.anterior) * fx : 0;
    return {
      investido: qtd * (a.precoMedio || 0) * fx, atual: qtd * preco * fx, preco, moeda: eua ? "USD" : "BRL", dolar: eua ? mercado?.dolar || null : null,
      semCotacao: !cot, semDolar: eua && !mercado?.dolar, variacao: cot?.variacao ?? null, deltaDia, fonte: cot?.fonte || null,
    };
  }

  // aportes em fila: um resgate consome primeiro os aportes mais antigos
  const lotes = [];
  [...(a.movimentos || [])].sort((x, y) => (x.data < y.data ? -1 : 1)).forEach((m) => {
    if (m.tipo === "aporte") { lotes.push({ valor: m.valor, data: m.data }); return; }
    let resto = m.valor;
    for (const l of lotes) { const t = Math.min(l.valor, resto); l.valor -= t; resto -= t; if (resto <= 0) break; }
  });
  const investido = lotes.reduce((s, l) => s + l.valor, 0);

  if (a.valorAtualManual !== undefined && a.valorAtualManual !== null && a.valorAtualManual !== "") {
    return { investido, atual: Number(a.valorAtualManual), manual: true };
  }
  const cdi = mercado?.cdiAnual;
  if (a.tipo === "outro" || !cdi) return { investido, atual: investido, semCDI: a.tipo !== "outro" };

  const taxa = (cdi / 100) * ((a.percCDI || 100) / 100);
  const descontaIR = a.descontaIR ?? a.tipo === "cdb"; // CDB paga IR no resgate; a caixinha em geral já mostra o saldo líquido
  let bruto = 0, ir = 0;
  for (const l of lotes) {
    const dias = diasDesde(l.data, hoje);
    const valorBruto = l.valor * Math.pow(1 + taxa, dias / 365);
    bruto += valorBruto;
    if (descontaIR) ir += (valorBruto - l.valor) * aliquotaIR(dias);
  }
  return { investido, atual: bruto - ir, bruto, ir, estimado: true, descontaIR };
}
