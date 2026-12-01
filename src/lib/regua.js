import { diasNoMes, hojeISO } from "./datas.js";
import { ehAjusteSaldo } from "./lancamentos.js";

// Dados da "régua do mês": uma marca por dia que tem conta a pagar (saída) ou dinheiro a receber (entrada).
// Só entra o que ainda está pendente ("A pagar"); o que já foi pago ou recebido já está no saldo.
export function montarRegua({ lancamentos, mes, hoje = hojeISO() }) {
  const dias = diasNoMes(mes);
  const mesHoje = hoje.slice(0, 7);
  const ehAtual = mesHoje === mes;
  // dia em que estamos: mês passado = tudo já passou (dias + 1); mês futuro = nada passou (0)
  const diaHoje = ehAtual ? parseInt(hoje.slice(8, 10), 10) : mesHoje > mes ? dias + 1 : 0;

  const mapa = new Map();
  for (const l of lancamentos) {
    if (l.data.slice(0, 7) !== mes || l.status !== "A pagar" || ehAjusteSaldo(l)) continue;
    if (l.tipo !== "despesa" && l.tipo !== "receita") continue;
    const dia = parseInt(l.data.slice(8, 10), 10);
    const tipo = l.tipo === "receita" ? "entrada" : "saida";
    const chave = `${dia}:${tipo}`;
    if (!mapa.has(chave)) mapa.set(chave, { dia, tipo, total: 0, itens: [], vencida: false });
    const m = mapa.get(chave);
    m.total = Math.round((m.total + l.valor) * 100) / 100;
    m.itens.push({ descricao: l.descricao, valor: l.valor });
    if (l.data < hoje) m.vencida = true;
  }
  const marcas = [...mapa.values()].sort((a, b) => a.dia - b.dia || (a.tipo === "saida" ? -1 : 1));
  const proximas = marcas.filter((m) => !m.vencida).slice(0, 3);
  return { dias, diaHoje, ehAtual, marcas, proximas };
}
