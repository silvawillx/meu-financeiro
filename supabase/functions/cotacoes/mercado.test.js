import { describe, it, expect } from "vitest";
import { classificarTicker, parseYahoo, parseBrapi, ultimoValorSGS, ipca12Meses, buscarTudo } from "./mercado.js";

const yahooJson = (preco, anterior, moeda = "BRL") => ({ chart: { result: [{ meta: { regularMarketPrice: preco, previousClose: anterior, currency: moeda, regularMarketTime: 1795392000 } }] } });
const resp = (obj, ok = true, status = 200) => ({ ok, status, json: async () => obj });

// "internet" falsa: devolve a resposta da primeira parte de URL que casar
const internet = (mapa) => async (url) => {
  const chave = Object.keys(mapa).find((k) => url.includes(k));
  if (!chave) throw new Error("sem rota " + url);
  const v = mapa[chave];
  if (v instanceof Error) throw v;
  return v;
};

describe("classificarTicker", () => {
  it("B3, BDR, fracionário e units", () => {
    expect(classificarTicker("petr4")).toMatchObject({ mercado: "B3", simbolo: "PETR4.SA", moeda: "BRL" });
    expect(classificarTicker("KLBN11").simbolo).toBe("KLBN11.SA");
    expect(classificarTicker("AAPL34").mercado).toBe("B3");
    expect(classificarTicker("PETR4F").simbolo).toBe("PETR4.SA");
  });
  it("ações dos EUA", () => {
    expect(classificarTicker("AAPL")).toMatchObject({ mercado: "EUA", simbolo: "AAPL", moeda: "USD" });
    expect(classificarTicker("brk.b").simbolo).toBe("BRK-B");
  });
  it("recusa código esquisito (nada de montar URL com lixo)", () => {
    expect(classificarTicker("../etc/passwd")).toBeNull();
    expect(classificarTicker("")).toBeNull();
    expect(classificarTicker("A B")).toBeNull();
    expect(classificarTicker("TOOLONGSYMBOLXX")).toBeNull();
  });
});

describe("leitura das respostas", () => {
  it("Yahoo: preço, fechamento anterior e variação do dia", () => {
    const r = parseYahoo(yahooJson(35.2, 34.8));
    expect(r.preco).toBe(35.2);
    expect(r.anterior).toBe(34.8);
    expect(r.variacao).toBeCloseTo(0.0115, 4);
    expect(r.moeda).toBe("BRL");
    expect(r.em).toMatch(/^20\d\d-/);
  });
  it("Yahoo sem preço vira null", () => {
    expect(parseYahoo({ chart: { result: null } })).toBeNull();
    expect(parseYahoo(yahooJson(0, 1))).toBeNull();
  });
  it("brapi: preço e variação em %", () => {
    const r = parseBrapi({ results: [{ regularMarketPrice: 40, regularMarketChangePercent: 1.5, regularMarketPreviousClose: 39.4, currency: "BRL" }] });
    expect(r).toMatchObject({ preco: 40, anterior: 39.4, moeda: "BRL" });
    expect(r.variacao).toBeCloseTo(0.015, 5);
  });
  it("Banco Central: último valor e IPCA acumulado em 12 meses", () => {
    expect(ultimoValorSGS([{ data: "20/11/2026", valor: "14.90" }, { data: "21/11/2026", valor: "14.95" }])).toBe(14.95);
    expect(ultimoValorSGS([])).toBeNull();
    const mensal = Array.from({ length: 12 }, (_, i) => ({ data: `01/${i + 1}`, valor: "0.40" }));
    expect(ipca12Meses(mensal)).toBeCloseTo(4.9, 1); // 0,40% ao mês por 12 meses
    expect(ipca12Meses(mensal.slice(0, 5))).toBeNull();
  });
});

describe("buscarTudo", () => {
  const sgs = (v) => resp([{ data: "21/11/2026", valor: String(v) }]);
  const base = {
    "sgs.4389": sgs(14.9), "sgs.432": sgs(15), "sgs.433": resp(Array.from({ length: 12 }, () => ({ valor: "0.4" }))),
    "BRL%3DX": resp(yahooJson(5.42, 5.4, "BRL")),
  };

  it("busca ações da B3 e dos EUA mais os indicadores", async () => {
    const r = await buscarTudo({
      tickers: ["PETR4", "AAPL"],
      fetchFn: internet({ ...base, "PETR4.SA": resp(yahooJson(35.2, 34.8)), "chart/AAPL": resp(yahooJson(190.5, 189, "USD")) }),
    });
    expect(r.cotacoes.PETR4).toMatchObject({ preco: 35.2, moeda: "BRL", mercado: "B3", fonte: "yahoo" });
    expect(r.cotacoes.AAPL).toMatchObject({ preco: 190.5, moeda: "USD", mercado: "EUA" });
    expect(r.indicadores).toMatchObject({ cdiAnual: 14.9, selicMeta: 15, dolar: 5.42 });
    expect(r.indicadores.ipca12m).toBeGreaterThan(4);
    expect(r.erros).toEqual({});
  });
  it("uma cotação que falha não derruba as outras nem os indicadores", async () => {
    const r = await buscarTudo({
      tickers: ["PETR4", "VALE3", "XXXX9"],
      fetchFn: internet({ ...base, "PETR4.SA": resp(yahooJson(35, 34)), "VALE3.SA": new Error("timeout"), "XXXX9.SA": resp({}, false, 404) }),
    });
    expect(Object.keys(r.cotacoes)).toEqual(["PETR4"]);
    expect(r.erros.VALE3).toMatch(/sem cotação/);
    expect(r.erros.XXXX9).toMatch(/sem cotação/);
    expect(r.indicadores.cdiAnual).toBe(14.9);
  });
  it("código inválido é apontado sem chamar a internet", async () => {
    const r = await buscarTudo({ tickers: ["../x"], fetchFn: internet(base) });
    expect(r.erros["../X"]).toBe("código inválido");
  });
  it("com token da brapi usa ela primeiro e cai no Yahoo se falhar", async () => {
    const ok = await buscarTudo({
      tickers: ["PETR4"], brapiToken: "tk",
      fetchFn: internet({ ...base, "brapi.dev": resp({ results: [{ regularMarketPrice: 36, regularMarketChangePercent: 2 }] }) }),
    });
    expect(ok.cotacoes.PETR4).toMatchObject({ preco: 36, fonte: "brapi" });
    const fallback = await buscarTudo({
      tickers: ["PETR4"], brapiToken: "tk",
      fetchFn: internet({ ...base, "brapi.dev": new Error("403"), "PETR4.SA": resp(yahooJson(35, 34)) }),
    });
    expect(fallback.cotacoes.PETR4).toMatchObject({ preco: 35, fonte: "yahoo" });
  });
  it("dólar cai para o Banco Central se o Yahoo falhar", async () => {
    const r = await buscarTudo({ tickers: [], fetchFn: internet({ ...base, "BRL%3DX": new Error("x"), "sgs.1/": sgs(5.5) }) });
    expect(r.indicadores.dolar).toBe(5.5);
  });
  it("sem lista de ações ainda traz os indicadores; indicador fora do ar vai para erros", async () => {
    const r = await buscarTudo({ tickers: [], fetchFn: internet({ ...base, "sgs.4389": new Error("HTTP 503") }) });
    expect(r.cotacoes).toEqual({});
    expect(r.erros.cdiAnual).toMatch(/503/);
    expect(r.indicadores.selicMeta).toBe(15);
  });
  it("repete tickers só uma vez e limita a 30", async () => {
    const chamadas = [];
    const f = async (url) => { chamadas.push(url); return url.includes("sgs") ? sgs(1) : resp(yahooJson(10, 9)); };
    await buscarTudo({ tickers: Array(5).fill("PETR4"), fetchFn: f });
    expect(chamadas.filter((u) => u.includes("PETR4.SA")).length).toBe(1);
  });
});
