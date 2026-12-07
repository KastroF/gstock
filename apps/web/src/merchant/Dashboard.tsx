import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../api";
import { Bars, Columns, Grid, Kpi, Line, Loading, PageHead, PeriodTabs, Section, label, money, num, rangeQuery, type Period } from "../ui";

type Figures = { count: number; revenue: number; estimatedRevenue: number; cogs: number; grossMargin: number; expenses: number; losses: number; result: number; creditSales: number };
type Dash = {
  current: Figures;
  previous: Figures;
  changes: { revenue: number | null; result: number | null; grossMargin: number | null };
  series: { day: string; revenue: number; margin: number; expenses: number; count: number }[];
  topProducts: { productId: string; name: string; qtyBase: number; revenue: number; margin: number }[];
  expensesByCategory: { categoryCode: string; amount: number }[];
  byPayment: Record<string, { amount: number; count: number }>;
  stock: { value: number; products: number; outOfStock: number; lowStock: number; toRestock: { productId: string; name: string; qtyBase: number; baseUnit: string; threshold: number }[] };
  receivables: { total: number; debtors: number };
  openGaps: number;
};

export default function Dashboard() {
  const [period, setPeriod] = useState<Period>("month");
  const [d, setD] = useState<Dash | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    api<Dash>(`/reports/dashboard?${rangeQuery(period)}`)
      .then((r) => live && (setD(r), setError("")))
      .catch((e) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [period]);

  const c = d?.current;
  return (
    <>
      <PageHead title="Tableau de bord" sub="Tous les chiffres sont calculés par G-STOCK à partir de vos ventes, achats, dépenses et inventaires.">
        <PeriodTabs value={period} onChange={setPeriod} />
      </PageHead>
      {error && <div className="error" role="alert">{error}</div>}
      {!d && !error && <Loading />}
      {d && c && (
        <>
          <Grid>
            <Kpi tone="dark" negative={c.result < 0} label="Résultat estimé" value={money(c.result)} change={d.changes.result} hint="Marge brute − dépenses − pertes" />
            <Kpi label="Chiffre d'affaires" value={money(c.revenue)} change={d.changes.revenue} hint={`${num(c.count)} ventes`} />
            <Kpi label="Marge brute" value={money(c.grossMargin)} change={d.changes.grossMargin} />
            <Kpi label="À recevoir des clients" value={money(d.receivables.total)} hint={`${num(d.receivables.debtors)} client(s)`} tone={d.receivables.total ? "warn" : undefined} />
          </Grid>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))", gap: 16 }}>
            <Section title="Ventes jour par jour">
              {d.series.length > 1 ? <Columns data={d.series} value={(s) => s.revenue} format={money} caption="Chiffre d'affaires par jour" /> : <Line label="Chiffre d'affaires du jour" value={money(c.revenue)} strong />}
            </Section>
            <Section title="Du chiffre d'affaires au résultat">
              <div>
                <Line label="Chiffre d'affaires" value={money(c.revenue)} />
                {c.estimatedRevenue ? <Line sign="+" label="Ventes estimées (inventaire)" value={money(c.estimatedRevenue)} /> : null}
                <Line sign="−" label="Coût des marchandises vendues" value={money(c.cogs)} />
                <Line strong label="Marge brute" value={money(c.grossMargin)} />
                <Line sign="−" label="Dépenses" value={money(c.expenses)} />
                <Line sign="−" label="Pertes, casse, consommation (au coût)" value={money(c.losses)} />
                <Line strong label="Résultat estimé" value={money(c.result)} />
              </div>
            </Section>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))", gap: 16 }}>
            <Section title="Meilleurs produits">
              <Bars items={d.topProducts.map((p) => ({ key: p.productId, label: p.name, value: p.revenue, display: money(p.revenue), sub: `Marge ${money(p.margin)}` }))} />
            </Section>
            <Section title="Dépenses par catégorie" action={<Link to="/espace/depenses" style={{ fontSize: 13, fontWeight: 700 }}>Voir →</Link>}>
              <Bars color="var(--warn-ink)" items={d.expensesByCategory.map((x) => ({ key: x.categoryCode, label: label("catalog.EXPENSE_CATEGORY", x.categoryCode), value: x.amount, display: money(x.amount) }))} empty="Aucune dépense sur la période." />
            </Section>
            <Section title="Encaissements">
              <Bars color="var(--success)" items={Object.entries(d.byPayment).map(([m, v]) => ({ key: m, label: `${label("sale", m)} · ${num(v.count)}`, value: v.amount, display: money(v.amount) }))} />
            </Section>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))", gap: 16 }}>
            <Section title="Stock">
              <div>
                <Line label="Valeur du stock (au coût)" value={money(d.stock.value)} strong />
                <Line label="Produits suivis" value={num(d.stock.products)} />
                <Line label="Ruptures" value={num(d.stock.outOfStock)} />
                <Line label="Sous le seuil" value={num(d.stock.lowStock)} />
                {d.openGaps ? <Line label="Écarts à régulariser" value={num(d.openGaps)} /> : null}
              </div>
            </Section>
            <Section title="À renouveler" action={<Link to="/espace/produits?faible=1" style={{ fontSize: 13, fontWeight: 700 }}>Tout voir →</Link>}>
              {d.stock.toRestock.length ? (
                <table className="table">
                  <thead>
                    <tr><th>Produit</th><th className="r">Reste</th><th className="r">Seuil</th></tr>
                  </thead>
                  <tbody>
                    {d.stock.toRestock.slice(0, 8).map((p) => (
                      <tr key={p.productId}>
                        <td>{p.name}</td>
                        <td className="r num" style={{ color: p.qtyBase ? undefined : "var(--danger-ink)", fontWeight: 800 }}>{`${num(p.qtyBase)} ${p.baseUnit}`}</td>
                        <td className="r num">{num(p.threshold)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p style={{ margin: 0, color: "var(--muted-2)" }}>Aucun produit sous le seuil.</p>
              )}
            </Section>
          </div>
        </>
      )}
    </>
  );
}
