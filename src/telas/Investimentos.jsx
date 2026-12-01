import { useState, useEffect, useMemo, useRef } from "react";
import { CreditCard, Plus, Wallet, ArrowUp, ArrowDown, RefreshCw, Banknote } from "lucide-react";
import { useApp } from "../contexto.js";
import { VERDE, VERMELHO } from "../tema.js";
import { Botao, Cartao, Campo, estiloInput, Modal, Confirmacao, CardMetrica } from "../ui.jsx";
import { supabase } from "../supabase.js";
import { TIPOS_INVEST, calcularAtivo, aplicarMercado, ehTickerEUA } from "../lib/investimentos.js";
import { hojeISO } from "../lib/datas.js";
import { genId, formatarMoeda } from "../lib/formato.js";

export function PainelInvestimentos() {
  const { investimentos, mercado, cartoes, contas, adicionarInvestimento, editarInvestimento, excluirInvestimento, movimentarInvestimento, atualizarMercado, adicionarLancamento, pal, cor, mostrarToast } = useApp();
  const [modal, setModal] = useState(null); // {ativo|null}
  const [mov, setMov] = useState(null); // {ativo}
  const [rend, setRend] = useState(null);
  const [mercadoAberto, setMercadoAberto] = useState(false);
  const [excluirId, setExcluirId] = useState(null);
  const [carregando, setCarregando] = useState(false);

  const vazio = { tipo: "acao", nome: "", instituicao: "", ticker: "", quantidade: "", precoMedio: "", percCDI: "100", descontaIR: false, valorInicial: "", dataInicio: hojeISO(), vencimento: "", valorAtualManual: "", cartaoId: "", limiteGarantido: "" };
  const [f, setF] = useState(vazio);
  const [m, setM] = useState({ tipo: "aporte", valor: "", data: hojeISO(), quantidade: "", preco: "" });
  const [r, setR] = useState({ valor: "", data: hojeISO() });
  const [mk, setMk] = useState({ cdiAnual: "" });
  const ref = useRef({}); // sempre os dados mais novos, para a atualização automática
  ref.current = { investimentos, mercado };

  const num = (v) => parseFloat(String(v).replace(",", "."));

  const linhas = useMemo(() => investimentos.map((a) => ({ a, ...calcularAtivo(a, mercado) })), [investimentos, mercado]);
  const totalAtual = linhas.reduce((s, l) => s + l.atual, 0);
  const totalInvestido = linhas.reduce((s, l) => s + l.investido, 0);
  const rendimento = totalAtual - totalInvestido;
  const deltaDia = linhas.reduce((s, l) => s + (l.deltaDia || 0), 0);
  const rendPct = totalInvestido > 0 ? (rendimento / totalInvestido) * 100 : 0;
  const totalGarantia = investimentos.reduce((s, a) => s + (num(a.limiteGarantido) || 0), 0);
  const porTipo = TIPOS_INVEST.map((t) => ({ ...t, valor: linhas.filter((l) => l.a.tipo === t.id).reduce((s, l) => s + l.atual, 0) })).filter((t) => t.valor > 0);

  // Busca no servidor (função "cotacoes" do Supabase): ações da B3 e EUA, dólar, CDI, Selic e IPCA.
  const atualizar = async (silencioso = false) => {
    const { investimentos: inv } = ref.current;
    setCarregando(true);
    try {
      const tickers = [...new Set(inv.filter((a) => a.tipo === "acao" && a.ticker).map((a) => a.ticker.trim().toUpperCase()))];
      const { data, error } = await supabase.functions.invoke("cotacoes", { body: { tickers } });
      if (error || !data?.ok) throw new Error(error?.message || data?.erro || "sem resposta");
      atualizarMercado(aplicarMercado(ref.current.mercado, data));
      const semCotacao = Object.keys(data.erros || {}).filter((k) => tickers.includes(k));
      if (!silencioso || semCotacao.length) mostrarToast(semCotacao.length ? `Sem cotação agora para: ${semCotacao.join(", ")}` : "Cotações atualizadas", null, 4500);
    } catch (e) {
      if (!silencioso) mostrarToast("Não consegui buscar o mercado agora. Mantive os últimos valores.", null, 5000);
    } finally {
      setCarregando(false);
    }
  };

  // ao abrir a aba atualiza se os dados têm mais de 15 min; depois, a cada 5 min enquanto a tela está visível
  useEffect(() => {
    const velho = () => !ref.current.mercado?.atualizadoEm || Date.now() - Date.parse(ref.current.mercado.atualizadoEm) > 15 * 60 * 1000;
    if (ref.current.investimentos.length > 0 && velho()) atualizar(true);
    const id = setInterval(() => { if (document.visibilityState === "visible" && ref.current.investimentos.length > 0) atualizar(true); }, 5 * 60 * 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const abrirNovo = () => { setF(vazio); setModal({ ativo: null }); };
  const abrirEdicao = (a) => {
    setF({ ...vazio, ...a, quantidade: String(a.quantidade ?? ""), precoMedio: String(a.precoMedio ?? ""), percCDI: String(a.percCDI ?? "100"), valorAtualManual: a.valorAtualManual ?? "", descontaIR: a.descontaIR ?? a.tipo === "cdb", limiteGarantido: String(a.limiteGarantido ?? ""), cartaoId: a.cartaoId || "", ticker: a.ticker || "" });
    setModal({ ativo: a });
  };

  const salvarAtivo = (e) => {
    e.preventDefault();
    if (!f.nome.trim()) return;
    const dados = {
      tipo: f.tipo, nome: f.nome.trim(), instituicao: f.instituicao.trim(),
      cartaoId: f.cartaoId || "", limiteGarantido: f.cartaoId ? (num(f.limiteGarantido) || 0) : 0,
    };
    if (f.tipo === "acao") {
      Object.assign(dados, { ticker: f.ticker.trim().toUpperCase(), quantidade: num(f.quantidade) || 0, precoMedio: num(f.precoMedio) || 0 });
    } else {
      Object.assign(dados, { descontaIR: !!f.descontaIR, percCDI: num(f.percCDI) || 100, vencimento: f.vencimento || "", valorAtualManual: f.valorAtualManual === "" ? "" : num(f.valorAtualManual) });
    }
    if (modal.ativo) editarInvestimento(modal.ativo.id, dados);
    else {
      if (f.tipo !== "acao") {
        const v = num(f.valorInicial) || 0;
        dados.movimentos = v > 0 ? [{ id: genId("mov"), tipo: "aporte", valor: v, data: f.dataInicio || hojeISO() }] : [];
      }
      adicionarInvestimento(dados);
    }
    setModal(null);
  };

  const salvarMov = (e) => {
    e.preventDefault();
    const a = mov.ativo;
    if (a.tipo === "acao") {
      const q = num(m.quantidade), p = num(m.preco);
      if (!q || q <= 0) return;
      if (m.tipo === "aporte") {
        if (!p || p <= 0) return;
        const novaQtd = (a.quantidade || 0) + q;
        editarInvestimento(a.id, { quantidade: novaQtd, precoMedio: Math.round((((a.quantidade || 0) * (a.precoMedio || 0) + q * p) / novaQtd) * 100) / 100 });
      } else {
        if (q > (a.quantidade || 0)) { mostrarToast("Você não tem essa quantidade para vender"); return; }
        editarInvestimento(a.id, { quantidade: (a.quantidade || 0) - q });
      }
    } else {
      const v = num(m.valor);
      if (!v || v <= 0) return;
      movimentarInvestimento(a.id, { id: genId("mov"), tipo: m.tipo, valor: v, data: m.data });
    }
    setMov(null);
  };

  const salvarRend = (e) => {
    e.preventDefault();
    const v = num(r.valor);
    if (!v || v <= 0) return;
    adicionarLancamento({
      tipo: "receita", data: r.data, categoria: "Outros", descricao: `Rendimento ${rend.nome}`, pessoa: "", status: "Pago",
      contaId: (contas.find((c) => c.padrao) || contas[0])?.id || "", cartaoId: "", observacoes: "", anexo: null, escopo: "pessoal", origem: "rendimentos",
    }, v);
    setRend(null);
  };

  const cartoesCredito = cartoes.filter((c) => c.tipo !== "debito");

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <div className="titulo-serif" style={{ fontSize: 16, fontWeight: 600, color: pal.texto }}>Seus investimentos</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Botao variante="secundario" onClick={() => atualizar(false)}><RefreshCw size={14} className={carregando ? "girando" : ""} /> {carregando ? "Atualizando..." : "Atualizar"}</Botao>
          <Botao variante="fantasma" onClick={() => { setMk({ cdiAnual: mercado?.cdiAnual ?? "" }); setMercadoAberto(true); }}>Mercado</Botao>
          <Botao onClick={abrirNovo}><Plus size={15} /> Novo</Botao>
        </div>
      </div>

      <div className="grid-kpi" style={{ marginBottom: 16 }}>
        <CardMetrica icone={Wallet} label="Patrimônio" valor={formatarMoeda(totalAtual)} cor={cor} sub={Math.abs(deltaDia) >= 0.005 ? `hoje ${deltaDia > 0 ? "+" : "−"}${formatarMoeda(Math.abs(deltaDia))}` : undefined} />
        <CardMetrica icone={Banknote} label="Investido" valor={formatarMoeda(totalInvestido)} cor={cor} />
        <CardMetrica icone={rendimento >= 0 ? ArrowUp : ArrowDown} label="Rendimento" valor={formatarMoeda(rendimento)} cor={rendimento >= 0 ? VERDE : VERMELHO} sub={`${rendPct.toFixed(1)}%`} />
        <CardMetrica icone={CreditCard} label="Garante limite" valor={formatarMoeda(totalGarantia)} cor="#C98A3A" sub="nos cartões" />
      </div>

      {porTipo.length > 0 && (
        <Cartao style={{ padding: 16, marginBottom: 16 }}>
          <div style={{ fontSize: 12, color: pal.textoSuave, textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 10 }}>Distribuição</div>
          <div style={{ display: "flex", height: 10, borderRadius: 6, overflow: "hidden", background: pal.borda, marginBottom: 10 }}>
            {porTipo.map((t) => <div key={t.id} title={t.nome} style={{ width: `${(t.valor / totalAtual) * 100}%`, background: t.cor }} />)}
          </div>
          {porTipo.map((t) => (
            <div key={t.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: pal.texto, marginBottom: 4 }}>
              <span><span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: t.cor, marginRight: 6 }} />{t.nome} · {((t.valor / totalAtual) * 100).toFixed(0)}%</span>
              <span className="num-tab">{formatarMoeda(t.valor)}</span>
            </div>
          ))}
        </Cartao>
      )}

      <div style={{ fontSize: 11.5, color: pal.textoSuave, marginBottom: 12, lineHeight: 1.5 }}>
        {mercado?.atualizadoEm
          ? `Mercado atualizado às ${new Date(mercado.atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
          : "Mercado ainda não atualizado (toque em Atualizar)"}
        {mercado?.cdiAnual ? ` · CDI ${Number(mercado.cdiAnual).toFixed(2)}% a.a.` : ""}
        {mercado?.selicMeta ? ` · Selic ${Number(mercado.selicMeta).toFixed(2)}%` : ""}
        {mercado?.ipca12m ? ` · IPCA 12m ${Number(mercado.ipca12m).toFixed(2)}%` : ""}
        {mercado?.dolar ? ` · Dólar ${formatarMoeda(mercado.dolar)}` : ""}
        <br />Cotações com atraso de alguns minutos. Renda fixa é estimativa pelo CDI (CDB já com IR estimado, sem IOF); informe o valor do extrato se quiser exato.
      </div>

      {investimentos.length === 0 ? (
        <Cartao style={{ padding: 24, fontSize: 13, color: pal.textoSuave }}>Nenhum investimento cadastrado. Toque em "Novo" para adicionar ações, CDB ou sua caixinha.</Cartao>
      ) : <div className="inv-lista">{linhas.map(({ a, investido, atual, preco, semCotacao, semCDI, manual, estimado, moeda, dolar, semDolar, variacao, fonte, bruto, ir }) => {
        const lucro = atual - investido;
        const tipo = TIPOS_INVEST.find((t) => t.id === a.tipo);
        const cartao = cartoes.find((c) => c.id === a.cartaoId);
        return (
          <Cartao key={a.id} style={{ padding: 14, marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 600, color: pal.texto }}>{a.nome}{a.ticker ? ` · ${a.ticker}` : ""}</div>
                <div style={{ fontSize: 11.5, color: pal.textoSuave }}>
                  <span style={{ color: tipo?.cor, fontWeight: 600 }}>{tipo?.nome}</span>
                  {a.instituicao ? ` · ${a.instituicao}` : ""}
                  {a.tipo === "acao" ? ` · ${a.quantidade} cotas a PM ${ehTickerEUA(a.ticker) ? `US$ ${Number(a.precoMedio || 0).toFixed(2).replace(".", ",")}` : formatarMoeda(a.precoMedio)}` : a.tipo !== "outro" ? ` · ${a.percCDI || 100}% do CDI` : ""}
                  {a.vencimento ? ` · vence ${new Date(a.vencimento + "T00:00:00").toLocaleDateString("pt-BR")}` : ""}
                </div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div className="num-tab" style={{ fontSize: 16, fontWeight: 600, color: pal.texto }}>{formatarMoeda(atual)}</div>
                <div className="num-tab" style={{ fontSize: 11.5, color: lucro >= 0 ? VERDE : VERMELHO }}>{lucro >= 0 ? "+" : ""}{formatarMoeda(lucro)}{investido > 0 ? ` (${((lucro / investido) * 100).toFixed(1)}%)` : ""}</div>
              </div>
            </div>
            <div style={{ fontSize: 11, color: pal.textoSuave, marginTop: 6 }}>
              {a.tipo === "acao" && (semCotacao
                ? "Sem cotação ainda — usando o preço médio. Toque em Atualizar."
                : `Cotação ${moeda === "USD" ? `US$ ${preco.toFixed(2).replace(".", ",")}` : formatarMoeda(preco)}${variacao != null ? ` · ${variacao >= 0 ? "+" : "−"}${(Math.abs(variacao) * 100).toFixed(2).replace(".", ",")}% hoje` : ""}${moeda === "USD" && dolar ? ` · dólar ${formatarMoeda(dolar)}` : ""}${fonte ? ` · ${fonte}` : ""}`)}
              {a.tipo === "acao" && semDolar && " · aguardando o dólar para converter"}
              {a.tipo !== "acao" && manual && "Valor informado por você"}
              {a.tipo !== "acao" && estimado && (ir > 0 ? `Estimativa pelo CDI · bruto ${formatarMoeda(bruto)} · IR estimado ${formatarMoeda(ir)}` : "Estimativa pelo CDI (bruta)")}
              {a.tipo !== "acao" && semCDI && !manual && "CDI não carregado — mostrando só o valor aplicado"}
              {cartao && ` · Garante ${formatarMoeda(num(a.limiteGarantido) || 0)} de limite no ${cartao.nome}`}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
              <Botao variante="secundario" style={{ padding: "5px 9px", fontSize: 12 }} onClick={() => { setM({ tipo: "aporte", valor: "", data: hojeISO(), quantidade: "", preco: "" }); setMov({ ativo: a }); }}>{a.tipo === "acao" ? "Comprar / vender" : "Aporte / resgate"}</Botao>
              <Botao variante="fantasma" style={{ padding: "5px 9px", fontSize: 12 }} onClick={() => { setR({ valor: "", data: hojeISO() }); setRend(a); }}>Lançar rendimento recebido</Botao>
              <Botao variante="fantasma" style={{ padding: "5px 9px", fontSize: 12 }} onClick={() => abrirEdicao(a)}>Editar</Botao>
              <Botao variante="perigo" style={{ padding: "5px 9px", fontSize: 12 }} onClick={() => setExcluirId(a.id)}>Excluir</Botao>
            </div>
          </Cartao>
        );
      })}</div>}

      {modal && (
        <Modal titulo={modal.ativo ? "Editar investimento" : "Novo investimento"} onFechar={() => setModal(null)}>
          <form onSubmit={salvarAtivo} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {!modal.ativo && (
              <Campo label="Tipo">
                <select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value, descontaIR: e.target.value === "cdb" })} style={estiloInput(pal)}>
                  {TIPOS_INVEST.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                </select>
              </Campo>
            )}
            <Campo label="Nome"><input type="text" placeholder={f.tipo === "acao" ? "Ex.: Petrobras" : "Ex.: CDB Banco Inter 110% CDI"} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} style={estiloInput(pal)} required /></Campo>
            <Campo label="Instituição (opcional)"><input type="text" value={f.instituicao} onChange={(e) => setF({ ...f, instituicao: e.target.value })} style={estiloInput(pal)} /></Campo>
            {f.tipo === "acao" ? (
              <>
                <Campo label="Código (ticker): B3 como PETR4, EUA como AAPL"><input type="text" placeholder="PETR4 ou AAPL" value={f.ticker} onChange={(e) => setF({ ...f, ticker: e.target.value.toUpperCase() })} style={estiloInput(pal)} /></Campo>
                <div style={{ display: "flex", gap: 10 }}>
                  <Campo label="Quantidade"><input type="text" inputMode="decimal" value={f.quantidade} onChange={(e) => setF({ ...f, quantidade: e.target.value })} className="num-tab" style={estiloInput(pal)} /></Campo>
                  <Campo label={ehTickerEUA(f.ticker) ? "Preço médio (US$)" : "Preço médio (R$)"}><input type="text" inputMode="decimal" value={f.precoMedio} onChange={(e) => setF({ ...f, precoMedio: e.target.value })} className="num-tab" style={estiloInput(pal)} /></Campo>
                </div>
              </>
            ) : (
              <>
                {f.tipo !== "outro" && <Campo label="Rende quantos % do CDI?"><input type="text" inputMode="decimal" value={f.percCDI} onChange={(e) => setF({ ...f, percCDI: e.target.value })} className="num-tab" style={estiloInput(pal)} /></Campo>}
                {!modal.ativo && (
                  <div style={{ display: "flex", gap: 10 }}>
                    <Campo label="Valor aplicado (R$)"><input type="text" inputMode="decimal" value={f.valorInicial} onChange={(e) => setF({ ...f, valorInicial: e.target.value })} className="num-tab" style={estiloInput(pal)} /></Campo>
                    <Campo label="Desde"><input type="date" value={f.dataInicio} onChange={(e) => setF({ ...f, dataInicio: e.target.value })} style={estiloInput(pal)} /></Campo>
                  </div>
                )}
                {f.tipo !== "outro" && (
                  <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13, color: pal.texto, cursor: "pointer" }}>
                    <input type="checkbox" checked={!!f.descontaIR} onChange={(e) => setF({ ...f, descontaIR: e.target.checked })} style={{ marginTop: 3 }} />
                    <span>Estimar o IR (tabela regressiva)<span style={{ display: "block", fontSize: 11.5, color: pal.textoSuave }}>Marque para CDB. Caixinhas costumam mostrar o saldo já líquido.</span></span>
                  </label>
                )}
                {f.tipo === "cdb" && <Campo label="Vencimento (opcional)"><input type="date" value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} style={estiloInput(pal)} /></Campo>}
                <Campo label={f.tipo === "outro" ? "Valor atual (R$)" : "Valor atual do extrato (opcional, substitui a estimativa)"}><input type="text" inputMode="decimal" value={f.valorAtualManual} onChange={(e) => setF({ ...f, valorAtualManual: e.target.value })} className="num-tab" style={estiloInput(pal)} /></Campo>
              </>
            )}
            {cartoesCredito.length > 0 && (
              <>
                <Campo label="Garante limite de qual cartão? (opcional)">
                  <select value={f.cartaoId} onChange={(e) => setF({ ...f, cartaoId: e.target.value })} style={estiloInput(pal)}>
                    <option value="">Nenhum</option>
                    {cartoesCredito.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                </Campo>
                {f.cartaoId && <Campo label="Limite que ele libera (R$)"><input type="text" inputMode="decimal" value={f.limiteGarantido} onChange={(e) => setF({ ...f, limiteGarantido: e.target.value })} className="num-tab" style={estiloInput(pal)} /></Campo>}
              </>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Botao variante="fantasma" onClick={() => setModal(null)}>Cancelar</Botao>
              <Botao type="submit">Salvar</Botao>
            </div>
          </form>
        </Modal>
      )}

      {mov && (
        <Modal titulo={`${mov.ativo.nome} — ${mov.ativo.tipo === "acao" ? "compra / venda" : "aporte / resgate"}`} onFechar={() => setMov(null)} largura={400}>
          <form onSubmit={salvarMov} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", gap: 8 }}>
              {[["aporte", mov.ativo.tipo === "acao" ? "Compra" : "Aporte"], ["resgate", mov.ativo.tipo === "acao" ? "Venda" : "Resgate"]].map(([v, rotulo]) => (
                <button key={v} type="button" onClick={() => setM({ ...m, tipo: v })} style={{ flex: 1, padding: 8, borderRadius: 8, border: `1px solid ${m.tipo === v ? "transparent" : pal.borda}`, background: m.tipo === v ? cor : "transparent", color: m.tipo === v ? "#fff" : pal.texto, fontSize: 13, cursor: "pointer" }}>{rotulo}</button>
              ))}
            </div>
            {mov.ativo.tipo === "acao" ? (
              <div style={{ display: "flex", gap: 10 }}>
                <Campo label="Quantidade"><input type="text" inputMode="decimal" value={m.quantidade} onChange={(e) => setM({ ...m, quantidade: e.target.value })} className="num-tab" style={estiloInput(pal)} /></Campo>
                {m.tipo === "aporte" && <Campo label={ehTickerEUA(mov.ativo.ticker) ? "Preço (US$)" : "Preço (R$)"}><input type="text" inputMode="decimal" value={m.preco} onChange={(e) => setM({ ...m, preco: e.target.value })} className="num-tab" style={estiloInput(pal)} /></Campo>}
              </div>
            ) : (
              <>
                <Campo label="Valor (R$)"><input type="text" inputMode="decimal" value={m.valor} onChange={(e) => setM({ ...m, valor: e.target.value })} className="num-tab" style={estiloInput(pal)} /></Campo>
                <Campo label="Data"><input type="date" value={m.data} onChange={(e) => setM({ ...m, data: e.target.value })} style={estiloInput(pal)} /></Campo>
              </>
            )}
            <div style={{ fontSize: 11.5, color: pal.textoSuave }}>Isto atualiza só o investimento; o saldo das suas contas não muda.</div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Botao variante="fantasma" onClick={() => setMov(null)}>Cancelar</Botao>
              <Botao type="submit">Salvar</Botao>
            </div>
          </form>
        </Modal>
      )}

      {rend && (
        <Modal titulo={`Rendimento recebido — ${rend.nome}`} onFechar={() => setRend(null)} largura={400}>
          <form onSubmit={salvarRend} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 12.5, color: pal.textoSuave }}>Cria uma receita com origem "Rendimentos" (dividendo, juros, resgate de lucro) na sua conta principal.</div>
            <Campo label="Valor (R$)"><input type="text" inputMode="decimal" value={r.valor} onChange={(e) => setR({ ...r, valor: e.target.value })} className="num-tab" style={estiloInput(pal)} /></Campo>
            <Campo label="Data"><input type="date" value={r.data} onChange={(e) => setR({ ...r, data: e.target.value })} style={estiloInput(pal)} /></Campo>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Botao variante="fantasma" onClick={() => setRend(null)}>Cancelar</Botao>
              <Botao type="submit">Lançar receita</Botao>
            </div>
          </form>
        </Modal>
      )}

      {mercadoAberto && (
        <Modal titulo="Dados de mercado" onFechar={() => setMercadoAberto(false)} largura={420}>
          <form onSubmit={(e) => { e.preventDefault(); atualizarMercado({ ...mercado, cdiAnual: mk.cdiAnual === "" ? undefined : num(mk.cdiAnual) }); setMercadoAberto(false); }} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 12.5, color: pal.textoSuave }}>
              Cotações (B3 e EUA), dólar, CDI, Selic e IPCA são buscados num servidor seu (Supabase) quando você toca em "Atualizar" e automaticamente a cada poucos minutos com esta tela aberta.
              Só se a busca falhar é que vale digitar o CDI aqui.
            </div>
            <Campo label="CDI (% ao ano), só se a busca falhar"><input type="text" inputMode="decimal" value={mk.cdiAnual} onChange={(e) => setMk({ ...mk, cdiAnual: e.target.value })} className="num-tab" style={estiloInput(pal)} /></Campo>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Botao variante="fantasma" onClick={() => setMercadoAberto(false)}>Cancelar</Botao>
              <Botao type="submit">Salvar</Botao>
            </div>
          </form>
        </Modal>
      )}

      {excluirId && (
        <Confirmacao msg="Excluir este investimento? Os lançamentos de rendimento já criados continuam existindo." onCancelar={() => setExcluirId(null)} onConfirmar={() => { excluirInvestimento(excluirId); setExcluirId(null); }} />
      )}
    </div>
  );
}
