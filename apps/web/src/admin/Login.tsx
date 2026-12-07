import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { errorMessage, homeOf, login } from "../api";
import Logo from "./Logo";

export default function Login() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const s = await login(phone, password);
      navigate(homeOf(s), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "var(--ink)" }}>
      <form onSubmit={submit} className="card" style={{ width: "min(420px, 100%)", padding: 32, display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Logo />
          <strong style={{ fontSize: 20 }}>G-STOCK</strong>
          <span style={{ color: "var(--muted-2)", fontWeight: 600, fontSize: 13 }}>espace web</span>
        </div>
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800 }}>Connexion</h1>
        <p style={{ margin: 0, color: "var(--muted-2)", fontSize: 14 }}>Commerçants : mêmes numéro et mot de passe que dans l'application.</p>
        <div className="field">
          <label htmlFor="phone">Numéro de téléphone</label>
          <input id="phone" className="input num" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="username" inputMode="tel" required />
        </div>
        <div className="field">
          <label htmlFor="password">Mot de passe</label>
          <input id="password" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn btn-primary" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
      </form>
    </main>
  );
}
