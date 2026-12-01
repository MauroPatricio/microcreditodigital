import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
    hasCompletedOnboarding,
    markOnboardingCompleted,
    resetOnboardingStatus,
} from '../services/onboardingStorage';

const OnboardingContext = createContext({
    onboardingLoading: true,
    hasSeenOnboarding: false,
    completeOnboarding: async () => {},
    resetOnboarding: async () => {},
});

export const OnboardingProvider = ({ children }) => {
    const [onboardingLoading, setOnboardingLoading] = useState(true);
    const [hasSeenOnboarding, setHasSeenOnboarding] = useState(false);

    useEffect(() => {
        let mounted = true;
        (async () => {
            try {
                const completed = await hasCompletedOnboarding();
                if (mounted) {
                    setHasSeenOnboarding(completed);
                }
            } catch (error) {
                console.warn('[OnboardingContext] Erro ao carregar estado do onboarding:', error);
            } finally {
                if (mounted) {
                    setOnboardingLoading(false);
                }
            }
        })();
        return () => {
            mounted = false;
        };
    }, []);

    const completeOnboarding = useCallback(async () => {
        await markOnboardingCompleted();
        setHasSeenOnboarding(true);
    }, []);

    const resetOnboarding = useCallback(async () => {
        await resetOnboardingStatus();
        setHasSeenOnboarding(false);
    }, []);

    return (
        <OnboardingContext.Provider
            value={{
                onboardingLoading,
                hasSeenOnboarding,
                completeOnboarding,
                resetOnboarding,
            }}
        >
            {children}
        </OnboardingContext.Provider>
    );
};

export const useOnboarding = () => useContext(OnboardingContext);
