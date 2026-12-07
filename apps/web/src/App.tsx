import { Navigate, Route, Routes } from "react-router-dom";
import { homeOf, isAdmin, session } from "./api";
import Login from "./admin/Login";
import Layout from "./admin/Layout";
import Requests from "./admin/Requests";
import AdminStats from "./admin/Stats";
import MerchantLayout from "./merchant/Layout";
import Dashboard from "./merchant/Dashboard";
import Products from "./merchant/Products";
import Sales from "./merchant/Sales";
import Expenses from "./merchant/Expenses";
import Customers from "./merchant/Customers";
import Landing from "./site/Landing";

/** Protège un espace : sans session → connexion ; mauvais rôle → son propre espace. */
function Protected({ admin, children }: { admin: boolean; children: JSX.Element }) {
  const s = session.get();
  if (!s) return <Navigate to="/login" replace />;
  if (isAdmin(s) !== admin) return <Navigate to={homeOf(s)} replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/admin"
        element={
          <Protected admin>
            <Layout />
          </Protected>
        }
      >
        <Route index element={<Navigate to="statistiques" replace />} />
        <Route path="statistiques" element={<AdminStats />} />
        <Route path="demandes" element={<Requests />} />
      </Route>
      <Route
        path="/espace"
        element={
          <Protected admin={false}>
            <MerchantLayout />
          </Protected>
        }
      >
        <Route index element={<Navigate to="tableau-de-bord" replace />} />
        <Route path="tableau-de-bord" element={<Dashboard />} />
        <Route path="produits" element={<Products />} />
        <Route path="ventes" element={<Sales />} />
        <Route path="depenses" element={<Expenses />} />
        <Route path="clients" element={<Customers />} />
      </Route>
      <Route path="/" element={<Landing />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
