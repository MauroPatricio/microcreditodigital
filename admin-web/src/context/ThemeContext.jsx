import React, { createContext, useState, useEffect, useContext } from 'react';

const ThemeContext = createContext();

const THEME_STORAGE_KEY = 'microcredito_theme_v2';

export const ThemeProvider = ({ children }) => {
    // Tema padrão 'dark' (Azul Escuro / Midnight #0b1120) como solicitado pelo usuário
    const [theme, setThemeState] = useState(() => {
        try {
            const storedTheme = localStorage.getItem(THEME_STORAGE_KEY);
            return storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : 'dark';
        } catch {
            return 'dark';
        }
    });

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        const metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) {
            metaTheme.setAttribute('content', theme === 'light' ? '#f8fafc' : '#0b1120');
        }
    }, [theme]);

    const setTheme = (nextTheme, persist = true) => {
        const normalized = nextTheme === 'light' ? 'light' : 'dark';
        setThemeState(normalized);
        if (persist) {
            try {
                localStorage.setItem(THEME_STORAGE_KEY, normalized);
            } catch {}
        }
    };

    const toggleTheme = () => {
        setThemeState(prevTheme => {
            const next = prevTheme === 'light' ? 'dark' : 'light';
            try {
                localStorage.setItem(THEME_STORAGE_KEY, next);
            } catch {}
            return next;
        });
    };

    return (
        <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
            {children}
        </ThemeContext.Provider>
    );
};

export const useTheme = () => {
    const context = useContext(ThemeContext);
    if (!context) {
        throw new Error('useTheme must be used within a ThemeProvider');
    }
    return context;
};
