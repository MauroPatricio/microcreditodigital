import React, { createContext, useState, useEffect, useContext } from 'react';
import api from '../api';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const loadUser = async () => {
            const token = localStorage.getItem('token');
            if (token) {
                try {
                    const res = await api.get('/auth/me');
                    if (res.data.success) {
                        setUser(res.data.data.user);
                    }
                } catch (error) {
                    console.error("Failed to load user", error);
                    localStorage.removeItem('token');
                }
            }
            setLoading(false);
        };

        loadUser();
    }, []);

    const login = async (email, password, twoFactorToken) => {
        try {
            const res = await api.post('/auth/login', { email, password, twoFactorToken });
            
            // If the server requires 2FA but we didn't provide one (or need to prompt)
            if (res.data.success && res.data.require2FA) {
                return { success: true, require2FA: true };
            }

            if (res.data.success) {
                if (res.data.data.mustChangePassword || res.data.data.user?.mustChangePassword) {
                    return {
                        success: true,
                        mustChangePassword: true,
                        tempToken: res.data.data.token,
                        user: res.data.data.user
                    };
                }

                localStorage.setItem('token', res.data.data.token);
                setUser(res.data.data.user);
                return { success: true, user: res.data.data.user };
            }
        } catch (error) {
            console.error("Login failed", error.response?.data);
            return {
                success: false,
                message: error.response?.data?.message || 'Login failed'
            };
        }
    };



    const completeFirstAccessPassword = async (tempToken, newPassword, confirmPassword) => {
        try {
            const res = await api.post('/auth/first-access-change-password', {
                newPassword,
                confirmPassword
            }, {
                headers: {
                    Authorization: `Bearer ${tempToken}`
                }
            });

            if (res.data.success) {
                localStorage.setItem('token', res.data.data.token);
                setUser(res.data.data.user);
                return { success: true, user: res.data.data.user, message: res.data.message };
            }
            return { success: false, message: res.data.message };
        } catch (error) {
            return {
                success: false,
                message: error.response?.data?.message || 'Erro ao alterar a palavra-passe.'
            };
        }
    };

    const logout = () => {
        localStorage.removeItem('token');
        setUser(null);
    };

    const updateUser = async () => {
        try {
            const res = await api.get('/auth/me');
            if (res.data.success) {
                setUser(res.data.data.user);
            }
        } catch (error) {
            console.error("Failed to update user", error);
        }
    };

    const hasRole = (...roles) => {
        if (!user) return false;
        if (user.role === 'super_admin') return true;
        return roles.includes(user.role);
    };

    const hasPermission = (permissionCode) => {
        if (!user) return false;
        if (user.role === 'super_admin') return true;
        const perms = user.effectivePermissions || [];
        if (perms.includes('*')) return true;
        if (permissionCode && permissionCode.includes('.')) {
            const [mod] = permissionCode.split('.');
            if (perms.includes(`${mod}.*`)) return true;
        }
        return perms.includes(permissionCode);
    };

    const hasFeature = (featureCode) => {
        if (!user || !featureCode) return true;
        if (user.role === 'super_admin') return true;
        const inst = user.activeInstitution || user.institution;
        const features =
            user.effectiveFeatures ||
            inst?.subscription?.enabledFeatures ||
            null;
        if (!Array.isArray(features) || features.length === 0) {
            return true;
        }
        if (features.includes('*')) return true;
        return features.includes(featureCode);
    };

    const isSubscriptionBlocked = (() => {
        if (!user || user.role === 'super_admin') return false;
        const inst = user.activeInstitution || user.institution;
        const sub = inst?.subscription;
        if (!sub) return false;
        const blockedStatus = ['expired', 'cancelled', 'rejected', 'pending'].includes(sub.status);
        const isDateExpired = sub.expiresAt ? new Date(sub.expiresAt) < new Date() : false;
        return blockedStatus || isDateExpired;
    })();

    return (
        <AuthContext.Provider value={{ user, login, logout, updateUser, completeFirstAccessPassword, loading, hasRole, hasPermission, hasFeature, isSubscriptionBlocked }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => useContext(AuthContext);
