import axios from 'axios';

const getBaseURL = () => {
    // Em ambiente local (npm run dev), aponta sempre para o backend local (:4000)
    if (import.meta.env.DEV) {
        return import.meta.env.VITE_LOCAL_API_URL || `${window.location.protocol}//${window.location.hostname}:4000/api`;
    }
    // Em produção (npm run build), usa VITE_API_URL (.env.production)
    if (import.meta.env.VITE_API_URL) {
        return import.meta.env.VITE_API_URL;
    }
    return `${window.location.protocol}//${window.location.hostname}:4000/api`;
};

const api = axios.create({
    baseURL: getBaseURL(),
    timeout: 30000,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Interceptor para adicionar token
api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    if (typeof FormData !== 'undefined' && config.data instanceof FormData && config.headers) {
        if (typeof config.headers.delete === 'function') {
            config.headers.delete('Content-Type');
            config.headers.delete('content-type');
        } else {
            delete config.headers['Content-Type'];
            delete config.headers['content-type'];
        }
    }
    return config;
}, (error) => {
    return Promise.reject(error);
});

// Interceptor para renovação de token
let refreshPromise = null;

api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        const reqUrl = originalRequest?.url || '';
        const isAuthEndpoint = reqUrl.includes('/auth/login') || reqUrl.includes('/auth/refresh');

        if (error.response?.status === 401 && !originalRequest?._retry && !isAuthEndpoint) {
            originalRequest._retry = true;

            try {
                const refreshToken = localStorage.getItem('refreshToken');
                if (!refreshToken) throw new Error('No refresh token');

                if (!refreshPromise) {
                    refreshPromise = axios
                        .post(`${getBaseURL()}/auth/refresh`, { refreshToken }, { timeout: 15000 })
                        .then((response) => {
                            const { token } = response.data.data;
                            localStorage.setItem('token', token);
                            return token;
                        })
                        .finally(() => {
                            refreshPromise = null;
                        });
                }

                const token = await refreshPromise;
                originalRequest.headers.Authorization = `Bearer ${token}`;
                return api(originalRequest);
            } catch (err) {
                // Se falhar o refresh, limpa tudo e manda pro login
                localStorage.removeItem('token');
                localStorage.removeItem('refreshToken');
                localStorage.removeItem('user');
                window.location.href = '/login';
                return Promise.reject(err);
            }
        }
        return Promise.reject(error);
    }
);

export default api;
