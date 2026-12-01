import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

export const ONBOARDING_STORAGE_KEY = '@taquimola:onboarding_completed_v1';

const memoryFallback = new Map();

function getWebStorage() {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            return window.localStorage;
        }
    } catch {
        // Modo privado ou restrição de segurança
    }
    return null;
}

async function readValue(key) {
    if (Platform.OS === 'web') {
        const storage = getWebStorage();
        if (storage) {
            try {
                return storage.getItem(key);
            } catch {
                return memoryFallback.get(key) ?? null;
            }
        }
        return memoryFallback.get(key) ?? null;
    }

    try {
        return await AsyncStorage.getItem(key);
    } catch (error) {
        console.warn('[OnboardingStorage] Falha ao ler AsyncStorage:', error);
        return memoryFallback.get(key) ?? null;
    }
}

async function writeValue(key, value) {
    memoryFallback.set(key, value);

    if (Platform.OS === 'web') {
        const storage = getWebStorage();
        if (storage) {
            try {
                storage.setItem(key, value);
            } catch {
                // Fallback já atualizado em memória
            }
        }
        return;
    }

    try {
        await AsyncStorage.setItem(key, value);
    } catch (error) {
        console.warn('[OnboardingStorage] Falha ao gravar AsyncStorage:', error);
    }
}

async function deleteValue(key) {
    memoryFallback.delete(key);

    if (Platform.OS === 'web') {
        const storage = getWebStorage();
        if (storage) {
            try {
                storage.removeItem(key);
            } catch {
                // Fallback já atualizado em memória
            }
        }
        return;
    }

    try {
        await AsyncStorage.removeItem(key);
    } catch (error) {
        console.warn('[OnboardingStorage] Falha ao remover de AsyncStorage:', error);
    }
}

/**
 * Verifica se o utilizador já concluiu (ou saltou) o fluxo de onboarding.
 * @returns {Promise<boolean>}
 */
export async function hasCompletedOnboarding() {
    const value = await readValue(ONBOARDING_STORAGE_KEY);
    return value === 'true';
}

/**
 * Marca o onboarding como concluído no armazenamento local da plataforma.
 */
export async function markOnboardingCompleted() {
    await writeValue(ONBOARDING_STORAGE_KEY, 'true');
}

/**
 * Remove o estado de conclusão do onboarding (ex.: reset ou reinstalação).
 */
export async function resetOnboardingStatus() {
    await deleteValue(ONBOARDING_STORAGE_KEY);
}
