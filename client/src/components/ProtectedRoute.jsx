import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { LoadingState } from './PageState';

export default function ProtectedRoute({ role, children }) {
  const { user, loading } = useAuth();

  if (loading) return <LoadingState label="Restoring your session…" />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/login" replace />;
  if (role && user.role !== role) {
    return <Navigate to={user.role === 'admin' ? '/admin/upload' : '/dashboard'} replace />;
  }

  return children || <Outlet />;
}
