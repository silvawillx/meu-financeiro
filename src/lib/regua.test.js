import { describe, it, expect } from "vitest";
import { montarRegua } from "./regua.js";

const HOJE = "2026-11-22";
let n = 0;
const L = (o) => ({ id: `l${++n}`, tipo: "despesa", status: "A pagar", valor: 10, data: "2026-11-25", descricao: "Conta", ...o });

describe("montarRegua", () => {
  it("uma marca por dia e tipo, só do que está pendente", () => {
    const ls = [
      L({ valor: 89.9, data: "2026-11-25", descricao: "Internet" }), L({ valor: 15, data: "2026-11-25", descricao: "Felipe" }),
      L({ tipo: "receita", valor: 500, data: "2026-11-28" }),
      L({ status: "Pago", data: "2026-11-24" }), // já pago: fora
      L({ data: "2026-12-05" }), // outro mês: fora
    ];
    const r = montarRegua({ lancamentos: ls, mes: "2026-11", hoje: HOJE });
    expect(r.dias).toBe(30);
    expect(r.marcas).toHaveLength(2);
    expect(r.marcas[0]).toMatchObject({ dia: 25, tipo: "saida", total: 104.9 });
    expect(r.marcas[0].itens.map((i) => i.descricao)).toEqual(["Internet", "Felipe"]);
    expect(r.marcas[1]).toMatchObject({ dia: 28, tipo: "entrada", total: 500 });
  });
  it("sabe em que dia estamos: mês atual, passado e futuro", () => {
    expect(montarRegua({ lancamentos: [], mes: "2026-11", hoje: HOJE })).toMatchObject({ diaHoje: 22, ehAtual: true });
    expect(montarRegua({ lancamentos: [], mes: "2026-10", hoje: HOJE })).toMatchObject({ diaHoje: 32, ehAtual: false }); // outubro: tudo passou
    expect(montarRegua({ lancamentos: [], mes: "2027-01", hoje: HOJE })).toMatchObject({ diaHoje: 0, ehAtual: false });
  });
  it("marca como vencida a conta atrasada e não a põe entre as próximas", () => {
    const ls = [L({ data: "2026-11-05", descricao: "Atrasada" }), L({ data: "2026-11-26", descricao: "Em dia" }), L({ data: "2026-11-22", descricao: "Hoje" })];
    const r = montarRegua({ lancamentos: ls, mes: "2026-11", hoje: HOJE });
    expect(r.marcas.find((m) => m.dia === 5).vencida).toBe(true);
    expect(r.marcas.find((m) => m.dia === 22).vencida).toBe(false); // vence hoje, ainda não venceu
    expect(r.proximas.map((m) => m.dia)).toEqual([22, 26]);
  });
  it("ignora ajustes de saldo e limita as próximas a 3", () => {
    const ls = [L({ categoria: "Ajuste de saldo" }), ...[23, 24, 25, 26, 27].map((d) => L({ data: `2026-11-${d}` }))];
    const r = montarRegua({ lancamentos: ls, mes: "2026-11", hoje: HOJE });
    expect(r.marcas.some((m) => m.itens.length && m.dia === 25 && m.total === 20)).toBe(false);
    expect(r.proximas).toHaveLength(3);
  });
});
