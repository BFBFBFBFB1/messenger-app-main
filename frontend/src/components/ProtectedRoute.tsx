import { Navigate, Outlet } from "react-router-dom";
import { AppLoader } from "./ui/AppLoader";
import { useAuthStore } from "../stores/authStore";

export function ProtectedRoute() {
  const { user, initialized } = useAuthStore();

  if (!initialized) {
    return <AppLoader />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
