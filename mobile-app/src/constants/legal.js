import { Linking, Platform } from 'react-native';

export const PRIVACY_POLICY_URL = 'https://microcredito.gestaomodernaonline.com/politica-de-privacidade';
export const TERMS_URL = 'https://microcredito.gestaomodernaonline.com/termos-e-condicoes';

export async function openLegalUrl(url) {
    try {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.open === 'function') {
            window.open(url, '_blank', 'noopener,noreferrer');
            return true;
        }
        const supported = await Linking.canOpenURL(url);
        if (supported) {
            await Linking.openURL(url);
            return true;
        }
        return false;
    } catch (error) {
        console.warn('Não foi possível abrir o link legal:', error?.message || error);
        return false;
    }
}
