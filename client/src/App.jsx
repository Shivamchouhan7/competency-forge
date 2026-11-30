import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './AuthContext';
import AppShell from './components/AppShell';
import ProtectedRoute from './components/ProtectedRoute';
import AdminDashboard from './pages/AdminDashboard';
import AdminLearners from './pages/AdminLearners';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import NotFound from './pages/NotFound';
import Profile from './pages/Profile';
import Progress from './pages/Progress';
import Recommendations from './pages/Recommendations';
import Results from './pages/Results';
import ReviewQueue from './pages/ReviewQueue';
import TestPage from './pages/TestPage';
import Upload from './pages/Upload';

function HomePage() {
  const { user } = useAuth();
  return <Navigate to={user?.role === 'admin' ? '/admin/upload' : '/dashboard'} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="dashboard" element={<ProtectedRoute role="learner"><Dashboard /></ProtectedRoute>} />
          <Route path="test" element={<ProtectedRoute role="learner"><TestPage /></ProtectedRoute>} />
          <Route path="results" element={<ProtectedRoute role="learner"><Results /></ProtectedRoute>} />
          <Route path="recommendations" element={<ProtectedRoute role="learner"><Recommendations /></ProtectedRoute>} />
          <Route path="progress" element={<ProtectedRoute role="learner"><Progress /></ProtectedRoute>} />
          <Route path="admin/upload" element={<ProtectedRoute role="admin"><Upload /></ProtectedRoute>} />
          <Route path="admin/review" element={<ProtectedRoute role="admin"><ReviewQueue /></ProtectedRoute>} />
          <Route path="admin/dashboard" element={<ProtectedRoute role="admin"><AdminDashboard /></ProtectedRoute>} />
          <Route path="admin/learners" element={<ProtectedRoute role="admin"><AdminLearners /></ProtectedRoute>} />
          <Route path="profile" element={<Profile />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
