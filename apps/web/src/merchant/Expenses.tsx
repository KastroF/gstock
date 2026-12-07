import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage, newKey, post } from "../api";
import { Bars, Grid, Kpi, Loading, PageHead, PeriodTabs, Section, fmtDate, label, money, num, rangeOf, type Period } from "../ui";

type Expense = { _id: string; date: string; categoryCode: string; label?: string; amount: number; paymentMethod: string; status: "ACTIVE" | "CANCELLED"; cancelReason?: string };
type Option = { code: string; label: string | null };
const METHODS = ["CASH", "MOBILE_MONEY", "CARD"];

export default function Expenses() {
  const [period, setPeriod] = useState<Period>("month");
  const [items, setItems] = useState<Expense[] | null>(null);
  const [cats, setCats] = useState<Option[]>([]);
  const [form, setForm] = useState({ categoryCode: "", amount: "", label: "", paymentMethod: "CASH", date: new Date().toISOString().slice(0, 10) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const key = useRef(newKey());

  const catLabel = (code: string) => cats.find((c) => c.code === code)?.label || label("catalog.EXPENSE_CATEGORY", code);

  const load = useCallback(async () => {
    const [from, to] = rangeOf(period);
    try {
      const [list, opts] = await Promise.all([
        api<{ items: Expense[] }>(`/expenses?from=${from.toISOString()}&to=${to.toISOString()}`),
        api<Record<string, Option[]>>("/catalog-options"),
      ]);
      setItems(list.items);
      setCats(opts.EXPENSE_CATEGORY || []);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [period]);
  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const d = new Date(`${form.date}T12:00:00`);
      await post("/expenses", {
        idempotencyKey: key.current,
        categoryCode: form.categoryCode,
        amount: parseInt(form.amount.replace(/\D/g, ""), 10),
        paymentMethod: form.paymentMethod,
        ...(form.label.trim() ? { label: form.label.trim() } : {}),
        date: (d > new Date() ? new Date() : d).toISOString(),
      });
      key.current = newKey();
      setForm((f) => ({ ...f, amount: "", label: "" }));
      setNotice("Dépense enregistrée.");
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (x: Expense) => {
    const reason = window.prompt(`Annuler « ${x.label || catLabel(x.categoryCode)} » (${money(x.amount)}) ?\nMotif :`);
    if (!reason || reason.trim().length < 3) return;
    try {
      await post(`/expenses/${x._id}/cancel`, { reason: reason.trim() });
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const active = (items || []).filter((x) => x.status === "ACTIVE");
  const total = active.reduce((a, x) => a + x.amount, 0);
  const byCat = Object.entries(active.reduce<Record<string, number>>((m, x) => ((m[x.categoryCode] = (m[x.categoryCode] || 0) + x.amount), m), {})).sort((a, b) => b[1] - a[1]);
  const amountOk = parseInt(form.amount.replace(/\D/g, "") || "0", 10) > 0;

  return (
    <>
      <PageHead title="Dépenses" sub="Loyer, électricité, salaires… Le transport d'une marchandise se saisit dans l'achat, pas ici : il est déjà dans le coût de revient.">
        <PeriodTabs value={period} onChange={setPeriod} />
      </PageHead>
      {error && <div className="error" role="alert">{error}</div>}
      {notice && <div className="notice" role="status">{notice}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))", gap: 16 }}>
        <Section title="Nouvelle dépense">
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="field">
              <label htmlFor="cat">Catégorie</label>
              <select id="cat" className="input" required value={form.categoryCode} onChange={(e) => setForm({ ...form, categoryCode: e.target.value })}>
                <option value="">Choisir…</option>
                {cats.map((c) => (
                  <option key={c.code} value={c.code}>{c.label || label("catalog.EXPENSE_CATEGORY", c.code)}</option>
                ))}
              </select>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div className="field">
                <label htmlFor="amount">Montant (F)</label>
                <input id="amount" className="input num" inputMode="numeric" required placeholder="50 000" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^\d ]/g, "") })} />
              </div>
              <div className="field">
                <label htmlFor="date">Date</label>
                <input id="date" type="date" className="input" required max={new Date().toISOString().slice(0, 10)} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="label">Libellé (facultatif)</label>
              <input id="label" className="input" maxLength={120} placeholder="Ex. : Loyer de décembre" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
            </div>
            <fieldset style={{ border: "none", padding: 0, margin: 0, display: "flex", gap: 6, flexWrap: "wrap" }}>
              <legend style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Payé en</legend>
              {METHODS.map((m) => (
                <button type="button" key={m} className={`tab${form.paymentMethod === m ? " active" : ""}`} aria-pressed={form.paymentMethod === m} onClick={() => setForm({ ...form, paymentMethod: m })}>
                  {label("sale", m)}
                </button>
              ))}
            </fieldset>
            <button className="btn btn-primary" disabled={busy || !form.categoryCode || !amountOk}>{busy ? "Enregistrement…" : "Enregistrer la dépense"}</button>
          </form>
        </Section>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Grid>
            <Kpi tone="dark" label="Total de la période" value={money(total)} hint={`${num(active.length)} dépense(s)`} />
          </Grid>
          <Section title="Par catégorie">
            <Bars color="var(--warn-ink)" items={byCat.map(([c, v]) => ({ key: c, label: catLabel(c), value: v, display: money(v) }))} empty="Aucune dépense sur la période." />
          </Section>
        </div>
      </div>
      <Section title="Liste">
        {!items ? (
          <Loading />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Date</th><th>Catégorie</th><th>Libellé</th><th>Payé en</th><th className="r">Montant</th><th><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {items.map((x) => (
                  <tr key={x._id} style={{ opacity: x.status === "CANCELLED" ? 0.55 : 1 }}>
                    <td className="num">{fmtDate(x.date)}</td>
                    <td>{catLabel(x.categoryCode)}</td>
                    <td>{x.label || "—"}{x.status === "CANCELLED" && <span className="badge badge-bad" style={{ marginInlineStart: 8 }} title={x.cancelReason}>Annulée</span>}</td>
                    <td>{label("sale", x.paymentMethod)}</td>
                    <td className="r num" style={{ fontWeight: 800, textDecoration: x.status === "CANCELLED" ? "line-through" : undefined }}>{money(x.amount)}</td>
                    <td className="r">{x.status === "ACTIVE" && <button className="btn btn-sm btn-secondary" onClick={() => cancel(x)}>Annuler</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!items.length && <p style={{ color: "var(--muted-2)" }}>Aucune dépense sur la période.</p>}
          </div>
        )}
      </Section>
    </>
  );
}
