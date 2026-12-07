import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { session } from "../api";
import Logo from "./Logo";

export default function Layout() {
  const navigate = useNavigate();
  const user = session.get()?.user;
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexWrap: "wrap" }}>
      <a href="#contenu" className="skip-link">Aller au contenu</a>
      <aside style={{ flex: "1 1 232px", maxWidth: "100%", background: "var(--ink)", color: "#fff", padding: "28px 18px", display: "flex", flexDirection: "column", gap: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 8px" }}>
          <Logo />
          <span style={{ fontWeight: 800, fontSize: 18 }}>
            G-STOCK <span style={{ fontWeight: 600, color: "#bdb3e0", fontSize: 13 }}>admin</span>
          </span>
        </div>
        <nav aria-label="Navigation principale" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <NavLink to="/admin/statistiques" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            Statistiques
          </NavLink>
          <NavLink to="/admin/demandes" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            Commerces
          </NavLink>
        </nav>
        <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 8, padding: "0 8px" }}>
          <span style={{ fontSize: 13, color: "#bdb3e0" }}>{user?.fullName}</span>
          <button
            className="btn btn-sm"
            style={{ background: "transparent", color: "#e4def7", border: "1px solid #3a2e66" }}
            onClick={() => {
              session.clear();
              navigate("/login", { replace: true });
            }}
          >
            Se déconnecter
          </button>
        </div>
      </aside>
      <main id="contenu" tabIndex={-1} style={{ flex: "999 1 560px", minWidth: 0, padding: "32px clamp(16px, 3vw, 40px)" }}>
        <Outlet />
      </main>
    </div>
  );
}
