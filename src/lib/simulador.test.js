import { describe, it, expect } from "vitest";
import { calcularParcela, estimarRenda, fixosDoMes, simularCompra, REGRAS } from "./simulador.js";

const HOJE = "2026-11-22";
const contas = [{ id: "a", saldoInicial: 3000 }];
let n = 0;
const L = (o) => ({ id: `l${++n}`, contaId: "a", tipo: "despesa", status: "Pago", valor: 10, data: "2026-11-01", ...o });
const salario = { id: "rs", tipo: "receita", descricao: "Salário", categoria: "Salário", valor: 3000, diaDoMes: 5, contaId: "a", ultimoMesGerado: "2026-11" };
const aluguel = { id: "ra", tipo: "despesa", descricao: "Aluguel", categoria: "Moradia", valor: 900, diaDoMes: 8, contaId: "a", ultimoMesGerado: "2026-11" };
const cenario = { contas, lancamentos: [], recorrentes: [salario, aluguel], hoje: HOJE };

describe("calcularParcela", () => {
  it("sem juros divide; com juros usa a tabela Price", () => {
    expect(calcularParcela(1200, 12, 0)).toBe(100);
    expect(calcularParcela(1000, 12, 2)).toBeCloseTo(94.56, 2); // 2% ao mês
    expect(calcularParcela(500, 1, 5)).toBeGreaterThan(0);
  });
});

describe("estimarRenda e fixosDoMes", () => {
  it("usa as entradas recorrentes; sem elas, a média dos 3 últimos meses", () => {
    expect(estimarRenda({ lancamentos: [], recorrentes: [salario], hoje: HOJE })).toEqual({ valor: 3000, fonte: "recorrentes" });
    const ls = [L({ tipo: "receita", valor: 2000, data: "2026-10-05" }), L({ tipo: "receita", valor: 3000, data: "2026-09-05" })];
    expect(estimarRenda({ lancamentos: ls, recorrentes: [], hoje: HOJE })).toEqual({ valor: 2500, fonte: "media" });
    expect(estimarRenda({ lancamentos: [], recorrentes: [], hoje: HOJE })).toEqual({ valor: null, fonte: "nenhuma" });
  });
  it("fixos do mês = recorrentes + parcelas, inclusive as não geradas", () => {
    const ls = [L({ valor: 95, data: "2026-12-05", parcelaInfo: { atual: 2, total: 8 }, status: "A pagar" }), L({ valor: 500, data: "2026-12-12" })];
    expect(fixosDoMes({ lancamentos: ls, recorrentes: [aluguel], mes: "2026-12" })).toBe(995); // 900 + 95 (o gasto avulso de 500 não é fixo)
  });
});

describe("simularCompra", () => {
  it("compra pequena à vista: pode", () => {
    const r = simularCompra({ ...cenario, valor: 300 }); // 10% da renda de R$ 3.000
    expect(r.veredito).toBe("ok");
    expect(r.pesoRenda).toBeCloseTo(0.1, 5);
    expect(r.renda).toBe(3000);
    expect(r.fonteRenda).toBe("recorrentes");
  });
  it("compra grande à vista: melhor esperar (passa do dobro do limite)", () => {
    const r = simularCompra({ ...cenario, valor: 1500 }); // 50% da renda
    expect(r.veredito).toBe("nao");
    expect(r.motivos.some((m) => /dobro/.test(m.texto))).toBe(true);
  });
  it("renda mínima: valor / 15% à vista (30% se essencial)", () => {
    expect(simularCompra({ ...cenario, valor: 900 }).rendaMinima).toBe(6000);
    expect(simularCompra({ ...cenario, valor: 900, essencial: true }).rendaMinima).toBe(3000);
  });
  it("parcelado: peso é o da parcela e o comprometimento soma os fixos", () => {
    const r = simularCompra({ ...cenario, valor: 1200, forma: "parcelado", parcelas: 12 }); // parcela de 100
    expect(r.parcela).toBe(100);
    expect(r.pesoRenda).toBeCloseTo(100 / 3000, 5);
    expect(r.compromet).toBeCloseTo((900 + 100) / 3000, 5);
    expect(r.comprometAntes).toBeCloseTo(0.3, 5);
    expect(r.juros).toBe(0);
  });
  it("parcelar com juros mostra o quanto se paga a mais", () => {
    const r = simularCompra({ ...cenario, valor: 1000, forma: "parcelado", parcelas: 12, jurosMes: 2 });
    expect(r.parcela).toBeCloseTo(94.56, 2);
    expect(r.juros).toBeGreaterThan(130);
    expect(r.totalPago).toBeCloseTo(r.parcela * 12, 2);
  });
  it("saldo que fica negativo derruba o veredito e aponta o mês", () => {
    const pobre = { ...cenario, contas: [{ id: "a", saldoInicial: 100 }] };
    const r = simularCompra({ ...pobre, valor: 2500, forma: "parcelado", parcelas: 2 });
    expect(r.veredito).toBe("nao");
    expect(r.menorSaldo).toBeLessThan(0);
    expect(r.motivos[0].texto).toMatch(/negativo em .* de 20\d\d \(.*R\$/);
  });
  it("a compra aparece na projeção: o saldo com a compra é menor que sem ela", () => {
    const r = simularCompra({ ...cenario, valor: 600 });
    expect(r.comCompra[0]).toBeLessThan(r.semCompra[0]);
    expect(r.semCompra[0] - r.comCompra[0]).toBe(600);
  });
  it("sem renda conhecida ainda avalia pelo saldo; informar a renda muda a conta", () => {
    const sem = simularCompra({ contas, lancamentos: [], recorrentes: [], hoje: HOJE, valor: 500 });
    expect(sem.renda).toBeNull();
    expect(sem.pesoRenda).toBeNull();
    const com = simularCompra({ contas, lancamentos: [], recorrentes: [], hoje: HOJE, valor: 500, rendaInformada: 5000 });
    expect(com.fonteRenda).toBe("informada");
    expect(com.pesoRenda).toBeCloseTo(0.1, 5);
  });
  it("quando juntar: 0 se o saldo livre já paga, senão falta / sobra mensal", () => {
    expect(simularCompra({ ...cenario, valor: 500 }).mesesParaJuntar).toBe(0); // saldo livre de R$ 3.000
    const apertado = simularCompra({ ...cenario, contas: [{ id: "a", saldoInicial: 200 }], valor: 1000 });
    expect(apertado.mesesParaJuntar).toBeGreaterThan(0);
  });
  it("valor inválido não simula; limites estão expostos", () => {
    expect(simularCompra({ ...cenario, valor: 0 })).toBeNull();
    expect(REGRAS.comprometimento).toBe(0.3);
  });
});
