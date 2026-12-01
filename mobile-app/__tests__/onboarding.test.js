const mockAsyncStore = new Map();

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (key) => (mockAsyncStore.has(key) ? mockAsyncStore.get(key) : null)),
    setItem: jest.fn(async (key, val) => {
        mockAsyncStore.set(key, val);
    }),
    removeItem: jest.fn(async (key) => {
        mockAsyncStore.delete(key);
    }),
}));

jest.mock('react-native', () => ({
    Platform: { OS: 'android' },
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
    ONBOARDING_STORAGE_KEY,
    hasCompletedOnboarding,
    markOnboardingCompleted,
    resetOnboardingStatus,
} from '../src/services/onboardingStorage';
import { ONBOARDING_SLIDES } from '../src/components/onboarding/onboardingSlides';

describe('TaquiMola User Onboarding & First Launch Experience', () => {
    beforeEach(() => {
        mockAsyncStore.clear();
        jest.clearAllMocks();
        Platform.OS = 'android';
    });

    test('defines the 4 TaquiMola onboarding slides with unique IDs and required copy', () => {
        expect(ONBOARDING_SLIDES).toHaveLength(4);
        const ids = ONBOARDING_SLIDES.map((s) => s.id);
        expect(new Set(ids).size).toBe(4);
        expect(ONBOARDING_SLIDES[0].title).toBe('Bem-vindo ao TaquiMola');
        expect(ONBOARDING_SLIDES[1].title).toBe('Solicite crédito de forma simples');
        expect(ONBOARDING_SLIDES[2].title).toBe('Acompanhe os seus pagamentos');
        expect(ONBOARDING_SLIDES[3].title).toBe('Segurança e transparência');

        ONBOARDING_SLIDES.forEach((slide) => {
            expect(typeof slide.subtitle).toBe('string');
            expect(slide.subtitle.length).toBeGreaterThan(10);
            expect(Array.isArray(slide.highlights)).toBe(true);
            expect(slide.highlights.length).toBeGreaterThan(0);
        });
    });

    test('persists and resets onboarding state using AsyncStorage on Mobile (iOS/Android)', async () => {
        // Primeira abertura (sem chave gravada)
        expect(await hasCompletedOnboarding()).toBe(false);
        expect(AsyncStorage.getItem).toHaveBeenCalledWith(ONBOARDING_STORAGE_KEY);

        // Conclusão ou Salto
        await markOnboardingCompleted();
        expect(AsyncStorage.setItem).toHaveBeenCalledWith(ONBOARDING_STORAGE_KEY, 'true');

        // Próximas aberturas não repetem o onboarding
        expect(await hasCompletedOnboarding()).toBe(true);

        // Reinstalação / Reset volta a aplicar política de primeira utilização
        await resetOnboardingStatus();
        expect(AsyncStorage.removeItem).toHaveBeenCalledWith(ONBOARDING_STORAGE_KEY);
        expect(await hasCompletedOnboarding()).toBe(false);
    });

    test('persists and resets onboarding state using localStorage on PWA Web', async () => {
        Platform.OS = 'web';
        const webMap = new Map();
        const originalWindow = global.window;

        global.window = {
            localStorage: {
                getItem: jest.fn((key) => (webMap.has(key) ? webMap.get(key) : null)),
                setItem: jest.fn((key, val) => webMap.set(key, val)),
                removeItem: jest.fn((key) => webMap.delete(key)),
            },
        };

        try {
            expect(await hasCompletedOnboarding()).toBe(false);
            expect(global.window.localStorage.getItem).toHaveBeenCalledWith(ONBOARDING_STORAGE_KEY);

            await markOnboardingCompleted();
            expect(global.window.localStorage.setItem).toHaveBeenCalledWith(ONBOARDING_STORAGE_KEY, 'true');
            expect(await hasCompletedOnboarding()).toBe(true);

            await resetOnboardingStatus();
            expect(global.window.localStorage.removeItem).toHaveBeenCalledWith(ONBOARDING_STORAGE_KEY);
            expect(await hasCompletedOnboarding()).toBe(false);
            expect(AsyncStorage.setItem).not.toHaveBeenCalled();
        } finally {
            global.window = originalWindow;
        }
    });
});
