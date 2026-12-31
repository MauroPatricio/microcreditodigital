import { Platform } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import api from './api';
import { isNativeOcrAvailable, runNativeOcr } from './nativeOcr';
import { parseOcrText } from '../utils/ocrParser';
import { appendFileToFormData, getMultipartRequestConfig } from '../utils/webUpload';

const ENGINE_LABELS = {
  mlkit_on_device: 'Leitura no dispositivo (Offline)',
  apple_vision_on_device: 'Leitura no dispositivo (Apple Vision)',
  tesseract_native: 'Validação Automática',
  tesseract_js: 'Validação Automática',
  pdf_text: 'Leitura de texto PDF',
  unavailable: 'Erro na validação do documento',
};

export function getOcrEngineLabel(engine) {
  return ENGINE_LABELS[engine] || 'Validação Automática';
}

function isPdfAsset(fileInput) {
  const mime = String(fileInput?.mimeType || fileInput?.type || fileInput?.rawFile?.type || '').toLowerCase();
  const name = String(fileInput?.fileName || fileInput?.name || fileInput?.rawFile?.name || '').toLowerCase();
  const uri = String(typeof fileInput === 'string' ? fileInput : fileInput?.uri || '').toLowerCase();
  return mime.includes('pdf') || name.endsWith('.pdf') || uri.endsWith('.pdf');
}

/**
 * OCR Híbrido 100% Gratuito:
 * 1) Android/iOS nativo (imagens): Google ML Kit / Apple Vision on-device (offline e instantâneo)
 * 2) Web/PWA, PDF ou fallback: Backend gratuito (PDF text / Tesseract nativo / tesseract.js)
 */
export async function extractDocumentOcr(fileInput, documentType = 'auto') {
  if (!fileInput) {
    return {
      success: false,
      engine: 'none',
      documentType,
      confidence: 0,
      fields: {},
      warnings: ['Nenhum ficheiro seleccionado para leitura do documento.'],
      rawText: '',
    };
  }

  const uri = typeof fileInput === 'string' ? fileInput : fileInput?.uri || '';
  const isPdf = isPdfAsset(fileInput);

  // Pré-validação local de resolução antes de chamar o servidor (evita chamadas desnecessárias)
  const rawW = Number(fileInput?.width || 0);
  const rawH = Number(fileInput?.height || 0);
  if (!isPdf && rawW > 0 && rawH > 0 && (rawW < 420 || rawH < 300)) {
    return {
      success: false,
      offline: false,
      engine: 'quality_gate',
      engineLabel: getOcrEngineLabel('unavailable'),
      documentType,
      confidence: 0,
      qualityPassed: false,
      qualityIssue: 'lowResolution',
      fields: {},
      warnings: ['A resolução da fotografia é muito baixa. Aproxime o BI da câmara com boa luz.'],
      rawText: '',
    };
  }

  // 1) Tentar motor nativo on-device (Android ML Kit / iOS Apple Vision)
  if (Platform.OS !== 'web' && !isPdf && uri && isNativeOcrAvailable()) {
    const nativeRes = await runNativeOcr(uri);
    if (nativeRes?.rawText) {
      const parsed = parseOcrText(nativeRes.rawText, documentType, 90);
      return {
        success: true,
        offline: true,
        engine: nativeRes.engine,
        engineLabel: getOcrEngineLabel(nativeRes.engine),
        ...parsed,
      };
    }
  }

  // 2) Fallback / Web PWA / PDF: enviar ao backend gratuito (/api/ocr/extract)
  try {
    let uploadInput = fileInput;
    if (Platform.OS !== 'web' && !isPdf && uri) {
      try {
        const manipulated = await ImageManipulator.manipulateAsync(
          uri,
          [{ resize: { width: 1600 } }],
          { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG }
        );
        if (manipulated?.uri) {
          uploadInput = {
            uri: manipulated.uri,
            fileName: 'ocr_upload.jpg',
            mimeType: 'image/jpeg',
          };
        }
      } catch {
        uploadInput = fileInput;
      }
    }

    const formData = new FormData();
    formData.append('documentType', documentType);
    await appendFileToFormData(
      formData,
      'file',
      uploadInput,
      isPdf ? 'document.pdf' : 'document.jpg',
      isPdf ? 'application/pdf' : 'image/jpeg'
    );

    const response = await api.post('/ocr/extract', formData, {
      ...getMultipartRequestConfig(),
      timeout: 60000,
    });
    const data = response.data || {};
    return {
      success: Boolean(data.success),
      offline: false,
      engine: data.engine || 'tesseract_js',
      engineLabel: getOcrEngineLabel(data.engine || 'tesseract_js'),
      documentType: data.documentType || documentType,
      confidence: Number(data.confidence || 0),
      qualityPassed: data.qualityPassed !== false,
      qualityIssue: data.qualityIssue || null,
      qualityIssues: Array.isArray(data.qualityIssues) ? data.qualityIssues : [],
      lowConfidence: Boolean(data.lowConfidence),
      fields: data.fields || {},
      warnings: Array.isArray(data.warnings) ? data.warnings : [],
      rawText: data.rawText || '',
    };
  } catch (error) {
    return {
      success: false,
      offline: false,
      engine: 'unavailable',
      engineLabel: 'Leitura automática indisponível',
      documentType,
      confidence: 0,
      fields: {},
      warnings: [
        error?.response?.data?.message ||
          'Não foi possível ler automaticamente o documento agora. Pode preencher os campos manualmente.',
      ],
      rawText: '',
    };
  }
}

export const ocrService = {
  extractDocumentOcr,
  getOcrEngineLabel,
  isNativeOcrAvailable,
};

export default ocrService;
