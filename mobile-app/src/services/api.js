import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

const DEFAULT_PROD_API_URL = 'https://microcreditapi.gestaomodernaonline.com/api';

export function resolveApiUrl({
    envUrl = process.env.EXPO_PUBLIC_API_URL,
    hostUri = Constants.expoConfig?.hostUri,
    platformOs = Platform.OS,
    isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production',
} = {}) {
    if (envUrl && String(envUrl).trim()) {
        return String(envUrl).trim().replace(/\/+$/, '');
    }
    if (!isDev) {
        return DEFAULT_PROD_API_URL;
    }
    if (hostUri) {
        return `http://${String(hostUri).split(':')[0]}:4000/api`;
    }
    if (platformOs === 'android') {
        return 'http://10.200.220.176:4000/api';
    }
    return 'http://46.62.246.24:4000/api';
}

export const API_URL = resolveApiUrl();

let onAuthExpired = null;
export const setOnAuthExpired = (callback) => {
    onAuthExpired = typeof callback === 'function' ? callback : null;
};

// Create axios instance
const api = axios.create({
    baseURL: API_URL,
    timeout: 30000,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Request interceptor to add token
api.interceptors.request.use(
    async (config) => {
        const token = await AsyncStorage.getItem('token');
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        if (Platform.OS === 'web' && typeof FormData !== 'undefined' && config.data instanceof FormData && config.headers) {
            if (typeof config.headers.delete === 'function') {
                config.headers.delete('Content-Type');
                config.headers.delete('content-type');
            } else {
                delete config.headers['Content-Type'];
                delete config.headers['content-type'];
            }
        }
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

let refreshPromise = null;

// Response interceptor to handle token refresh
api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        const reqUrl = originalRequest?.url || '';
        const isAuthEndpoint = reqUrl.includes('/auth/login') || reqUrl.includes('/auth/refresh');

        // If token expired, try to refresh
        if (
            error.response?.status === 401 &&
            originalRequest &&
            !originalRequest._retry &&
            !isAuthEndpoint
        ) {
            originalRequest._retry = true;

            try {
                const refreshToken = await AsyncStorage.getItem('refreshToken');
                if (!refreshToken) {
                    throw new Error('No refresh token available');
                }

                if (!refreshPromise) {
                    refreshPromise = axios
                        .post(`${API_URL}/auth/refresh`, { refreshToken }, { timeout: 15000 })
                        .then(async (response) => {
                            const { token } = response.data.data;
                            await AsyncStorage.setItem('token', token);
                            return token;
                        })
                        .finally(() => {
                            refreshPromise = null;
                        });
                }

                const token = await refreshPromise;
                originalRequest.headers.Authorization = `Bearer ${token}`;
                return api(originalRequest);
            } catch (refreshError) {
                // Refresh failed, logout user
                await AsyncStorage.multiRemove(['token', 'refreshToken', 'user']);
                if (onAuthExpired) {
                    onAuthExpired();
                }
                return Promise.reject(refreshError);
            }
        }

        return Promise.reject(error);
    }
);

export default api;
