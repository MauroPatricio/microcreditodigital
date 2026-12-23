/**
 * Stub Web/PWA para OCR nativo.
 * Na Web/PWA o OCR é processado automaticamente pelo backend gratuito (Tesseract).
 */

export function isNativeOcrAvailable() {
  return false;
}

export async function runNativeOcr() {
  return null;
}

export default {
  isNativeOcrAvailable,
  runNativeOcr,
};
