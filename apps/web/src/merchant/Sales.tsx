import { Fragment, useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import { Grid, Kpi, Loading, PageHead, PeriodTabs, Section, fmtDate, label, money, num, rangeOf, type Period } from "../ui";

type Sale = {
  _id: string;
  number: string;
  date: string;
  total: number;
  discount: number;
  status: "COMPLETED" | "CANCELLED";
  source: "REALTIME" | "INVENTORY_ESTIMATE";
  offline?: boolean;
  cancelReason?: string;
  payment: { method: string; customerName?: string; credited?: number };
  lines: { productName: string; packagingLabel?: string; qty: number; unitPrice: number; lineTotal: number }[];
};

export default function Sales() {
  const [period, setPeriod] = useState<Period>("week");
  const [items, setItems] = useState<Sale[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");

  const fetchPage = async (before?: string) => {
    const [from, to] = rangeOf(period);
    const p = new URLSearchParams({ from: from.toISOString(), to: to.toISOString(), limit: "100", ...(before ? { before } : {}) });
    return api<{ items: Sale[]; next: string | null }>(`/sales?${p}`);
  };

  useEffect(() => {
    setItems(null);
    fetchPage()
      .then((r) => (setItems(r.items), setNext(r.next), setError("")))
      .catch((e) => setError(errorMessage(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period]);

  const more = async () => {
    if (!next) return;
    try {
      const r = await fetchPage(next);
      setItems((x) => [...(x || []), ...r.items]);
      setNext(r.next);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const done = (items || []).filter((s) => s.status === "COMPLETED");
  const real = done.filter((s) => s.source === "REALTIME");

  return (
    <>
      <PageHead title="Ventes" sub="Les ventes se font à la caisse de l'application ; l'annulation aussi.">
        <PeriodTabs value={period} onChange={setPeriod} />
      </PageHead>
      {error && <div className="error" role="alert">{error}</div>}
      {!items && !error && <Loading />}
      {items && (
        <>
          <Grid>
            <Kpi label="Ventes chargées" value={num(real.length)} hint={next ? "Chargez la suite pour tout voir" : undefined} />
            <Kpi label="Encaissé et à crédit" value={money(real.reduce((a, s) => a + s.total, 0))} />
            <Kpi label="Annulées" value={num(items.length - done.length)} />
          </Grid>
          <Section title="Détail des ventes">
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>N°</th><th>Date</th><th>Paiement</th><th>Articles</th><th className="r">Total</th><th>État</th></tr>
                </thead>
                <tbody>
                  {items.map((s) => (
                    <Fragment key={s._id}>
                      <tr>
                        <td>
                          <button className="tab" aria-expanded={open === s._id} onClick={() => setOpen(open === s._id ? null : s._id)} style={{ padding: "4px 8px" }}>
                            <span className="num">{s.number}</span> {open === s._id ? "▴" : "▾"}
                          </button>
                        </td>
                        <td className="num">{fmtDate(s.date, true)}</td>
                        <td>
                          {s.source === "INVENTORY_ESTIMATE" ? "Estimée (inventaire)" : label("sale", s.payment.method)}
                          {s.payment.customerName ? ` · ${s.payment.customerName}` : ""}
                        </td>
                        <td className="num">{num(s.lines.length)}</td>
                        <td className="r num" style={{ fontWeight: 800, textDecoration: s.status === "CANCELLED" ? "line-through" : undefined }}>{money(s.total)}</td>
                        <td>
                          <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                            {s.status === "CANCELLED" ? (
                              <span className="badge badge-bad">Annulée</span>
                            ) : s.source === "INVENTORY_ESTIMATE" ? (
                              <span className="badge badge-neutral">Estimée</span>
                            ) : s.payment.method === "CREDIT" ? (
                              <span className="badge badge-warn">{s.payment.credited && s.payment.credited < s.total ? `Crédit ${money(s.payment.credited)}` : "À crédit"}</span>
                            ) : (
                              <span className="badge badge-ok">Encaissée</span>
                            )}
                            {s.offline && <span className="badge badge-neutral">Hors connexion</span>}
                          </span>
                        </td>
                      </tr>
                      {open === s._id && (
                        <tr>
                          <td colSpan={6} style={{ background: "#faf9fd" }}>
                            {s.lines.map((l, i) => (
                              <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, padding: "3px 0" }}>
                                <span>
                                  <span className="num">{num(l.qty)}</span> × {l.productName}
                                  {l.packagingLabel ? ` (${l.packagingLabel})` : ""} à <span className="num">{money(l.unitPrice)}</span>
                                </span>
                                <span className="num" style={{ fontWeight: 700 }}>{money(l.lineTotal)}</span>
                              </div>
                            ))}
                            {s.discount ? <div style={{ fontSize: 13 }}>Remise : <span className="num">{money(s.discount)}</span></div> : null}
                            {s.cancelReason ? <div style={{ fontSize: 13, color: "var(--danger-ink)" }}>Motif d'annulation : {s.cancelReason}</div> : null}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
              {!items.length && <p style={{ color: "var(--muted-2)" }}>Aucune vente sur la période.</p>}
            </div>
            {next && <button className="btn btn-secondary btn-sm" onClick={more} style={{ alignSelf: "center" }}>Charger la suite</button>}
          </Section>
        </>
      )}
    </>
  );
}
