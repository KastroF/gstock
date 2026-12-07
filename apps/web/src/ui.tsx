import { type ReactNode } from "react";
import shared from "@gstock/shared";

export const money = (n: number | null | undefined) => (n == null ? "—" : shared.formatXaf(n) as string);
export const num = (n: number) => shared.formatXaf(n, { symbol: "" }) as string;
export const label = (path: string, code: string): string => {
  let o: any = shared.i18n.fr;
  for (const k of path.split(".")) o = o?.[k];
  return o?.[code] || code;
};
export const fmtDate = (d?: string | Date | null, time = false) =>
  d ? new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit" } : {}) }) : "—";
const shortDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

/* ── Périodes ─────────────────────────────────────────── */
export type Period = "today" | "week" | "month" | "last30" | "last90";
export const PERIODS: { key: Period; label: string }[] = [
  { key: "today", label: "Aujourd'hui" },
  { key: "week", label: "7 jours" },
  { key: "month", label: "Ce mois" },
  { key: "last30", label: "30 jours" },
  { key: "last90", label: "90 jours" },
];
const dayStart = (d = 0) => {
  const x = new Date();
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() + d);
  return x;
};
export function rangeOf(p: Period): [Date, Date] {
  const end = dayStart(1);
  if (p === "today") return [dayStart(), end];
  if (p === "week") return [dayStart(-6), end];
  if (p === "last30") return [dayStart(-29), end];
  if (p === "last90") return [dayStart(-89), end];
  const m = dayStart();
  m.setDate(1);
  return [m, end];
}
export const rangeQuery = (p: Period) => {
  const [from, to] = rangeOf(p);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Libreville";
  return new URLSearchParams({ from: from.toISOString(), to: to.toISOString(), tz }).toString();
};

export function PeriodTabs({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <div role="tablist" aria-label="Période" style={{ display: "flex", flexWrap: "wrap", gap: 4, background: "var(--surface)", padding: 4, borderRadius: 999, width: "fit-content" }}>
      {PERIODS.map((p) => (
        <button key={p.key} role="tab" aria-selected={value === p.key} className={`tab${value === p.key ? " active" : ""}`} onClick={() => onChange(p.key)}>
          {p.label}
        </button>
      ))}
    </div>
  );
}

/* ── Mise en page ─────────────────────────────────────── */
export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <header style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end", justifyContent: "space-between", marginBottom: 24 }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 30, fontWeight: 800, letterSpacing: -0.5 }}>{title}</h1>
        {sub && <p style={{ margin: "6px 0 0", color: "var(--muted-2)", fontWeight: 500 }}>{sub}</p>}
      </div>
      {children}
    </header>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="card" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }} aria-label={title}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export const Grid = ({ min = 220, children }: { min?: number; children: ReactNode }) => (
  <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))`, gap: 16 }}>{children}</div>
);

export function Kpi({ label, value, hint, change, tone, negative }: { label: string; value: string; hint?: string; change?: number | null; tone?: "dark" | "warn"; negative?: boolean }) {
  const dark = tone === "dark";
  return (
    <div className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 6, background: dark ? "var(--ink)" : tone === "warn" ? "var(--warn-bg)" : undefined }}>
      <span style={{ fontSize: 13, fontWeight: 600, color: dark ? "#bdb3e0" : tone === "warn" ? "var(--warn-ink)" : "var(--muted-2)" }}>{label}</span>
      <strong className="num" style={{ fontSize: 28, letterSpacing: -0.5, color: negative ? (dark ? "#ff8a8f" : "var(--danger-ink)") : dark ? "var(--lime)" : tone === "warn" ? "var(--warn-ink)" : "var(--ink)" }}>
        {value}
      </strong>
      {change !== undefined && (
        <span style={{ fontSize: 12, fontWeight: 700, color: dark ? "#e4def7" : change == null ? "var(--muted-2)" : change >= 0 ? "var(--success-ink)" : "var(--danger-ink)" }}>
          {change == null ? "Pas de comparaison" : <><span className="num">{`${change > 0 ? "+" : ""}${String(change).replace(".", ",")} %`}</span> vs période précédente</>}
        </span>
      )}
      {hint && <span style={{ fontSize: 12, color: dark ? "#bdb3e0" : "var(--muted-2)" }}>{hint}</span>}
    </div>
  );
}

/** Colonnes jour par jour, doublées d'un tableau lisible par les lecteurs d'écran. */
export function Columns({ data, value, format = num, color = "var(--violet)", caption }: { data: { day: string }[]; value: (d: any) => number; format?: (n: number) => string; color?: string; caption: string }) {
  const max = Math.max(1, ...data.map(value));
  if (data.length < 2) return null;
  return (
    <figure style={{ margin: 0 }}>
      <div aria-hidden style={{ display: "flex", alignItems: "flex-end", gap: data.length > 40 ? 1 : 4, height: 180 }}>
        {data.map((d) => (
          <div key={d.day} title={`${shortDay(d.day)} : ${format(value(d))}`} style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end" }}>
            <div style={{ width: "100%", height: `${Math.max(1.5, (value(d) / max) * 100)}%`, background: value(d) ? color : "var(--line)", borderRadius: 4 }} />
          </div>
        ))}
      </div>
      <div aria-hidden style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--muted-2)", marginTop: 6 }}>
        <span>{shortDay(data[0].day)}</span>
        <span>{shortDay(data[data.length - 1].day)}</span>
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.day}>
              <th scope="row">{shortDay(d.day)}</th>
              <td>{format(value(d))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export function Bars({ items, color = "var(--violet)", empty = "Rien sur la période." }: { items: { key: string; label: string; value: number; display: string; sub?: string }[]; color?: string; empty?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <p style={{ margin: 0, color: "var(--muted-2)" }}>{empty}</p>;
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 14 }}>
      {items.map((i) => (
        <li key={i.key} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14 }}>
            <span style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.label}</span>
            <strong className="num">{i.display}</strong>
          </div>
          <div aria-hidden style={{ height: 8, borderRadius: 4, background: "var(--lilac)", overflow: "hidden" }}>
            <div style={{ width: `${Math.max(2, (i.value / max) * 100)}%`, height: "100%", background: color, borderRadius: 4 }} />
          </div>
          {i.sub && <span style={{ fontSize: 12, color: "var(--muted-2)" }}>{i.sub}</span>}
        </li>
      ))}
    </ul>
  );
}

export function Line({ label, value, strong, sign }: { label: string; value: string; strong?: boolean; sign?: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: strong ? 16 : 14, fontWeight: strong ? 800 : 600, padding: "6px 0", borderTop: strong ? "1px solid var(--line)" : undefined }}>
      <span>{sign ? `${sign} ${label}` : label}</span>
      <span className="num">{value}</span>
    </div>
  );
}

export const Loading = () => <p role="status" style={{ color: "var(--muted-2)" }}>Chargement…</p>;
export const Empty = ({ children }: { children: ReactNode }) => <p style={{ margin: 0, color: "var(--muted-2)" }}>{children}</p>;
