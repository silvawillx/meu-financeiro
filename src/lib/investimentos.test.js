import { describe, it, expect } from "vitest";
import { calcularAtivo, diasDesde, aplicarMercado, aliquotaIR, ehTickerEUA } from "./investimentos.js";

const HOJE = "2026-11-22";

describe("calcularAtivo", () => {
  it("ação: quantidade x cotação, comparada ao preço médio", () => {
    const a = { tipo: "acao", ticker: "PETR4", quantidade: 100, precoMedio: 30 };
    const r = calcularAtivo(a, { cotacoes: { PETR4: { preco: 35 } } }, HOJE);
    expect(r).toMatchObject({ investido: 3000, atual: 3500, semCotacao: false });
  });
  it("ação sem cotação usa o preço médio", () => {
    const r = calcularAtivo({ tipo: "acao", ticker: "XPTO3", quantidade: 10, precoMedio: 5 }, {}, HOJE);
    expect(r).toMatchObject({ investido: 50, atual: 50, semCotacao: true });
  });
  it("CDB a 100% do CDI de 10% a.a. rende 10% bruto em 1 ano", () => {
    const a = { tipo: "cdb", percCDI: 100, descontaIR: false, movimentos: [{ tipo: "aporte", valor: 1000, data: "2025-11-22" }] };
    const r = calcularAtivo(a, { cdiAnual: 10 }, HOJE);
    expect(r.investido).toBe(1000);
    expect(r.atual).toBeCloseTo(1100, 0);
    expect(r.estimado).toBe(true);
  });
  it("a % do CDI maior rende mais", () => {
    const mov = [{ tipo: "aporte", valor: 1000, data: "2025-11-22" }];
    const a100 = calcularAtivo({ tipo: "cdb", percCDI: 100, movimentos: mov }, { cdiAnual: 10 }, HOJE).atual;
    const a110 = calcularAtivo({ tipo: "cdb", percCDI: 110, movimentos: mov }, { cdiAnual: 10 }, HOJE).atual;
    expect(a110).toBeGreaterThan(a100);
  });
  it("resgate diminui o investido", () => {
    const a = { tipo: "cdi", movimentos: [{ tipo: "aporte", valor: 1000, data: HOJE }, { tipo: "resgate", valor: 300, data: HOJE }] };
    expect(calcularAtivo(a, { cdiAnual: 10 }, HOJE).investido).toBe(700);
  });
  it("sem CDI mostra só o valor aplicado; valor manual vence a estimativa", () => {
    const mov = [{ tipo: "aporte", valor: 500, data: "2026-01-01" }];
    expect(calcularAtivo({ tipo: "cdb", movimentos: mov }, {}, HOJE)).toMatchObject({ atual: 500, semCDI: true });
    expect(calcularAtivo({ tipo: "cdb", movimentos: mov, valorAtualManual: 620 }, { cdiAnual: 10 }, HOJE)).toMatchObject({ atual: 620, manual: true });
  });
  it("diasDesde conta dias corridos", () => {
    expect(diasDesde("2026-11-12", HOJE)).toBe(10);
  });

  it("CDB desconta IR pela tabela regressiva (365 dias = 17,5% do rendimento)", () => {
    const a = { tipo: "cdb", percCDI: 100, movimentos: [{ tipo: "aporte", valor: 1000, data: "2025-11-22" }] };
    const r = calcularAtivo(a, { cdiAnual: 10 }, HOJE);
    expect(r.bruto).toBeCloseTo(1100, 0);
    expect(r.ir).toBeCloseTo(17.5, 0);
    expect(r.atual).toBeCloseTo(1082.5, 0); // se resgatasse hoje
    expect(r.descontaIR).toBe(true);
  });
  it("a caixinha (tipo cdi) não desconta IR por padrão, mas pode ser ligado", () => {
    const mov = [{ tipo: "aporte", valor: 1000, data: "2026-05-22" }]; // ~184 dias
    expect(calcularAtivo({ tipo: "cdi", movimentos: mov }, { cdiAnual: 10 }, HOJE).ir).toBe(0);
    const com = calcularAtivo({ tipo: "cdi", descontaIR: true, movimentos: mov }, { cdiAnual: 10 }, HOJE);
    expect(com.ir).toBeGreaterThan(0);
    expect(com.atual).toBeLessThan(com.bruto);
  });
  it("tabela regressiva do IR", () => {
    expect([aliquotaIR(30), aliquotaIR(180), aliquotaIR(181), aliquotaIR(360), aliquotaIR(500), aliquotaIR(721)]).toEqual([0.225, 0.225, 0.2, 0.2, 0.175, 0.15]);
  });
  it("resgate consome os aportes mais antigos primeiro (IR do que sobrou é o dos mais novos)", () => {
    const a = { tipo: "cdb", percCDI: 100, movimentos: [
      { tipo: "aporte", valor: 1000, data: "2024-11-22" }, { tipo: "aporte", valor: 1000, data: "2026-11-01" }, { tipo: "resgate", valor: 1000, data: "2026-11-10" },
    ] };
    const r = calcularAtivo(a, { cdiAnual: 10 }, HOJE);
    expect(r.investido).toBe(1000);
    expect(r.bruto).toBeCloseTo(1000 * Math.pow(1.1, 21 / 365), 2); // só o aporte novo, de 21 dias
  });
  it("ações dos EUA: converte pelo dólar e mostra a variação do dia", () => {
    const a = { tipo: "acao", ticker: "AAPL", quantidade: 2, precoMedio: 180 };
    const m = { dolar: 5, cotacoes: { AAPL: { preco: 200, anterior: 195, variacao: 0.0256, moeda: "USD" } } };
    const r = calcularAtivo(a, m, HOJE);
    expect(r).toMatchObject({ moeda: "USD", investido: 1800, atual: 2000, deltaDia: 50, semDolar: false });
    expect(r.variacao).toBeCloseTo(0.0256, 4);
  });
  it("ação dos EUA sem dólar carregado ainda avisa em vez de inventar valor", () => {
    const r = calcularAtivo({ tipo: "acao", ticker: "AAPL", quantidade: 2, precoMedio: 180 }, {}, HOJE);
    expect(r).toMatchObject({ semDolar: true, atual: 0, investido: 0 });
  });
  it("ação da B3 mostra a variação do dia em reais", () => {
    const m = { cotacoes: { PETR4: { preco: 35.2, anterior: 34.8, variacao: 0.0115, moeda: "BRL" } } };
    const r = calcularAtivo({ tipo: "acao", ticker: "PETR4", quantidade: 100, precoMedio: 30 }, m, HOJE);
    expect(r.deltaDia).toBeCloseTo(40, 5);
    expect(r.moeda).toBe("BRL");
  });
  it("ehTickerEUA separa B3 de Estados Unidos", () => {
    expect([ehTickerEUA("PETR4"), ehTickerEUA("KLBN11"), ehTickerEUA("AAPL34"), ehTickerEUA("AAPL"), ehTickerEUA("msft")]).toEqual([false, false, false, true, true]);
  });
});

describe("aplicarMercado", () => {
  const resp = { ok: true, em: "2026-11-22T15:00:00.000Z", cotacoes: { PETR4: { preco: 35.2, anterior: 34.8, variacao: 0.0115, moeda: "BRL", fonte: "yahoo" } }, indicadores: { cdiAnual: 14.9, selicMeta: 15, ipca12m: 4.9, dolar: 5.42 }, erros: {} };
  it("guarda cotações e indicadores e a hora da atualização", () => {
    const r = aplicarMercado({ cotacoes: { VALE3: { preco: 60 } } }, resp, HOJE);
    expect(r.cotacoes.PETR4).toMatchObject({ preco: 35.2, fonte: "yahoo", em: resp.em });
    expect(r.cotacoes.VALE3.preco).toBe(60); // o que já existia continua
    expect(r).toMatchObject({ cdiAnual: 14.9, cdiEm: HOJE, selicMeta: 15, ipca12m: 4.9, dolar: 5.42, atualizadoEm: resp.em });
  });
  it("resposta com erro não mexe no que já estava salvo", () => {
    const antes = { cdiAnual: 14, cotacoes: {} };
    expect(aplicarMercado(antes, { ok: false, erro: "x" }, HOJE)).toBe(antes);
    expect(aplicarMercado(antes, null, HOJE)).toBe(antes);
  });
  it("indicador que não veio mantém o valor anterior", () => {
    const r = aplicarMercado({ dolar: 5.1, cdiAnual: 14 }, { ok: true, em: "x", cotacoes: {}, indicadores: { cdiAnual: 14.9 } }, HOJE);
    expect(r.dolar).toBe(5.1);
    expect(r.cdiAnual).toBe(14.9);
  });
});
