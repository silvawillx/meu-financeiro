import { addMeses, hojeISO, mesLabelCompleto } from "./datas.js";
import { formatarMoeda } from "./formato.js";
import { ehAjusteSaldo } from "./lancamentos.js";
import { projetar, mediaGastoVariavel } from "./projecao.js";

const arredonda = (v) => Math.round(v * 100) / 100;

// Limites usados como regra de bolso (podem ser discutidos, mas ficam todos aqui e aparecem na tela):
export const REGRAS = {
  avista: { naoEssencial: 0.15, essencial: 0.3 }, // compra à vista: até X% da renda de um mês
  parcela: { naoEssencial: 0.1, essencial: 0.15 }, // cada parcela: até X% da renda mensal
  comprometimento: 0.3, // contas fixas + parcelas: até 30% da renda
  limiteAlto: 0.5, // acima disso, já é arriscado
};

// Parcela com juros (tabela Price). Sem juros, é só dividir.
export function calcularParcela(valor, n, jurosMes = 0) {
  if (!(n > 0)) return valor;
  const i = jurosMes / 100;
  if (!(i > 0)) return arredonda(valor / n);
  return arredonda((valor * i) / (1 - Math.pow(1 + i, -n)));
}

// Renda mensal: 1º as entradas recorrentes ativas; senão a média dos últimos 3 meses; senão não sabemos.
export function estimarRenda({ lancamentos, recorrentes = [], hoje = hojeISO() }) {
  const mes = hoje.slice(0, 7);
  const recorr = recorrentes.filter((r) => r.tipo === "receita" && !r.pausada && (!r.dataFim || r.dataFim >= mes)).reduce((s, r) => s + r.valor, 0);
  if (recorr > 0) return { valor: arredonda(recorr), fonte: "recorrentes" };
  const meses = Array.from({ length: 3 }, (_, i) => addMeses(`${mes}-01`, -(i + 1)).slice(0, 7));
  const totais = meses.map((m) => lancamentos.filter((l) => l.tipo === "receita" && l.data.slice(0, 7) === m && !ehAjusteSaldo(l)).reduce((s, l) => s + l.valor, 0)).filter((v) => v > 0);
  if (totais.length) return { valor: arredonda(totais.reduce((s, v) => s + v, 0) / totais.length), fonte: "media" };
  return { valor: null, fonte: "nenhuma" };
}

// O que já está "travado" naquele mês: parcelas e contas recorrentes (as que já viraram lançamento
// mais as recorrências ativas que ainda não viraram).
export function fixosDoMes({ lancamentos, recorrentes = [], mes }) {
  const doMes = lancamentos.filter((l) => l.tipo === "despesa" && l.data.slice(0, 7) === mes && (l.recorrenteId || l.parcelaInfo) && !ehAjusteSaldo(l));
  const jaLancadas = new Set(doMes.map((l) => l.recorrenteId).filter(Boolean));
  const aindaNao = recorrentes.filter((r) => (r.tipo || "despesa") === "despesa" && !r.pausada && (!r.dataFim || mes <= r.dataFim)
    && (!r.inicioMes || mes >= r.inicioMes) && !(r.mesesIgnorados || []).includes(mes) && !jaLancadas.has(r.id));
  return arredonda(doMes.reduce((x, l) => x + l.valor, 0) + aindaNao.reduce((x, r) => x + r.valor, 0));
}

// Simula uma compra. Devolve números, um veredito e os motivos em linguagem simples.
export function simularCompra({
  valor, forma = "avista", parcelas = 1, jurosMes = 0, inicio, essencial = false, rendaInformada = null,
  contas, lancamentos, cartoes = [], recorrentes = [], metasEconomia = [], hoje = hojeISO(),
}) {
  if (!(valor > 0)) return null;
  const parcelado = forma === "parcelado" && parcelas > 1;
  const n = parcelado ? parcelas : 1;
  const mesInicio = inicio || hoje.slice(0, 7);
  const parcela = parcelado ? calcularParcela(valor, n, jurosMes) : null;
  const totalPago = parcelado ? arredonda(parcela * n) : valor;
  const juros = arredonda(totalPago - valor);

  // a compra entra como contas "A pagar" (a 1ª no dia de hoje, se o início for este mês)
  const dataBase = mesInicio === hoje.slice(0, 7) ? hoje : `${mesInicio}-10`;
  const itens = Array.from({ length: n }, (_, k) => ({
    id: `sim-${k}`, tipo: "despesa", status: "A pagar", valor: parcelado ? parcela : valor, descricao: "Compra simulada", categoria: "Compras",
    contaId: contas[0]?.id || "", data: k === 0 ? dataBase : addMeses(dataBase, k),
  }));
  const meses = Math.min(24, Math.max(6, n + 2));
  const base = projetar({ contas, lancamentos, cartoes, recorrentes, metasEconomia, hoje, meses });
  const com = projetar({ contas, lancamentos: [...lancamentos, ...itens], cartoes, recorrentes, metasEconomia, hoje, meses });
  const menor = com.meses.reduce((m, x) => (x.saldoFinal < m.saldoFinal ? x : m), com.meses[0]);

  const rendaEst = estimarRenda({ lancamentos, recorrentes, hoje });
  const renda = rendaInformada > 0 ? rendaInformada : rendaEst.valor;
  const fonteRenda = rendaInformada > 0 ? "informada" : rendaEst.fonte;
  const fixos = fixosDoMes({ lancamentos, recorrentes, mes: mesInicio });
  const variavel = mediaGastoVariavel(lancamentos, { hoje });

  const limAvista = essencial ? REGRAS.avista.essencial : REGRAS.avista.naoEssencial;
  const limParcela = essencial ? REGRAS.parcela.essencial : REGRAS.parcela.naoEssencial;
  const pesoRenda = renda ? (parcelado ? parcela : valor) / renda : null; // à vista: a compra inteira; parcelado: cada parcela
  const compromet = renda ? (fixos + (parcelado ? parcela : 0)) / renda : null;
  const comprometAntes = renda ? fixos / renda : null;

  const rendaMinima = arredonda(parcelado
    ? Math.max(parcela / limParcela, (fixos + parcela) / REGRAS.comprometimento)
    : valor / limAvista);

  const sobraMensal = renda ? arredonda(renda - fixos - variavel) : null;
  const faltaJuntar = Math.max(0, valor - Math.max(0, base.saldoInicial));
  const mesesParaJuntar = faltaJuntar === 0 ? 0 : sobraMensal > 0 ? Math.ceil(faltaJuntar / sobraMensal) : null;

  // veredito
  const motivos = [];
  let nivel = "ok";
  const sobe = (n2) => { if (n2 === "nao" || (n2 === "atencao" && nivel === "ok")) nivel = n2; };
  if (menor.saldoFinal < 0) {
    sobe("nao");
    motivos.push({ nivel: "nao", texto: `Seu saldo livre previsto fica negativo em ${mesLabelCompleto(menor.mes)} (${formatarMoeda(menor.saldoFinal)}).`, mes: menor.mes, valor: menor.saldoFinal });
  } else if (base.primeiroNegativo === null && renda && menor.saldoFinal < renda * 0.1) {
    sobe("atencao");
    motivos.push({ nivel: "atencao", texto: "Depois da compra o seu saldo livre fica bem apertado (menos de 10% de uma renda mensal).", mes: menor.mes, valor: menor.saldoFinal });
  }
  if (renda) {
    if (!parcelado && pesoRenda > limAvista * 2) { sobe("nao"); motivos.push({ nivel: "nao", texto: "A compra pesa mais que o dobro do limite recomendado para um mês de renda." }); }
    else if (!parcelado && pesoRenda > limAvista) { sobe("atencao"); motivos.push({ nivel: "atencao", texto: "A compra passa do limite recomendado para um mês de renda." }); }
    if (parcelado && pesoRenda > limParcela) { sobe("atencao"); motivos.push({ nivel: "atencao", texto: "Cada parcela passa do limite recomendado para a renda mensal." }); }
    if (compromet > REGRAS.limiteAlto) { sobe("nao"); motivos.push({ nivel: "nao", texto: "Contas fixas e parcelas passariam de 50% da sua renda por mês." }); }
    else if (compromet > REGRAS.comprometimento && parcelado) { sobe("atencao"); motivos.push({ nivel: "atencao", texto: "Contas fixas e parcelas passariam de 30% da sua renda por mês." }); }
  }
  if (nivel === "ok") motivos.push({ nivel: "ok", texto: "A compra cabe no seu orçamento sem deixar o saldo no vermelho." });

  return {
    valor, parcelado, parcelas: n, parcela, totalPago, juros,
    renda, fonteRenda, fixos, variavel, sobraMensal,
    pesoRenda, compromet, comprometAntes, limAvista, limParcela, rendaMinima,
    base, com, menorSaldo: menor.saldoFinal, mesMenorSaldo: menor.mes, saldoLivreHoje: base.saldoInicial,
    mesesParaJuntar, veredito: nivel, motivos,
    semCompra: base.meses.map((m) => m.saldoFinal), comCompra: com.meses.map((m) => m.saldoFinal), rotulosMeses: com.meses.map((m) => m.mes),
  };
}
