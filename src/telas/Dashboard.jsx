import { useState, useMemo } from "react";
import { ChevronRight, Plus, Check } from "lucide-react";
import { useApp } from "../contexto.js";
import { VERDE, VERMELHO, ATENCAO, TINTA } from "../tema.js";
import { Botao, Cartao, Modal, NavegadorMes } from "../ui.jsx";
import { ReguaDoMes } from "../componentes/ReguaDoMes.jsx";
import { calcularDisponivel } from "../lib/disponivel.js";
import { montarRegua } from "../lib/regua.js";
import { projetar } from "../lib/projecao.js";
import { totalFatura, limiteDoCartao } from "../lib/faturas.js";
import { corCategoria, rotuloStatus } from "../lib/categorias.js";
import { hojeISO, mesAtual, mesLabel, mesLabelCompleto, diasNoMes } from "../lib/datas.js";
import { ORIGENS_RECEITA, ehAjusteSaldo, origemDe, saldoConta } from "../lib/lancamentos.js";
import { formatarMoeda } from "../lib/formato.js";
import { FormularioLancamento } from "../componentes/FormularioLancamento.jsx";

// Título de seção em frase normal, com um atalho opcional à direita.
function Secao({ titulo, acao, ordem, children }) {
  const { pal } = useApp();
  return (
    <section style={{ marginTop: 30, order: ordem }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, marginBottom: 10 }}>
        <h2 className="titulo" style={{ fontSize: 19, margin: 0, color: pal.texto }}>{titulo}</h2>
        {acao}
      </div>
      {children}
    </section>
  );
}

// Uma linha clicável de lista: texto à esquerda, valor à direita.
function Linha({ titulo, sub, valor, corValor, onClick, primeiro, quebra }) {
  const { pal } = useApp();
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "13px 16px", border: "none", borderTop: primeiro ? "none" : `1px solid ${pal.bordaSuave}`, background: "transparent", color: pal.texto, textAlign: "left", cursor: onClick ? "pointer" : "default" }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15, fontWeight: 500, ...(quebra ? {} : { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }) }}>{titulo}</span>
        {sub && <span style={{ display: "block", fontSize: 13, color: pal.textoSuave, marginTop: 1 }}>{sub}</span>}
      </span>
      {valor !== undefined && <span className="num-tab" style={{ fontSize: 15, fontWeight: 600, color: corValor || pal.texto }}>{valor}</span>}
      {onClick && <ChevronRight size={16} color={pal.textoSuave} aria-hidden="true" />}
    </Tag>
  );
}

export function PainelDashboard() {
  const { lancamentos, mesSelecionado, pal, tema, contas, cartoes, recorrentes, metasEconomia, categoriasDespesa, categoriasReceita, adicionarLancamento, setPagina, metas } = useApp();
  const [modalRendaAberto, setModalRendaAberto] = useState(false);
  const ehMesAtual = mesSelecionado === mesAtual();

  const doMes = useMemo(() => lancamentos.filter((l) => l.data.slice(0, 7) === mesSelecionado), [lancamentos, mesSelecionado]);
  const doMesOp = useMemo(() => doMes.filter((l) => !ehAjusteSaldo(l)), [doMes]); // sem ajustes de saldo
  const receita = doMesOp.filter((l) => l.tipo === "receita").reduce((s, l) => s + l.valor, 0);
  const gasto = doMesOp.filter((l) => l.tipo === "despesa").reduce((s, l) => s + l.valor, 0);
  const saldo = receita - gasto;
  const economiaPct = receita > 0 ? Math.round((saldo / receita) * 100) : 0;
  const receitasDoMes = useMemo(() => doMes.filter((l) => l.tipo === "receita").sort((a, b) => (a.data < b.data ? 1 : -1)), [doMes]);
  const receitaTrabalho = doMesOp.filter((l) => l.tipo === "receita" && ORIGENS_RECEITA.find((o) => o.id === origemDe(l))?.trabalho).reduce((s, l) => s + l.valor, 0);

  const disp = useMemo(() => calcularDisponivel({ contas, lancamentos, cartoes, metasEconomia }), [contas, lancamentos, cartoes, metasEconomia]);
  const regua = useMemo(() => montarRegua({ lancamentos, mes: mesSelecionado }), [lancamentos, mesSelecionado]);
  const proj = useMemo(() => projetar({ contas, lancamentos, cartoes, recorrentes, metasEconomia }), [contas, lancamentos, cartoes, recorrentes, metasEconomia]);

  const porCategoria = useMemo(() => {
    const mapa = {};
    doMesOp.filter((l) => l.tipo === "despesa").forEach((l) => { mapa[l.categoria] = (mapa[l.categoria] || 0) + l.valor; });
    return Object.entries(mapa).sort((a, b) => b[1] - a[1]);
  }, [doMesOp]);
  const maiorCategoria = porCategoria[0]?.[1] || 1;

  const vencidos = useMemo(() => lancamentos.filter((l) => l.tipo === "despesa" && l.status === "A pagar" && l.data < hojeISO()), [lancamentos]);
  const totalVencido = vencidos.reduce((s, l) => s + l.valor, 0);
  const recentes = useMemo(() => [...lancamentos].filter((l) => !ehAjusteSaldo(l) && l.data <= hojeISO()).sort((a, b) => (a.data < b.data ? 1 : -1)).slice(0, 6), [lancamentos]);

  // O que pede atenção, do mais grave para o menos grave
  const atencao = [];
  if (ehMesAtual && vencidos.length > 0) atencao.push({ id: "venc", nivel: 2, texto: `${vencidos.length} ${vencidos.length > 1 ? "contas venceram e continuam" : "conta venceu e continua"} em aberto`, valor: formatarMoeda(totalVencido), ir: () => setPagina("lancamentos") });
  if (ehMesAtual && disp.disponivel < 0) atencao.push({ id: "disp", nivel: 2, texto: "Falta dinheiro para cobrir o que vence neste mês", valor: formatarMoeda(Math.abs(disp.disponivel)), ir: () => setPagina("projecao") });
  Object.entries(metas || {}).filter(([, limite]) => limite > 0).forEach(([cat, limite]) => {
    const gastoCat = porCategoria.find(([c]) => c === cat)?.[1] || 0;
    const pct = (gastoCat / limite) * 100;
    if (pct >= 80) atencao.push({ id: `orc-${cat}`, nivel: pct >= 100 ? 2 : 1, texto: pct > 100 ? `${cat} passou do limite do mês` : pct >= 100 ? `${cat} chegou ao limite do mês` : `${cat} já usou ${Math.round(pct)}% do limite`, sub: `limite de ${formatarMoeda(limite)}`, valor: formatarMoeda(gastoCat), ir: () => setPagina("metas") });
  });
  if (ehMesAtual) cartoes.filter((c) => c.tipo !== "debito" && c.limite > 0).forEach((c) => {
    const lim = limiteDoCartao(lancamentos, c);
    if (lim.pct >= 80) atencao.push({ id: `cart-${c.id}`, nivel: lim.estourou ? 2 : 1, texto: lim.estourou ? `${c.nome} passou do limite` : `${c.nome} usou ${Math.round(lim.pct)}% do limite`, sub: `limite de ${formatarMoeda(lim.limite)}`, valor: formatarMoeda(lim.emAberto), ir: () => setPagina("cartoes") });
  });
  if (ehMesAtual && proj.primeiroNegativo) atencao.push({ id: "proj", nivel: 1, texto: `Em ${mesLabelCompleto(proj.primeiroNegativo.mes)} o saldo previsto fica negativo`, valor: formatarMoeda(proj.primeiroNegativo.saldoFinal), ir: () => setPagina("projecao") });
  atencao.sort((a, b) => b.nivel - a.nivel);

  const fundoHero = tema === "escuro" ? "#11232B" : TINTA;
  const suave = "rgba(255,255,255,0.72)";
  const ultimoDia = diasNoMes(mesSelecionado);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-start", marginBottom: 14 }}><NavegadorMes compacto /></div>

      <div className="dash-grade">
        <div className="dash-principal">
          {/* O bloco principal: a resposta que importa e a régua do mês */}
          <div style={{ order: 1 }}>
          <section aria-label="Quanto posso gastar" style={{ background: fundoHero, color: "#fff", borderRadius: 22, padding: "24px 22px 20px" }}>
            {ehMesAtual ? (
              <>
                <div style={{ fontSize: 15, color: suave }}>Hoje você pode gastar</div>
                <div className="titulo num-hero" style={{ fontSize: "clamp(46px, 13vw, 68px)", lineHeight: 1.05, margin: "4px 0 6px" }}>{formatarMoeda(disp.porDia)}</div>
                <div style={{ fontSize: 15, color: suave, maxWidth: 460 }}>
                  {disp.disponivel > 0 ? <>Sobram <strong style={{ color: "#fff" }}>{formatarMoeda(disp.disponivel)}</strong> até o dia {ultimoDia}, já descontando a reserva e o que ainda vence.</>
                    : disp.disponivel < 0 ? <>Faltam <strong style={{ color: "#fff" }}>{formatarMoeda(Math.abs(disp.disponivel))}</strong> para cobrir o que vence até o dia {ultimoDia}.</>
                    : "Não sobra nada além da reserva e das contas do mês."}
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 15, color: suave }}>{saldo >= 0 ? "Sobrou em" : "Faltou em"} {mesLabelCompleto(mesSelecionado)}</div>
                <div className="titulo num-hero" style={{ fontSize: "clamp(46px, 13vw, 68px)", lineHeight: 1.05, margin: "4px 0 6px" }}>{formatarMoeda(Math.abs(saldo))}</div>
                <div style={{ fontSize: 15, color: suave }}>Entraram {formatarMoeda(receita)} e saíram {formatarMoeda(gasto)}.</div>
              </>
            )}
            <div style={{ marginTop: 22 }}><ReguaDoMes regua={regua} /></div>
            {regua.proximas.length > 0 && (
              <ul style={{ listStyle: "none", margin: "12px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                {regua.proximas.map((m) => (
                  <li key={`${m.dia}${m.tipo}`} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14, color: suave }}>
                    <span>Dia {m.dia}: {m.itens.length === 1 ? m.itens[0].descricao : `${m.itens.length} ${m.tipo === "saida" ? "contas" : "entradas"}`}</span>
                    <span className="num-tab" style={{ color: m.tipo === "entrada" ? "#7FE0B8" : "#FFB39F", fontWeight: 600 }}>{m.tipo === "entrada" ? "+" : "−"}{formatarMoeda(m.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Entrou − saiu = sobrou, em uma linha só */}
          <div className="equacao" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 16px minmax(0,1fr) 16px minmax(0,1fr)", alignItems: "center", gap: 4, padding: "18px 2px", borderBottom: `1px solid ${pal.borda}` }}>
            {[["Entrou", receita, VERDE, null], null, ["Saiu", gasto, VERMELHO, null], null, [saldo >= 0 ? "Sobrou" : "Faltou", Math.abs(saldo), saldo >= 0 ? VERDE : VERMELHO, receita > 0 ? `${economiaPct}% do que entrou` : null]].map((t, i) => (
              t === null ? <span key={i} aria-hidden="true" style={{ fontSize: 20, color: pal.textoSuave }}>{i === 1 ? "−" : "="}</span> : (
                <div key={i} style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, color: pal.textoSuave }}>{t[0]}</div>
                  <div className="num-tab eq-valor" style={{ fontWeight: 600, color: t[2] }}>{formatarMoeda(t[1])}</div>
                  {t[3] && <div style={{ fontSize: 12, color: pal.textoSuave }}>{t[3]}</div>}
                </div>
              )
            ))}
          </div>
          </div>

          <Secao ordem={3} titulo="Para onde foi o dinheiro">
            {porCategoria.length === 0 ? (
              <Cartao style={{ padding: 18, fontSize: 14, color: pal.textoSuave }}>Nenhum gasto em {mesLabelCompleto(mesSelecionado)} ainda. Toque no botão + para lançar o primeiro.</Cartao>
            ) : (
              <Cartao style={{ padding: "6px 16px" }}>
                {porCategoria.slice(0, 6).map(([nome, valor], i) => (
                  <div key={nome} style={{ padding: "11px 0", borderTop: i === 0 ? "none" : `1px solid ${pal.bordaSuave}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, marginBottom: 6 }}>
                      <span>{nome}</span><span className="num-tab" style={{ fontWeight: 600 }}>{formatarMoeda(valor)}</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 3, background: pal.bordaSuave }}>
                      <div style={{ height: "100%", width: `${Math.max(3, (valor / maiorCategoria) * 100)}%`, borderRadius: 3, background: corCategoria(nome, categoriasDespesa) }} />
                    </div>
                  </div>
                ))}
                {porCategoria.length > 6 && <div style={{ padding: "10px 0 6px", fontSize: 13, color: pal.textoSuave }}>e mais {porCategoria.length - 6} categorias em Análises</div>}
              </Cartao>
            )}
          </Secao>

          <Secao ordem={6} titulo="Últimos lançamentos" acao={<Botao variante="fantasma" style={{ padding: "4px 8px", fontSize: 13 }} onClick={() => setPagina("lancamentos")}>Ver todos</Botao>}>
            <Cartao style={{ overflow: "hidden" }}>
              {recentes.length === 0 && <div style={{ padding: 18, fontSize: 14, color: pal.textoSuave }}>Nada lançado ainda.</div>}
              {recentes.map((l, i) => (
                <Linha key={l.id} primeiro={i === 0} titulo={l.descricao} sub={`${new Date(l.data + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}, ${contas.find((c) => c.id === l.contaId)?.nome || "sem conta"}`}
                  valor={`${l.tipo === "receita" ? "+" : "−"}${formatarMoeda(l.valor)}`} corValor={l.tipo === "receita" ? VERDE : pal.texto} />
              ))}
            </Cartao>
          </Secao>
        </div>

        <div className="dash-lateral">
          <Secao ordem={2} titulo="Precisa de atenção">
            <Cartao style={{ overflow: "hidden" }}>
              {atencao.length === 0 ? (
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px", fontSize: 15, color: pal.texto }}>
                  <Check size={18} color={VERDE} aria-hidden="true" /> Tudo em dia por enquanto.
                </div>
              ) : atencao.map((a, i) => (
                <Linha key={a.id} quebra primeiro={i === 0} onClick={a.ir} titulo={<span><span aria-hidden="true" style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: a.nivel === 2 ? VERMELHO : ATENCAO, marginRight: 8 }} />{a.texto}</span>} sub={a.sub} valor={a.valor} corValor={a.nivel === 2 ? VERMELHO : ATENCAO} />
              ))}
            </Cartao>
          </Secao>

          <Secao ordem={4} titulo="Contas e cartões" acao={<Botao variante="fantasma" style={{ padding: "4px 8px", fontSize: 13 }} onClick={() => setPagina("contas")}>Abrir</Botao>}>
            <Cartao style={{ overflow: "hidden" }}>
              {contas.filter((c) => !c.arquivada).map((c, i) => {
                const s = saldoConta(lancamentos, c, { cartoes });
                return <Linha key={c.id} primeiro={i === 0} titulo={c.nome} sub="Conta" valor={formatarMoeda(s)} corValor={s < 0 ? VERMELHO : undefined} onClick={() => setPagina("contas")} />;
              })}
              {cartoes.filter((c) => c.tipo !== "debito").map((c) => {
                const lim = limiteDoCartao(lancamentos, c);
                return <Linha key={c.id} titulo={c.nome} sub={`Em aberto ${formatarMoeda(lim.emAberto)}, limite livre ${formatarMoeda(lim.livre)}`} valor={formatarMoeda(totalFatura(lancamentos, c, mesAtual()))} onClick={() => setPagina("cartoes")} />;
              })}
              {contas.length === 0 && cartoes.length === 0 && <div style={{ padding: 18, fontSize: 14, color: pal.textoSuave }}>Cadastre sua primeira conta em Dinheiro.</div>}
            </Cartao>
          </Secao>

          <Secao ordem={5} titulo={`Entradas de ${mesLabel(mesSelecionado)}`} acao={<Botao variante="secundario" style={{ padding: "6px 12px", fontSize: 13 }} onClick={() => setModalRendaAberto(true)}><Plus size={14} /> Registrar entrada</Botao>}>
            <Cartao style={{ overflow: "hidden" }}>
              {receitasDoMes.length === 0 ? (
                <div style={{ padding: 18, fontSize: 14, color: pal.textoSuave }}>Nenhuma entrada neste mês. Registre seu salário ou qualquer dinheiro que entrou.</div>
              ) : receitasDoMes.map((r, i) => (
                <Linha key={r.id} primeiro={i === 0} titulo={r.descricao}
                  sub={`${r.status && r.status !== "-" ? rotuloStatus(r.status, r.tipo) + ", " : ""}${new Date(r.data + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}`}
                  valor={`+${formatarMoeda(r.valor)}`} corValor={VERDE} />
              ))}
              {receita > 0 && <div style={{ padding: "11px 16px", borderTop: `1px solid ${pal.bordaSuave}`, fontSize: 13, color: pal.textoSuave }}>
                Do trabalho <strong className="num-tab" style={{ color: pal.texto }}>{formatarMoeda(receitaTrabalho)}</strong>, de fora <strong className="num-tab" style={{ color: pal.texto }}>{formatarMoeda(receita - receitaTrabalho)}</strong>.
              </div>}
            </Cartao>
          </Secao>
        </div>
      </div>

      {modalRendaAberto && (
        <Modal titulo="Registrar entrada" onFechar={() => setModalRendaAberto(false)} largura={560}>
          <FormularioLancamento
            inicial={{
              tipo: "receita", data: hojeISO(), categoria: categoriasReceita[0]?.nome || "Salário", descricao: "", pessoa: "",
              status: "Pago", contaId: (contas.find((c) => c.padrao) || contas[0])?.id || "", cartaoId: "", valor: "", observacoes: "", anexo: null,
              escopo: "pessoal", emprestimo: false, viagemId: "", parcelado: false, valorTotalParcelamento: "", qtdParcelas: "", parcelaAtual: "1",
            }}
            onSalvar={(f, valorNum) => { adicionarLancamento(f, valorNum); setModalRendaAberto(false); }}
            onFechar={() => setModalRendaAberto(false)}
          />
        </Modal>
      )}
    </div>
  );
}
