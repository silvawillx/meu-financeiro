import { OCRE } from "../tema.js";
import { formatarMoeda } from "../lib/formato.js";

// A "régua do mês": um traço por dia. O ponto ocre é hoje, as hastes mostram os dias com conta a pagar
// (laranja-claro; vermelho se já venceu) e com dinheiro a receber (verde-claro). Pensada para fundo escuro.
export function ReguaDoMes({ regua }) {
  const { dias, diaHoje, marcas, ehAtual } = regua;
  const lista = Array.from({ length: dias }, (_, i) => i + 1);
  const resumo = `Régua do mês com ${dias} dias.${ehAtual ? ` Hoje é dia ${diaHoje}.` : ""} ${
    marcas.length ? "Marcas: " + marcas.map((m) => `dia ${m.dia}, ${m.tipo === "saida" ? "pagar" : "receber"} ${formatarMoeda(m.total)}${m.vencida ? ", vencida" : ""}`).join("; ") + "." : "Sem contas pendentes."
  }`;
  const haste = (m, deslocar) => (
    <span key={m.tipo} style={{
      position: "absolute", bottom: 14, width: 3, height: 28, borderRadius: 2, transform: `translateX(${deslocar}px)`,
      background: m.tipo === "entrada" ? "#7FE0B8" : m.vencida ? "#FF6B52" : "#FFB39F",
    }} />
  );
  return (
    <div role="img" aria-label={resumo}>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${dias}, minmax(0, 1fr))`, height: 60 }}>
        {lista.map((d) => {
          const doDia = marcas.filter((m) => m.dia === d);
          const passou = d < diaHoje;
          const hoje = d === diaHoje;
          return (
            <div key={d} style={{ position: "relative", display: "flex", justifyContent: "center", alignItems: "flex-end" }}>
              {doDia.map((m, i) => haste(m, doDia.length > 1 ? (i === 0 ? -3 : 3) : 0))}
              {hoje ? (
                <span style={{ width: 14, height: 14, borderRadius: "50%", background: OCRE, boxShadow: "0 0 0 4px rgba(226,164,0,0.28)", marginBottom: 4 }} />
              ) : (
                <span style={{ width: 2, height: d % 5 === 0 ? 12 : 8, borderRadius: 1, background: passou ? "rgba(255,255,255,0.78)" : "rgba(255,255,255,0.3)" }} />
              )}
            </div>
          );
        })}
      </div>
      <div style={{ position: "relative", height: 20, marginTop: 6, fontSize: 12, color: "rgba(255,255,255,0.65)" }}>
        <span style={{ position: "absolute", left: 0 }}>dia 1</span>
        <span style={{ position: "absolute", right: 0 }}>dia {dias}</span>
        {ehAtual && diaHoje > 4 && diaHoje < dias - 4 && (
          <span style={{ position: "absolute", left: `${((diaHoje - 0.5) / dias) * 100}%`, transform: "translateX(-50%)", color: OCRE, fontWeight: 600 }}>hoje, dia {diaHoje}</span>
        )}
      </div>
    </div>
  );
}
