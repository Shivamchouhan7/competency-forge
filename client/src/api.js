import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000/api' : '');

if (!baseURL) {
  throw new Error('VITE_API_URL must be configured for production deployments.');
}

const api = axios.create({
  baseURL
});

const TOKEN_KEY = 'competencyforge-token';
const USER_KEY = 'competencyforge-user';

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const incorrectCurrentPassword =
      error.config?.url?.endsWith('/auth/change-password') &&
      error.response?.data?.error === 'Current password is incorrect';
    if (error.response?.status === 401 && !incorrectCurrentPassword) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      if (!error.config?.url?.endsWith('/auth/login') && window.location.pathname !== '/login') {
        window.location.assign('/login');
      }
    }
    return Promise.reject(error);
  }
);

export function getErrorMessage(error) {
  return error.response?.data?.error || error.message || 'Something went wrong.';
}

export default api;
