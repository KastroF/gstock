import { Navigate, Route, Routes } from "react-router-dom";
import { session } from "./api";
import Login from "./admin/Login";
import Layout from "./admin/Layout";
import Requests from "./admin/Requests";

function Protected({ children }: { children: JSX.Element }) {
  return session.get() ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/admin"
        element={
          <Protected>
            <Layout />
          </Protected>
        }
      >
        <Route index element={<Navigate to="demandes" replace />} />
        <Route path="demandes" element={<Requests />} />
      </Route>
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
