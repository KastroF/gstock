import { Component, type ReactNode } from "react";
import { session } from "./api";

/** Dernier filet : une erreur d'affichage montre un message et une sortie, jamais une page blanche. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "var(--ink)" }}>
        <div role="alert" style={{ background: "#fff", borderRadius: 20, padding: 28, maxWidth: 460, display: "flex", flexDirection: "column", gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 22 }}>Un problème d'affichage est survenu</h1>
          <p style={{ margin: 0, color: "var(--muted-2)" }}>Rechargez la page. Si le problème revient, reconnectez-vous.</p>
          <code style={{ fontSize: 12, color: "var(--muted-2)", wordBreak: "break-word" }}>{error.message}</code>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>Recharger</button>
            <button
              className="btn btn-secondary"
              onClick={() => {
                session.clear();
                window.location.assign("/login");
              }}
            >
              Se reconnecter
            </button>
          </div>
        </div>
      </div>
    );
  }
}
