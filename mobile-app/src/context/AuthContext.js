import React, { createContext, useState, useContext, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authService } from '../services';
import { setOnAuthExpired } from '../services/api';
import { registerForPushNotificationsAsync, updatePushTokenOnServer } from '../services/pushNotificationService';
import { unsubscribeFromWebPush } from '../services/webPush';

const AuthContext = createContext({});

const buildUnverifiedWarning = (userData) => {
    if (!userData || userData.role !== 'client' || userData.isVerified || userData.isActive === false) {
        return null;
    }
    if (userData.unverifiedWarning?.isUnverified) {
        return userData.unverifiedWarning;
    }
    const createdAt = userData.createdAt ? new Date(userData.createdAt) : new Date();
    const deadlineAt = new Date(createdAt.getTime() + 7 * 24 * 60 * 60 * 1000);
    const msRemaining = deadlineAt.getTime() - Date.now();
    const daysRemaining = msRemaining <= 0 ? 0 : Math.max(1, Math.ceil(msRemaining / (24 * 60 * 60 * 1000)));
    return {
        isUnverified: true,
        daysRemaining,
        totalGraceDays: 7,
        deadlineAt: deadlineAt.toISOString(),
        hasSubmittedDocs: Array.isArray(userData.documents) && userData.documents.length > 0,
    };
};

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [pendingUnverifiedAlert, setPendingUnverifiedAlert] = useState(null);

    // Load user from storage on app start
    useEffect(() => {
        setOnAuthExpired(() => {
            setUser(null);
            setIsAuthenticated(false);
        });
        loadUser();
        return () => setOnAuthExpired(null);
    }, []);

    const handlePushTokenRegistration = async () => {
        try {
            const token = await registerForPushNotificationsAsync();
            if (token) {
                await updatePushTokenOnServer(token);
            }
        } catch (error) {
            console.log('Push notification registration failed', error);
        }
    };

    const loadUser = async () => {
        try {
            const [token, storedUser] = await AsyncStorage.multiGet(['token', 'user']);

            if (token[1] && storedUser[1]) {
                setUser(JSON.parse(storedUser[1]));
                setIsAuthenticated(true);
                // Update user in background to get latest populated fields like institution
                updateUser();
                
                // Register for push notifications
                handlePushTokenRegistration();
            }
        } catch (error) {
            console.error('Error loading user:', error);
        } finally {
            setLoading(false);
        }
    };

    const login = async (email, password) => {
        try {
            const response = await authService.login(email, password);
            if (response.data?.require2FA) {
                return { success: true, require2FA: true, tempToken: response.data.tempToken };
            }
            const { user: userData, token, refreshToken } = response.data;

            await AsyncStorage.multiSet([
                ['token', token],
                ['refreshToken', refreshToken],
                ['user', JSON.stringify(userData)],
            ]);

            setUser(userData);
            setIsAuthenticated(true);
            setPendingUnverifiedAlert(buildUnverifiedWarning(userData));
            
            // Registar para Push Notifications após o login (e após o token estar salvo para a API o enviar)
            setTimeout(() => {
                handlePushTokenRegistration();
            }, 500);

            return { success: true, user: userData };
        } catch (error) {
            console.error('Login error:', error);
            let errorMessage = error.response?.data?.message || 'Erro ao fazer login';
            if (error.response?.data?.errors && error.response.data.errors.length > 0) {
                errorMessage = error.response.data.errors[0].msg;
            }
            return {
                success: false,
                message: errorMessage,
            };
        }
    };

    const register = async (userData) => {
        try {
            const response = await authService.register(userData);
            const { user: newUser, token, refreshToken } = response.data;

            await AsyncStorage.multiSet([
                ['token', token],
                ['refreshToken', refreshToken],
                ['user', JSON.stringify(newUser)],
            ]);

            setUser(newUser);
            setIsAuthenticated(true);
            
            // Registar para Push Notifications após o registo inicial
            setTimeout(() => {
                handlePushTokenRegistration();
            }, 500);

            return { success: true, user: newUser };
        } catch (error) {
            console.error('Register error:', error);
            let errorMessage = error.response?.data?.message || 'Erro ao registrar';
            if (error.response?.data?.errors && error.response.data.errors.length > 0) {
                errorMessage = error.response.data.errors[0].msg;
            } else if (error.response?.data?.error && typeof error.response.data.error === 'string') {
                errorMessage = error.response.data.error;
            }

            return {
                success: false,
                message: errorMessage,
            };
        }
    };

    const logout = async () => {
        try {
            await unsubscribeFromWebPush().catch(() => {});
            await authService.logout();
        } catch (error) {
            console.error('Logout error:', error);
        } finally {
            await AsyncStorage.multiRemove(['token', 'refreshToken', 'user']);
            setUser(null);
            setIsAuthenticated(false);
            setPendingUnverifiedAlert(null);
        }
    };

    const updateUser = async () => {
        try {
            const response = await authService.getMe();
            const userData = response.data?.user || response.data?.data?.user || response.user;

            if (userData && (userData._id || userData.id)) {
                await AsyncStorage.setItem('user', JSON.stringify(userData));
                setUser(userData);
            }
        } catch (error) {
            console.error('Update user error:', error);
        }
    };

    const deleteAccount = async () => {
        try {
            await authService.deleteAccount();
            await AsyncStorage.multiRemove(['token', 'refreshToken', 'user']);
            setUser(null);
            setIsAuthenticated(false);
            setPendingUnverifiedAlert(null);
        } catch (error) {
            console.error('Delete account error:', error);
            throw error;
        }
    };

    const clearPendingUnverifiedAlert = () => {
        setPendingUnverifiedAlert(null);
    };

    return (
        <AuthContext.Provider
            value={{
                user,
                loading,
                isAuthenticated,
                pendingUnverifiedAlert,
                clearPendingUnverifiedAlert,
                login,
                register,
                logout,
                updateUser,
                deleteAccount,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};

export default AuthContext;
