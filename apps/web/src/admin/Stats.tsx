import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../api";
import { Bars, Columns, Grid, Kpi, Loading, PageHead, PeriodTabs, Section, fmtDate, label, money, num, rangeQuery, type Period } from "../ui";

type Stats = {
  structures: { byStatus: Record<string, number>; total: number };
  users: number;
  products: number;
  current: { activeMerchants: number; sales: number; volume: number; signups: number };
  previous: { activeMerchants: number; sales: number; volume: number; signups: number };
  changes: { activeMerchants: number | null; sales: number | null; signups: number | null };
  series: { day: string; sales: number; volume: number; signups: number; activeMerchants: number }[];
  byBusinessType: { businessType: string; other: string | null; n: number }[];
  byCity: { city: string; n: number }[];
  topActive: { structureId: string; name: string; city: string; businessType: string; sales: number; lastSaleAt: string }[];
  dormant: { count: number; items: { _id: string; name: string; city: string; businessType: string; createdAt: string }[] };
};

const STATUS = [
  ["APPROVED", "Validés", "badge-ok"],
  ["PENDING", "En attente", "badge-warn"],
  ["INFO_REQUESTED", "Infos demandées", "badge-warn"],
  ["SUSPENDED", "Suspendus", "badge-bad"],
  ["REJECTED", "Rejetés", "badge-bad"],
] as const;

const cityName = (c: string) => c.charAt(0) + c.slice(1).toLowerCase();

export default function AdminStats() {
  const [period, setPeriod] = useState<Period>("last30");
  const [s, setS] = useState<Stats | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    api<Stats>(`/admin/stats?${rangeQuery(period)}`)
      .then((r) => live && (setS(r), setError("")))
      .catch((e) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [period]);

  const approved = s?.structures.byStatus.APPROVED || 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <PageHead title="Statistiques" sub="Activité de la plateforme : qui utilise G-STOCK, et combien.">
        <PeriodTabs value={period} onChange={setPeriod} />
      </PageHead>
      {error && <div className="error" role="alert">{error}</div>}
      {!s && !error && <Loading />}
      {s && (
        <>
          <Grid>
            <Kpi tone="dark" label="Commerces actifs" value={num(s.current.activeMerchants)} change={s.changes.activeMerchants} hint={`au moins une vente · sur ${num(approved)} validés`} />
            <Kpi label="Ventes enregistrées" value={num(s.current.sales)} change={s.changes.sales} hint={`Volume ${money(s.current.volume)}`} />
            <Kpi label="Nouvelles inscriptions" value={num(s.current.signups)} change={s.changes.signups} />
            <Kpi label="À valider" value={num((s.structures.byStatus.PENDING || 0) + (s.structures.byStatus.INFO_REQUESTED || 0))} tone={s.structures.byStatus.PENDING ? "warn" : undefined} hint="demandes en attente" />
          </Grid>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))", gap: 16 }}>
            <Section title="Commerces actifs par jour">
              <Columns data={s.series} value={(d) => d.activeMerchants} caption="Nombre de commerces ayant vendu, par jour" />
            </Section>
            <Section title="Ventes par jour">
              <Columns data={s.series} value={(d) => d.sales} color="var(--success)" caption="Nombre de ventes par jour" />
            </Section>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: 16 }}>
            <Section title="Commerces" action={<Link to="/admin/demandes" style={{ fontSize: 13, fontWeight: 700 }}>Gérer →</Link>}>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {STATUS.map(([k, l, b]) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className={`badge ${b}`}>{l}</span>
                    <strong className="num">{num(s.structures.byStatus[k] || 0)}</strong>
                  </div>
                ))}
                <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--line)", paddingTop: 8, fontWeight: 800 }}>
                  <span>Total</span>
                  <span className="num">{num(s.structures.total)}</span>
                </div>
                <div style={{ fontSize: 13, color: "var(--muted-2)" }}>
                  <span className="num">{num(s.users)}</span> comptes commerçants · <span className="num">{num(s.products)}</span> produits suivis
                </div>
              </div>
            </Section>
            <Section title="Par activité (validés)">
              <Bars items={s.byBusinessType.map((b) => ({ key: `${b.businessType}-${b.other}`, label: b.other || label("businessTypes", b.businessType), value: b.n, display: num(b.n) }))} empty="Aucun commerce validé." />
            </Section>
            <Section title="Par ville (validés)">
              <Bars color="var(--success)" items={s.byCity.map((c) => ({ key: c.city, label: cityName(c.city), value: c.n, display: num(c.n) }))} empty="Aucun commerce validé." />
            </Section>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))", gap: 16 }}>
            <Section title="Les plus actifs">
              {s.topActive.length ? (
                <table className="table">
                  <thead><tr><th>Commerce</th><th>Ville</th><th className="r">Ventes</th><th className="r">Dernière vente</th></tr></thead>
                  <tbody>
                    {s.topActive.map((t) => (
                      <tr key={t.structureId}>
                        <td style={{ fontWeight: 800 }}>{t.name}<div style={{ fontSize: 12, color: "var(--muted-2)", fontWeight: 500 }}>{label("businessTypes", t.businessType)}</div></td>
                        <td>{t.city}</td>
                        <td className="r num" style={{ fontWeight: 800 }}>{num(t.sales)}</td>
                        <td className="r num">{fmtDate(t.lastSaleAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p style={{ margin: 0, color: "var(--muted-2)" }}>Aucune vente sur la période.</p>
              )}
            </Section>
            <Section title={`À relancer · ${num(s.dormant.count)}`}>
              <p style={{ margin: 0, fontSize: 13, color: "var(--muted-2)" }}>Commerces validés sans aucune vente depuis 14 jours : un appel pour les aider à démarrer.</p>
              {s.dormant.items.length ? (
                <table className="table">
                  <thead><tr><th>Commerce</th><th>Ville</th><th className="r">Inscrit le</th></tr></thead>
                  <tbody>
                    {s.dormant.items.map((d) => (
                      <tr key={d._id}>
                        <td style={{ fontWeight: 800 }}>{d.name}<div style={{ fontSize: 12, color: "var(--muted-2)", fontWeight: 500 }}>{label("businessTypes", d.businessType)}</div></td>
                        <td>{d.city}</td>
                        <td className="r num">{fmtDate(d.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p style={{ margin: 0, color: "var(--success-ink)", fontWeight: 700 }}>Tous les commerces validés ont vendu récemment.</p>
              )}
            </Section>
          </div>
        </>
      )}
    </div>
  );
}
