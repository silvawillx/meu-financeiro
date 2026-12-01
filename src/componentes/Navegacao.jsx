import { Home, Receipt, Landmark, CalendarRange, BarChart3, Settings, Plus } from "lucide-react";
import { useApp } from "../contexto.js";
import { OCRE } from "../tema.js";

// O app tem 6 seções. Dentro de cada uma, abas levam às telas (cada aba é uma tela que já existia).
export const SECOES = [
  { id: "inicio", label: "Início", icone: Home, abas: [{ id: "dashboard", label: "Resumo" }] },
  { id: "lancamentos", label: "Lançamentos", icone: Receipt, abas: [
    { id: "lancamentos", label: "Lançamentos" }, { id: "calendario", label: "Calendário" },
    { id: "recorrentes", label: "Recorrentes" }, { id: "favoritos", label: "Favoritos" },
  ] },
  { id: "dinheiro", label: "Dinheiro", icone: Landmark, abas: [
    { id: "contas", label: "Contas" }, { id: "cartoes", label: "Cartões" },
    { id: "dividas", label: "Dívidas" }, { id: "investimentos", label: "Investimentos" },
  ] },
  { id: "planejar", label: "Planejar", icone: CalendarRange, abas: [
    { id: "projecao", label: "Projeção" }, { id: "simulador", label: "Simulador de compra" },
    { id: "metas", label: "Metas" }, { id: "viagens", label: "Viagens" },
  ] },
  { id: "analises", label: "Análises", icone: BarChart3, abas: [{ id: "estatisticas", label: "Estatísticas" }] },
  { id: "ajustes", label: "Ajustes", icone: Settings, abas: [{ id: "config", label: "Configurações" }, { id: "backup", label: "Backup e dados" }] },
];

export const secaoDaPagina = (pagina) => SECOES.find((s) => s.abas.some((a) => a.id === pagina)) || SECOES[0];

const MENU_CLARO = "#0E2A35";
const MENU_ESCURO = "#07131A";

// Marca: uma régua com a marca de "hoje" em ocre.
function Marca() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#17394A" />
      <path d="M8 21V14M13 21V16.5M19 21V14M24 21V16.5" stroke="#E8EFF1" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M13 8.5v3.2" stroke={OCRE} strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function Sidebar({ paginaAtiva, onSecao, aberta, onFechar }) {
  const { tema } = useApp();
  const atual = secaoDaPagina(paginaAtiva);
  return (
    <>
      {aberta && <div onClick={onFechar} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 40, display: "none" }} className="overlay-mobile" />}
      <nav aria-label="Menu principal" className={`sidebar ${aberta ? "sidebar-aberta" : ""}`}
        style={{ background: tema === "escuro" ? MENU_ESCURO : MENU_CLARO, width: 232, flexShrink: 0, padding: "22px 12px", display: "flex", flexDirection: "column", gap: 4, color: "#E8EFF1" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 10px", marginBottom: 26 }}>
          <Marca />
          <div className="titulo" style={{ fontSize: 17, lineHeight: 1.1, color: "#fff" }}>Meu Financeiro</div>
        </div>
        {SECOES.map((s) => {
          const Icone = s.icone;
          const ativo = atual.id === s.id;
          return (
            <button key={s.id} onClick={() => { onSecao(s); onFechar(); }} aria-current={ativo ? "page" : undefined}
              style={{
                position: "relative", display: "flex", alignItems: "center", gap: 12, padding: "11px 12px", borderRadius: 10, border: "none",
                background: ativo ? "rgba(255,255,255,0.09)" : "transparent", color: ativo ? "#fff" : "rgba(232,239,241,0.72)",
                fontSize: 15, fontWeight: ativo ? 600 : 500, cursor: "pointer", textAlign: "left",
              }}>
              {ativo && <span style={{ position: "absolute", left: 0, top: 9, bottom: 9, width: 3, borderRadius: 2, background: OCRE }} />}
              <Icone size={18} /> {s.label}
            </button>
          );
        })}
      </nav>
    </>
  );
}

// Abas da seção (só aparece quando a seção tem mais de uma tela).
export function AbasDaSecao({ paginaAtiva, onIr }) {
  const secao = secaoDaPagina(paginaAtiva);
  if (secao.abas.length < 2) return null;
  return (
    <div role="tablist" aria-label={secao.label} className="abas">
      {secao.abas.map((a) => {
        const ativa = a.id === paginaAtiva;
        return (
          <button key={a.id} role="tab" aria-selected={ativa} className={`aba ${ativa ? "aba-ativa" : ""}`} onClick={() => onIr(a.id)}>{a.label}</button>
        );
      })}
    </div>
  );
}

export function BarraInferior({ paginaAtiva, onSecao, onNovo }) {
  const { pal, cor, tema } = useApp();
  const atual = secaoDaPagina(paginaAtiva);
  const destaque = tema === "escuro" ? "#E8EFF1" : cor;
  const item = (id) => {
    const s = SECOES.find((x) => x.id === id);
    const Icone = s.icone;
    const ativo = atual.id === id;
    return (
      <button key={id} onClick={() => onSecao(s)} aria-current={ativo ? "page" : undefined}
        style={{ position: "relative", flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 3, border: "none", background: "none", color: ativo ? destaque : pal.textoSuave, fontSize: 11, fontWeight: ativo ? 600 : 500, cursor: "pointer", padding: "9px 0 8px" }}>
        {ativo && <span style={{ position: "absolute", top: 0, width: 22, height: 3, borderRadius: "0 0 3px 3px", background: OCRE }} />}
        <Icone size={21} /> {s.label}
      </button>
    );
  };
  return (
    <nav className="barra-inferior" aria-label="Atalhos" style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 30, background: pal.cartao, borderTop: `1px solid ${pal.borda}`, alignItems: "center", paddingBottom: "env(safe-area-inset-bottom)" }}>
      {item("inicio")}
      {item("lancamentos")}
      <div style={{ flex: 1, display: "flex", justifyContent: "center" }}>
        <button onClick={onNovo} aria-label="Novo lançamento" style={{ width: 54, height: 54, marginTop: -24, borderRadius: "50%", border: `4px solid ${pal.cartao}`, background: tema === "escuro" ? OCRE : cor, color: tema === "escuro" ? "#1A1400" : "#fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 6px 16px rgba(8,20,26,.28)", cursor: "pointer" }}>
          <Plus size={26} />
        </button>
      </div>
      {item("dinheiro")}
      {item("planejar")}
    </nav>
  );
}
