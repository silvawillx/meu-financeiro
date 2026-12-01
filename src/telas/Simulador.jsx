import { useMemo, useState } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, Legend } from "recharts";
import { Check, AlertTriangle, X } from "lucide-react";
import { useApp } from "../contexto.js";
import { VERDE, VERMELHO, ATENCAO, OCRE } from "../tema.js";
import { Botao, Cartao, Campo, estiloInput } from "../ui.jsx";
import { simularCompra, REGRAS } from "../lib/simulador.js";
import { addMeses, hojeISO, mesAtual, mesLabel, mesLabelCompleto } from "../lib/datas.js";
import { formatarMoeda, parseValorStr } from "../lib/formato.js";

const pct = (v) => `${Math.round(v * 100)}%`;
const VEREDITOS = {
  ok: { titulo: "Dá para comprar", cor: VERDE, Icone: Check },
  atencao: { titulo: "Dá, mas com cuidado", cor: ATENCAO, Icone: AlertTriangle },
  nao: { titulo: "Melhor esperar", cor: VERMELHO, Icone: X },
};

// Linha de resultado: rótulo e explicação à esquerda, valor à direita.
function Linha({ rotulo, detalhe, valor, destaque, primeiro }) {
  const { pal } = useApp();
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "13px 0", borderTop: primeiro ? "none" : `1px solid ${pal.bordaSuave}` }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 15, color: pal.texto }}>{rotulo}</div>
        {detalhe && <div style={{ fontSize: 13, color: pal.textoSuave, marginTop: 2 }}>{detalhe}</div>}
      </div>
      <div className="num-tab" style={{ fontSize: 16, fontWeight: 600, textAlign: "right", color: destaque || pal.texto, flexShrink: 0 }}>{valor}</div>
    </div>
  );
}

export function PainelSimulador() {
  const { contas, lancamentos, cartoes, recorrentes, metasEconomia, adicionarLancamento, setPagina, pal, cor, tema } = useApp();
  const [nome, setNome] = useState("");
  const [valorTxt, setValorTxt] = useState("");
  const [forma, setForma] = useState("avista");
  const [parcelasTxt, setParcelasTxt] = useState("10");
  const [jurosTxt, setJurosTxt] = useState("0");
  const [inicio, setInicio] = useState(mesAtual());
  const [essencial, setEssencial] = useState(false);
  const [rendaTxt, setRendaTxt] = useState("");

  const valor = parseValorStr(valorTxt) || 0;
  const meses = Array.from({ length: 12 }, (_, i) => addMeses(`${mesAtual()}-01`, i).slice(0, 7));
  const r = useMemo(() => simularCompra({
    valor, forma, parcelas: parseInt(parcelasTxt, 10) || 1, jurosMes: parseValorStr(jurosTxt) || 0, inicio, essencial,
    rendaInformada: parseValorStr(rendaTxt) || null, contas, lancamentos, cartoes, recorrentes, metasEconomia,
  }), [valor, forma, parcelasTxt, jurosTxt, inicio, essencial, rendaTxt, contas, lancamentos, cartoes, recorrentes, metasEconomia]);

  const planejar = () => {
    const contaId = (contas.find((c) => c.padrao) || contas[0])?.id || "";
    const hoje = hojeISO();
    const data = inicio === hoje.slice(0, 7) ? hoje : `${inicio}-10`;
    const base = { tipo: "despesa", data, categoria: "Compras", descricao: nome.trim() || "Compra planejada", pessoa: "", status: "A pagar", contaId, cartaoId: "", observacoes: "Criado pelo simulador de compra", anexo: null, escopo: "pessoal" };
    if (r.parcelado) adicionarLancamento({ ...base, parcelado: true, valorTotalParcelamento: String(r.totalPago), qtdParcelas: String(r.parcelas), parcelaAtual: "1" }, null);
    else adicionarLancamento(base, r.valor);
  };

  const v = r ? VEREDITOS[r.veredito] : null;
  const dadosGrafico = r ? r.rotulosMeses.map((m, i) => ({ mes: mesLabel(m), semCompra: r.semCompra[i], comCompra: r.comCompra[i] })) : [];
  const rendaEstimada = r && r.fonteRenda !== "informada" ? r.renda : null;

  return (
    <div className="sim-grade">
      <section aria-label="Dados da compra">
        <h2 className="titulo" style={{ fontSize: 20, margin: "0 0 14px", color: pal.texto }}>O que você quer comprar?</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Campo label="Nome (opcional)"><input type="text" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: cadeira de escritório" style={estiloInput(pal)} /></Campo>
          <Campo label="Quanto custa (R$)"><input type="text" inputMode="decimal" value={valorTxt} onChange={(e) => setValorTxt(e.target.value)} placeholder="0,00" className="num-tab" style={{ ...estiloInput(pal), fontSize: 20, fontWeight: 600 }} /></Campo>

          <div role="group" aria-label="Forma de pagamento" style={{ display: "flex", gap: 8 }}>
            {[["avista", "À vista"], ["parcelado", "Parcelado"]].map(([id, rotulo]) => (
              <button key={id} type="button" aria-pressed={forma === id} onClick={() => setForma(id)}
                style={{ flex: 1, padding: "11px", borderRadius: 10, border: `1px solid ${forma === id ? "transparent" : pal.borda}`, background: forma === id ? (tema === "escuro" ? OCRE : cor) : "transparent", color: forma === id ? (tema === "escuro" ? "#1A1400" : "#fff") : pal.texto, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>{rotulo}</button>
            ))}
          </div>

          {forma === "parcelado" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Campo label="Em quantas vezes"><input type="number" min="2" max="48" inputMode="numeric" value={parcelasTxt} onChange={(e) => setParcelasTxt(e.target.value)} style={estiloInput(pal)} /></Campo>
              <Campo label="Juros ao mês (%)"><input type="text" inputMode="decimal" value={jurosTxt} onChange={(e) => setJurosTxt(e.target.value)} className="num-tab" style={estiloInput(pal)} /></Campo>
              <div style={{ gridColumn: "span 2", fontSize: 13, color: pal.textoSuave, marginTop: -4 }}>Deixe 0 se a loja parcela sem juros.</div>
            </div>
          )}

          <Campo label="Quando você pretende pagar">
            <select value={inicio} onChange={(e) => setInicio(e.target.value)} style={estiloInput(pal)}>
              {meses.map((m, i) => <option key={m} value={m}>{i === 0 ? "Este mês" : mesLabelCompleto(m)}</option>)}
            </select>
          </Campo>

          <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer", fontSize: 15, color: pal.texto }}>
            <input type="checkbox" checked={essencial} onChange={(e) => setEssencial(e.target.checked)} style={{ marginTop: 3 }} />
            <span>É uma compra essencial<span style={{ display: "block", fontSize: 13, color: pal.textoSuave }}>Algo de que você precisa, como remédio, conserto ou equipamento de trabalho. O limite aceito é maior.</span></span>
          </label>

          <Campo label="Sua renda por mês (R$)">
            <input type="text" inputMode="decimal" value={rendaTxt} onChange={(e) => setRendaTxt(e.target.value)} placeholder={rendaEstimada ? String(rendaEstimada).replace(".", ",") : "Digite sua renda"} className="num-tab" style={estiloInput(pal)} />
          </Campo>
          <div style={{ fontSize: 13, color: pal.textoSuave, marginTop: -6 }}>
            {r?.fonteRenda === "recorrentes" && "Calculada a partir das suas entradas recorrentes. Digite outro valor para testar outra renda."}
            {r?.fonteRenda === "media" && "Calculada pela média das suas entradas dos últimos 3 meses. Digite outro valor para ajustar."}
            {(!r || r.fonteRenda === "nenhuma") && "Não achei entradas para calcular. Digite a renda para ver o peso da compra."}
            {r?.fonteRenda === "informada" && "Usando a renda que você digitou."}
          </div>
        </div>
      </section>

      <section aria-label="Resultado" aria-live="polite">
        {!r ? (
          <Cartao style={{ padding: 22, fontSize: 15, color: pal.textoSuave, lineHeight: 1.5 }}>
            Digite quanto custa e escolha como vai pagar. Aqui você vê quanto a compra pesa na sua renda, o que acontece com o seu saldo nos próximos meses e a partir de quanto de renda ela deixa de apertar.
          </Cartao>
        ) : (
          <>
            <div style={{ borderRadius: 18, background: pal.cartao, border: `1px solid ${pal.borda}`, borderLeft: `6px solid ${v.cor}`, padding: "18px 20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ width: 30, height: 30, borderRadius: "50%", background: v.cor, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><v.Icone size={17} aria-hidden="true" /></span>
                <h2 className="titulo" style={{ fontSize: 24, margin: 0, color: pal.texto }}>{v.titulo}</h2>
              </div>
              <ul style={{ margin: "12px 0 0", paddingLeft: 20, color: pal.texto, fontSize: 15, lineHeight: 1.5 }}>
                {r.motivos.map((m, i) => <li key={i}>{m.texto}</li>)}
              </ul>
            </div>

            <Cartao style={{ padding: "4px 18px", marginTop: 14 }}>
              {r.renda ? (
                <Linha primeiro rotulo="Peso na sua renda"
                  detalhe={r.parcelado ? `Cada parcela, em relação a ${formatarMoeda(r.renda)} por mês. O recomendado é até ${pct(r.limParcela)}.` : `A compra inteira, em relação a ${formatarMoeda(r.renda)} por mês. O recomendado é até ${pct(r.limAvista)}.`}
                  valor={`${(r.pesoRenda * 100).toFixed(1).replace(".", ",")}%`} destaque={r.pesoRenda > (r.parcelado ? r.limParcela : r.limAvista) ? ATENCAO : VERDE} />
              ) : (
                <Linha primeiro rotulo="Peso na sua renda" detalhe="Digite sua renda mensal para calcular." valor="—" />
              )}
              {r.renda && r.parcelado && (
                <Linha rotulo="Contas fixas e parcelas por mês" detalhe={`Antes da compra era ${pct(r.comprometAntes)} da renda. O recomendado é até ${pct(REGRAS.comprometimento)}.`} valor={pct(r.compromet)} destaque={r.compromet > REGRAS.comprometimento ? ATENCAO : VERDE} />
              )}
              <Linha rotulo="Menor saldo livre previsto" detalhe={`Em ${mesLabelCompleto(r.mesMenorSaldo)}, já descontando a reserva e as contas que vão vencer.`} valor={formatarMoeda(r.menorSaldo)} destaque={r.menorSaldo < 0 ? VERMELHO : undefined} />
              {r.parcelado && <Linha rotulo="Total pago" detalhe={r.juros > 0 ? `São ${formatarMoeda(r.juros)} de juros a mais que pagar à vista.` : "Sem juros: parcelar só divide o peso."} valor={formatarMoeda(r.totalPago)} />}
              <Linha rotulo="Renda mensal mínima para caber com folga" detalhe={r.parcelado ? `Para a parcela ficar em até ${pct(r.limParcela)} da renda e o total fixo em até ${pct(REGRAS.comprometimento)}.` : `Para a compra ficar em até ${pct(r.limAvista)} de um mês de renda.`} valor={formatarMoeda(r.rendaMinima)} destaque={r.renda && r.renda >= r.rendaMinima ? VERDE : ATENCAO} />
              <Linha rotulo="Quando dá para pagar à vista"
                detalhe={r.mesesParaJuntar === 0 ? `Seu saldo livre de hoje (${formatarMoeda(r.saldoLivreHoje)}) já cobre a compra.` : r.mesesParaJuntar ? `Guardando cerca de ${formatarMoeda(r.sobraMensal)} por mês, o que sobra depois das contas.` : "Hoje não sobra dinheiro por mês para juntar."}
                valor={r.mesesParaJuntar === 0 ? "Agora" : r.mesesParaJuntar ? `em ${r.mesesParaJuntar} ${r.mesesParaJuntar > 1 ? "meses" : "mês"}` : "—"} />
            </Cartao>

            <Cartao style={{ padding: "16px 12px 8px", marginTop: 14 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: pal.texto, padding: "0 6px 6px" }}>Saldo livre previsto, com e sem a compra</div>
              <ResponsiveContainer width="100%" height={210}>
                <LineChart data={dadosGrafico} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <XAxis dataKey="mes" tick={{ fontSize: 12, fill: pal.textoSuave }} axisLine={false} tickLine={false} />
                  <YAxis hide domain={["auto", "auto"]} />
                  <ReferenceLine y={0} stroke={VERMELHO} strokeDasharray="4 4" />
                  <Tooltip formatter={(x) => formatarMoeda(x)} />
                  <Legend verticalAlign="bottom" iconType="plainline" wrapperStyle={{ fontSize: 13 }} />
                  <Line name="Sem a compra" type="monotone" dataKey="semCompra" stroke={pal.textoSuave} strokeWidth={2} strokeDasharray="5 4" dot={false} />
                  <Line name="Com a compra" type="monotone" dataKey="comCompra" stroke={tema === "escuro" ? OCRE : cor} strokeWidth={3} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </Cartao>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
              <Botao onClick={planejar}>Planejar esta compra</Botao>
              <Botao variante="secundario" onClick={() => setPagina("projecao")}>Ver a projeção</Botao>
            </div>
            <p style={{ fontSize: 13, color: pal.textoSuave, margin: "12px 0 0", lineHeight: 1.5 }}>
              "Planejar" lança a compra como conta a pagar para ela aparecer na projeção. Os limites usados são regras de bolso: compra não essencial até {pct(REGRAS.avista.naoEssencial)} de um mês de renda, parcela até {pct(REGRAS.parcela.naoEssencial)} e contas fixas mais parcelas até {pct(REGRAS.comprometimento)}.
              É uma orientação, não uma garantia.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
