import { Platform } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';

let textExtractorModule = null;
let loadAttempted = false;

function getExtractor() {
  if (loadAttempted) return textExtractorModule;
  loadAttempted = true;
  try {
    // Carregamento dinâmico seguro: evita falhas no Expo Go ou antes do novo EAS Build
    // eslint-disable-next-line global-require
    const mod = require('expo-text-extractor');
    if (mod && typeof mod.extractTextFromImage === 'function') {
      textExtractorModule = mod;
    }
  } catch {
    textExtractorModule = null;
  }
  return textExtractorModule;
}

export function isNativeOcrAvailable() {
  const mod = getExtractor();
  if (!mod) return false;
  if (typeof mod.isSupported === 'boolean') return mod.isSupported;
  return true;
}

export async function runNativeOcr(imageUri) {
  if (!imageUri || !isNativeOcrAvailable()) return null;

  const mod = getExtractor();
  if (!mod) return null;

  let targetUri = imageUri;
  try {
    // Redimensionar para melhor equilíbrio entre velocidade e nitidez no ML Kit / Apple Vision
    const manipulated = await ImageManipulator.manipulateAsync(
      imageUri,
      [{ resize: { width: 1600 } }],
      { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG }
    );
    if (manipulated?.uri) {
      targetUri = manipulated.uri;
    }
  } catch {
    targetUri = imageUri;
  }

  try {
    const rawResult = await mod.extractTextFromImage(targetUri);
    const lines = Array.isArray(rawResult)
      ? rawResult.map((l) => String(l || '').trim()).filter(Boolean)
      : typeof rawResult === 'string'
      ? rawResult
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
      : [];

    if (lines.length === 0) return null;

    return {
      rawText: lines.join('\n'),
      lines,
      engine: Platform.OS === 'ios' ? 'apple_vision_on_device' : 'mlkit_on_device',
    };
  } catch (error) {
    console.warn('[NativeOCR] Falha no ML Kit / Apple Vision, usando fallback do servidor:', error?.message || error);
    return null;
  }
}

export default {
  isNativeOcrAvailable,
  runNativeOcr,
};
