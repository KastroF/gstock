import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage, newKey, post } from "../api";
import { Grid, Kpi, Loading, PageHead, Section, fmtDate, label, money, num } from "../ui";

type Customer = { _id: string; name: string; phone?: string; balance: number; lastActivityAt?: string };
type Entry = { _id: string; type: "CREDIT_SALE" | "PAYMENT" | "SALE_CANCEL"; amount: number; balanceAfter: number; method?: string; saleNumber?: string; at: string };
const TYPE = { CREDIT_SALE: "Achat à crédit", PAYMENT: "Remboursement", SALE_CANCEL: "Vente annulée" };

export default function Customers() {
  const [items, setItems] = useState<Customer[] | null>(null);
  const [recv, setRecv] = useState({ total: 0, debtors: 0 });
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<{ customer: Customer; entries: Entry[] } | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("CASH");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const key = useRef(newKey());

  const load = useCallback(async () => {
    try {
      const r = await api<{ items: Customer[]; receivables: { total: number; debtors: number } }>("/customers");
      setItems([...r.items].sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name)));
      setRecv(r.receivables);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const open = async (id: string) => {
    setNotice("");
    setAmount("");
    try {
      setSel(await api(`/customers/${id}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const pay = async (e: FormEvent) => {
    e.preventDefault();
    if (!sel) return;
    setBusy(true);
    setError("");
    try {
      await post(`/customers/${sel.customer._id}/payments`, { amount: parseInt(amount.replace(/\D/g, ""), 10), method, idempotencyKey: key.current });
      key.current = newKey();
      setAmount("");
      setNotice("Remboursement enregistré.");
      await Promise.all([open(sel.customer._id), load()]);
      setNotice("Remboursement enregistré.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const shown = (items || []).filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));
  const amt = parseInt(amount.replace(/\D/g, "") || "0", 10);

  return (
    <>
      <PageHead title="Clients et dettes" sub="Les ventes à crédit se font à la caisse de l'application ; les remboursements se notent ici ou sur le téléphone." />
      {error && <div className="error" role="alert">{error}</div>}
      <Grid>
        <Kpi tone="dark" label="À recevoir" value={money(recv.total)} hint={`${num(recv.debtors)} client(s) doivent de l'argent`} />
        <Kpi label="Clients" value={num(items?.length || 0)} />
      </Grid>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: 16, alignItems: "start" }}>
        <Section
          title="Clients"
          action={
            <>
              <label className="sr-only" htmlFor="cq">Rechercher un client</label>
              <input id="cq" className="input" style={{ height: 40 }} placeholder="Rechercher" value={q} onChange={(e) => setQ(e.target.value)} />
            </>
          }
        >
          {!items ? (
            <Loading />
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {shown.map((c) => (
                <button key={c._id} className={`row${sel?.customer._id === c._id ? " active" : ""}`} onClick={() => open(c._id)} aria-current={sel?.customer._id === c._id}>
                  <span className="avatar" aria-hidden>{c.name.slice(0, 1).toUpperCase()}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <strong style={{ display: "block" }}>{c.name}</strong>
                    <span style={{ fontSize: 12, color: "var(--muted-2)" }}>{c.phone || "—"}</span>
                  </span>
                  <span className="num" style={{ fontWeight: 800, color: c.balance > 0 ? "var(--danger-ink)" : "var(--muted-2)" }}>{c.balance > 0 ? money(c.balance) : "À jour"}</span>
                </button>
              ))}
              {!shown.length && <p style={{ color: "var(--muted-2)" }}>Aucun client.</p>}
            </div>
          )}
        </Section>
        {sel ? (
          <Section title={sel.customer.name} action={<span className={`badge ${sel.customer.balance > 0 ? "badge-bad" : "badge-ok"}`}>{sel.customer.balance > 0 ? "Doit" : "À jour"}</span>}>
            <div>
              <div style={{ fontSize: 13, color: "var(--muted-2)", fontWeight: 600 }}>Solde dû</div>
              <div className="num" style={{ fontSize: 32, fontWeight: 800, color: sel.customer.balance > 0 ? "var(--danger-ink)" : "var(--ink)" }}>{money(sel.customer.balance)}</div>
              {sel.customer.phone && <div style={{ color: "var(--muted-2)" }}>{sel.customer.phone}</div>}
            </div>
            {notice && <div className="notice" role="status">{notice}</div>}
            {sel.customer.balance > 0 && (
              <form onSubmit={pay} style={{ display: "flex", flexDirection: "column", gap: 12, background: "var(--paper)", borderRadius: 16, padding: 16 }}>
                <div className="field">
                  <label htmlFor="pay">Montant reçu (F)</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input id="pay" className="input num" style={{ flex: 1 }} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d ]/g, ""))} />
                    <button type="button" className="btn btn-sm btn-secondary" style={{ height: 48 }} onClick={() => setAmount(String(sel.customer.balance))}>Tout</button>
                  </div>
                  {amt > sel.customer.balance && <span className="error">Le montant dépasse la dette ({money(sel.customer.balance)}).</span>}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} role="group" aria-label="Moyen de paiement">
                  {["CASH", "MOBILE_MONEY", "CARD"].map((m) => (
                    <button type="button" key={m} className={`tab${method === m ? " active" : ""}`} aria-pressed={method === m} onClick={() => setMethod(m)}>{label("sale", m)}</button>
                  ))}
                </div>
                <button className="btn btn-primary" disabled={busy || !amt || amt > sel.customer.balance}>{busy ? "Enregistrement…" : "Enregistrer le remboursement"}</button>
              </form>
            )}
            <h3 style={{ margin: 0, fontSize: 14 }}>Historique</h3>
            <table className="table">
              <thead><tr><th>Date</th><th>Opération</th><th className="r">Montant</th><th className="r">Solde</th></tr></thead>
              <tbody>
                {sel.entries.map((e) => (
                  <tr key={e._id}>
                    <td className="num">{fmtDate(e.at, true)}</td>
                    <td>{[TYPE[e.type], e.saleNumber, e.method ? label("sale", e.method) : null].filter(Boolean).join(" · ")}</td>
                    <td className="r num" style={{ fontWeight: 800, color: e.amount > 0 ? "var(--danger-ink)" : "var(--success-ink)" }}>{`${e.amount > 0 ? "+" : "−"}${money(Math.abs(e.amount))}`}</td>
                    <td className="r num">{money(e.balanceAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        ) : (
          <Section title="Fiche client"><p style={{ margin: 0, color: "var(--muted-2)" }}>Choisissez un client pour voir son historique et noter un remboursement.</p></Section>
        )}
      </div>
    </>
  );
}
