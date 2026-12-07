import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, errorMessage } from "../api";
import { Grid, Kpi, Loading, PageHead, Section, money, num } from "../ui";

type Pack = { _id: string; label: string; qtyInBase: number; isBase?: boolean; active: boolean; salePrice?: number | null; costPrice?: number | null; priceToReview?: boolean; priceInfo?: { marginPct?: number } };
type Product = { _id: string; name: string; baseUnit: { label: string }; packagings: Pack[]; stock: { qtyBase: number; lowStock: boolean; lowStockThreshold: number; valueAtCost: number; initialized: boolean } };

/** Stock exprimé comme le commerçant le compte : « 2 cartons + 5 boîtes ». */
function inPacks(p: Product) {
  const packs = p.packagings.filter((x) => x.active).sort((a, b) => b.qtyInBase - a.qtyInBase);
  let rest = p.stock.qtyBase;
  const parts: string[] = [];
  for (const pk of packs) {
    const n = Math.floor(rest / pk.qtyInBase);
    if (n > 0) parts.push(`${num(n)} ${pk.isBase ? p.baseUnit.label : pk.label}`);
    rest -= n * pk.qtyInBase;
  }
  return parts.join(" + ") || `0 ${p.baseUnit.label}`;
}

export default function Products() {
  const [params, setParams] = useSearchParams();
  const lowOnly = params.get("faible") === "1";
  const [items, setItems] = useState<Product[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ items: Product[] }>("/products")
      .then((r) => setItems(r.items))
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const shown = useMemo(
    () => (items || []).filter((p) => (!lowOnly || p.stock.lowStock) && p.name.toLowerCase().includes(q.trim().toLowerCase())),
    [items, q, lowOnly]
  );
  const value = (items || []).reduce((a, p) => a + p.stock.valueAtCost, 0);
  const low = (items || []).filter((p) => p.stock.lowStock).length;

  return (
    <>
      <PageHead title="Produits et stock" sub="La création et les achats se font dans l'application mobile." />
      {error && <div className="error" role="alert">{error}</div>}
      {!items && !error && <Loading />}
      {items && (
        <>
          <Grid>
            <Kpi label="Produits" value={num(items.length)} />
            <Kpi label="Valeur du stock (au coût)" value={money(value)} />
            <Kpi label="Stock faible" value={num(low)} tone={low ? "warn" : undefined} />
          </Grid>
          <Section
            title={lowOnly ? "Produits sous le seuil" : "Tous les produits"}
            action={
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <label className="sr-only" htmlFor="q">Rechercher un produit</label>
                <input id="q" className="input" style={{ height: 40 }} placeholder="Rechercher un produit" value={q} onChange={(e) => setQ(e.target.value)} />
                <button className={`tab${lowOnly ? " active" : ""}`} aria-pressed={lowOnly} onClick={() => setParams(lowOnly ? {} : { faible: "1" })}>
                  Stock faible · {num(low)}
                </button>
              </div>
            }
          >
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Produit</th>
                    <th>En stock</th>
                    <th>Prix de vente</th>
                    <th className="r">Coût de revient</th>
                    <th className="r">Valeur (au coût)</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((p) => {
                    const sold = p.packagings.filter((x) => x.active && x.salePrice != null);
                    const base = p.packagings.find((x) => x.isBase);
                    return (
                      <tr key={p._id}>
                        <td style={{ fontWeight: 800 }}>{p.name}</td>
                        <td>
                          <span className="num" style={{ fontWeight: 700 }}>{inPacks(p)}</span>{" "}
                          {!p.stock.initialized ? <span className="badge badge-neutral">Stock non saisi</span> : p.stock.qtyBase === 0 ? <span className="badge badge-bad">Rupture</span> : p.stock.lowStock ? <span className="badge badge-warn">Faible</span> : null}
                        </td>
                        <td>
                          {sold.length
                            ? sold.map((x) => (
                                <div key={x._id} style={{ fontSize: 13 }}>
                                  <span className="num" style={{ fontWeight: 700 }}>{money(x.salePrice)}</span> / {x.isBase ? p.baseUnit.label : x.label}{" "}
                                  {x.priceToReview && <span className="badge badge-warn">Prix à revoir</span>}
                                </div>
                              ))
                            : "—"}
                        </td>
                        <td className="r num">{base?.costPrice != null ? `${money(base.costPrice)} / ${p.baseUnit.label}` : "—"}</td>
                        <td className="r num" style={{ fontWeight: 700 }}>{money(p.stock.valueAtCost)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!shown.length && <p style={{ color: "var(--muted-2)" }}>Aucun produit.</p>}
            </div>
          </Section>
        </>
      )}
    </>
  );
}
