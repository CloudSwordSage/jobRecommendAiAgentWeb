import axios from 'axios';
import { useAuthStore } from '../stores/auth';
import router from '../router';

const service = axios.create({
  baseURL: 'http://127.0.0.1:8000', // As requested
  timeout: 10000,
});

// Request Interceptor
service.interceptors.request.use(
  (config) => {
    const authStore = useAuthStore();

    // Ensure session ID is present
    if (authStore.sessionId) {
      config.headers['x_session_id'] = authStore.sessionId;
      // Also set hyphenated version as fallback for frameworks that normalize headers
      config.headers['x-session-id'] = authStore.sessionId;
    }

    // Add Authorization header if token exists
    if (authStore.accessToken) {
      config.headers['Authorization'] = `Bearer ${authStore.accessToken}`;
    }

    console.log(`[Request] ${config.method?.toUpperCase()} ${config.url}`, config.headers);

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response Interceptor
service.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    const authStore = useAuthStore();

    if (error.response) {
      const status = error.response.status;
      const data = error.response.data;
      const message = data?.detail || data?.message || 'Unknown Error';

      switch (status) {
        case 400:
          console.error(`[400] Bad Request: ${message}`);
          // Don't alert if it's a specific handled case, but generally good to alert
          if (!originalRequest._skipErrorHandler) {
             alert(`Error: ${message}`);
          }
          break;

        case 401:
          // Handle 401 Unauthorized - Refresh Token
          if (!originalRequest._retry && authStore.refreshToken) {
            originalRequest._retry = true;

            try {
              const { data: refreshData } = await axios.post('http://127.0.0.1:8000/api/auth/refresh', {
                refresh_token: authStore.refreshToken
              }, {
                  headers: {
                      'x_session_id': authStore.sessionId
                  }
              });

              if (refreshData.access_token) {
                authStore.setTokens(refreshData.access_token, authStore.refreshToken);
                service.defaults.headers.common['Authorization'] = `Bearer ${refreshData.access_token}`;
                originalRequest.headers['Authorization'] = `Bearer ${refreshData.access_token}`;
                return service(originalRequest);
              }
            } catch (refreshError) {
              // Refresh failed, logout
              authStore.logout();
              router.push('/login');
              return Promise.reject(refreshError);
            }
          } else {
             // No refresh token or already retried
             authStore.logout();
             router.push('/login');
          }
          break;

        case 402:
          alert(`Payment Required: ${message}`);
          break;

        case 403:
          alert(`Access Denied: ${message}`);
          break;

        case 404:
          console.error(`[404] Resource Not Found: ${originalRequest.url}`);
          break;

        case 500:
          alert('Server Error (500). Please try again later.');
          break;

        default:
          console.error(`[${status}] Error:`, data);
      }
    } else {
      console.error('Network Error:', error);
      alert('Network Error: Please check your connection.');
    }

    return Promise.reject(error);
  }
);

export default service;
