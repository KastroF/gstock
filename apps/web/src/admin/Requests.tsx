import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import shared from "@gstock/shared";
import { api, errorMessage } from "../api";

type Status = "PENDING" | "INFO_REQUESTED" | "APPROVED" | "REJECTED" | "SUSPENDED";

type Structure = {
  _id: string;
  name: string;
  businessType: string;
  businessTypeOther?: string;
  description: string;
  district: string;
  city: string;
  status: Status;
  createdAt: string;
  rejectionReason?: string;
  suspensionReason?: string;
  infoRequest?: { message?: string; requestedAt?: string; answer?: string; answeredAt?: string };
  statusHistory: { from?: string; to: string; reason?: string; at: string }[];
  ownerId: { fullName: string; phone: string; status: string; language: string };
};

const TABS: { status: Status; label: string }[] = [
  { status: "PENDING", label: "En attente" },
  { status: "INFO_REQUESTED", label: "Infos demandées" },
  { status: "APPROVED", label: "Validés" },
  { status: "SUSPENDED", label: "Suspendus" },
  { status: "REJECTED", label: "Rejetés" },
];

const STATUS_LABEL: Record<Status, string> = {
  PENDING: "En attente",
  INFO_REQUESTED: "Infos demandées",
  APPROVED: "Validé",
  REJECTED: "Rejeté",
  SUSPENDED: "Suspendu",
};

const businessType = (s: Structure) =>
  s.businessType === "AUTRE" && s.businessTypeOther
    ? s.businessTypeOther
    : (shared.i18n.fr.businessTypes as Record<string, string>)[s.businessType];

const fmtDate = (d?: string) =>
  d ? new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

/** Action qui demande un texte (motif ou message) avant d'être envoyée. */
type Prompted = { action: "reject" | "request-info" | "suspend"; title: string; field: "reason" | "message"; label: string; confirm: string };

const PROMPTS: Record<Prompted["action"], Prompted> = {
  reject: { action: "reject", title: "Rejeter la demande", field: "reason", label: "Motif (visible par le demandeur)", confirm: "Rejeter" },
  "request-info": { action: "request-info", title: "Demander des informations", field: "message", label: "Message au responsable", confirm: "Envoyer" },
  suspend: { action: "suspend", title: "Suspendre le commerce", field: "reason", label: "Motif de la suspension", confirm: "Suspendre" },
};

export default function Requests() {
  const [status, setStatus] = useState<Status>("PENDING");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Structure[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<Structure | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const params = new URLSearchParams({ status, limit: "50" });
      if (q.trim()) params.set("q", q.trim());
      const [list, overview] = await Promise.all([
        api<{ items: Structure[] }>(`/admin/structures?${params}`),
        api<{ structures: Record<string, number> }>("/admin/overview"),
      ]);
      setItems(list.items);
      setCounts(overview.structures);
      setSelected((cur) => list.items.find((s) => s._id === cur?._id) || list.items[0] || null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [status, q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  async function run(action: string, body: object = {}) {
    if (!selected) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action === "reset-owner-password") {
        const r = await api<{ temporaryPassword: string }>(`/admin/structures/${selected._id}/reset-owner-password`, { method: "POST" });
        setNotice(`Mot de passe temporaire : ${r.temporaryPassword} — communiquez-le au responsable.`);
      } else {
        await api(`/admin/structures/${selected._id}/${action}`, { method: "POST", body: JSON.stringify(body) });
      }
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 16 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <h1 style={{ margin: 0, fontSize: 30, fontWeight: 800, letterSpacing: "-0.02em" }}>Commerces</h1>
          <span style={{ fontSize: 14, color: "var(--muted)" }}>Demandes d'inscription, validations et suspensions.</span>
        </div>
        <div role="tablist" style={{ display: "flex", flexWrap: "wrap", gap: 4, padding: 4, borderRadius: 999, background: "#fff" }}>
          {TABS.map((t) => (
            <button key={t.status} role="tab" aria-selected={status === t.status} className={`tab${status === t.status ? " active" : ""}`} onClick={() => setStatus(t.status)}>
              {t.label} · <span className="num">{counts[t.status] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      <label style={{ position: "absolute", width: 1, height: 1, overflow: "hidden" }} htmlFor="search">
        Rechercher
      </label>
      <input id="search" className="input" placeholder="Rechercher un commerce, un responsable, un numéro, un quartier…" value={q} onChange={(e) => setQ(e.target.value)} />

      {error && <div className="error" role="alert">{error}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: 20, alignItems: "start" }}>
        <section className="card" style={{ padding: 8, display: "flex", flexDirection: "column" }}>
          {items.length === 0 && <p style={{ padding: 16, margin: 0, color: "var(--muted)" }}>Aucun commerce dans cette liste.</p>}
          {items.map((s) => (
            <button key={s._id} className={`row${selected?._id === s._id ? " active" : ""}`} onClick={() => { setSelected(s); setNotice(""); }}>
              <span className="avatar">{initials(s.name)}</span>
              <span style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
                <strong style={{ fontSize: 14 }}>{s.name}</strong>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>
                  {businessType(s)} · {s.district}, {s.city}
                </span>
              </span>
              <span className="num" style={{ fontSize: 12, color: "var(--muted-2)" }}>{new Date(s.createdAt).toLocaleDateString("fr-FR")}</span>
            </button>
          ))}
        </section>

        {selected && <Detail s={selected} busy={busy} notice={notice} run={run} />}
      </div>
    </div>
  );
}

function Detail({ s, busy, notice, run }: { s: Structure; busy: boolean; notice: string; run: (a: string, b?: object) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [prompt, setPrompt] = useState<Prompted | null>(null);
  const [text, setText] = useState("");
  const open = (p: Prompted) => {
    setPrompt(p);
    setText("");
    dialog.current?.showModal();
  };
  const reviewable = s.status === "PENDING" || s.status === "INFO_REQUESTED";
  const [activity, setActivity] = useState<{ products: number; sales30d: number; lastSaleAt: string | null } | null>(null);
  useEffect(() => {
    setActivity(null);
    if (reviewable) return;
    let live = true;
    api<{ activity: { products: number; sales30d: number; lastSaleAt: string | null } }>(`/admin/structures/${s._id}`)
      .then((r) => live && setActivity(r.activity))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [s._id, reviewable]);

  return (
    <section className="card" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>{s.name}</h2>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>Demande reçue le {fmtDate(s.createdAt)}</span>
        </div>
        <span className={`badge badge-${s.status}`}>{STATUS_LABEL[s.status]}</span>
      </div>

      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "14px 20px" }}>
        <Item label="Responsable" value={s.ownerId.fullName} />
        <Item label="Téléphone" value={<a className="num" href={`tel:${s.ownerId.phone}`}>{s.ownerId.phone}</a>} />
        <Item label="Type de commerce" value={businessType(s)} />
        <Item label="Quartier · ville" value={`${s.district} · ${s.city}`} />
        <Item label="Langue" value={s.ownerId.language === "ar" ? "Arabe" : "Français"} />
        <div style={{ gridColumn: "1 / -1" }}>
          <Item label="Description" value={s.description || "—"} />
        </div>
      </dl>

      {activity && (
        <div style={{ borderRadius: 18, background: "var(--lilac)", padding: 16, display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12 }} aria-label="Activité">
          <Item label="Produits" value={<span className="num">{activity.products}</span>} />
          <Item label="Ventes (30 jours)" value={<span className="num">{activity.sales30d}</span>} />
          <Item label="Dernière vente" value={activity.lastSaleAt ? fmtDate(activity.lastSaleAt) : "Aucune"} />
        </div>
      )}

      {s.infoRequest?.message && (
        <div style={{ borderRadius: 18, background: "var(--paper)", padding: 16, display: "flex", flexDirection: "column", gap: 6, fontSize: 14 }}>
          <strong>Informations demandées · {fmtDate(s.infoRequest.requestedAt)}</strong>
          <span>{s.infoRequest.message}</span>
          {s.infoRequest.answer ? (
            <span>
              <strong>Réponse :</strong> {s.infoRequest.answer}
            </span>
          ) : (
            <span style={{ color: "var(--muted)" }}>En attente de réponse.</span>
          )}
        </div>
      )}
      {s.rejectionReason && s.status === "REJECTED" && <div className="error">Motif du rejet : {s.rejectionReason}</div>}
      {s.suspensionReason && s.status === "SUSPENDED" && <div className="error">Motif de la suspension : {s.suspensionReason}</div>}
      {notice && <div style={{ background: "var(--success-bg)", color: "var(--success-ink)", borderRadius: 12, padding: "10px 14px", fontWeight: 700 }}>{notice}</div>}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {reviewable && (
          <>
            <button className="btn btn-primary" style={{ flex: "1 1 160px" }} disabled={busy} onClick={() => run("approve")}>Valider le commerce</button>
            <button className="btn btn-secondary" style={{ flex: "1 1 160px" }} disabled={busy} onClick={() => open(PROMPTS["request-info"])}>Demander des infos</button>
            <button className="btn btn-danger" disabled={busy} onClick={() => open(PROMPTS.reject)}>Rejeter</button>
          </>
        )}
        {s.status === "APPROVED" && <button className="btn btn-danger" disabled={busy} onClick={() => open(PROMPTS.suspend)}>Suspendre</button>}
        {s.status === "SUSPENDED" && <button className="btn btn-primary" disabled={busy} onClick={() => run("reactivate")}>Réactiver</button>}
        <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => run("reset-owner-password")}>Mot de passe temporaire</button>
      </div>
      {reviewable && <span style={{ fontSize: 12, color: "var(--muted)" }}>La validation active le compte déjà créé par le responsable et lui envoie une notification.</span>}

      <details>
        <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 700 }}>Historique</summary>
        <ol style={{ margin: "10px 0 0", paddingInlineStart: 18, display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          {s.statusHistory.map((h, i) => (
            <li key={i}>
              {fmtDate(h.at)} — {STATUS_LABEL[h.to as Status] || h.to}
              {h.reason ? ` · ${h.reason}` : ""}
            </li>
          ))}
        </ol>
      </details>

      <dialog ref={dialog} onClose={() => setPrompt(null)}>
        {prompt && (
          <form
            method="dialog"
            style={{ display: "flex", flexDirection: "column", gap: 16 }}
            onSubmit={() => run(prompt.action, { [prompt.field]: text })}
          >
            <h3 style={{ margin: 0, fontSize: 20 }}>{prompt.title}</h3>
            <div className="field">
              <label htmlFor="prompt-text">{prompt.label}</label>
              <textarea id="prompt-text" className="input" value={text} onChange={(e) => setText(e.target.value)} minLength={3} required autoFocus />
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => dialog.current?.close()}>Annuler</button>
              <button className={`btn btn-sm ${prompt.action === "request-info" ? "btn-primary" : "btn-danger"}`}>{prompt.confirm}</button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}

function Item({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt style={{ fontSize: 12, fontWeight: 700, color: "var(--muted-2)" }}>{label}</dt>
      <dd style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 700, lineHeight: 1.5 }}>{value}</dd>
    </div>
  );
}
