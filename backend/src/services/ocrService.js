import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { createRequire } from 'module';
import { parseOcrText } from '../utils/ocrParser.js';
import { assessDocumentImageQuality, QUALITY_MESSAGES, logOcrEvent } from './imageQualityService.js';

const require = createRequire(import.meta.url);
const MIN_IDENTITY_OCR_CONFIDENCE = 35;

const execFileAsync = promisify(execFile);

const OCR_CACHE_DIR = path.resolve(process.cwd(), '.ocr-cache');
let nativeTesseractProbe = null;
let sharedTesseractWorkerPromise = null;
let tesseractQueue = Promise.resolve();

function decodePdfLiteralString(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    i += 1;
    if (i >= raw.length) break;
    const esc = raw[i];
    if (esc === 'n') out += '\n';
    else if (esc === 'r') out += '\r';
    else if (esc === 't') out += '\t';
    else if (esc === 'b' || esc === 'f') out += ' ';
    else if (esc >= '0' && esc <= '7') {
      let oct = esc;
      if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
      if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += esc;
    }
  }
  return out;
}

function decodePdfHexString(hex) {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  if (!clean) return '';
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const bytes = [];
  for (let i = 0; i < padded.length; i += 2) {
    bytes.push(parseInt(padded.slice(i, i + 2), 16));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let txt = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      if (code >= 32) txt += String.fromCharCode(code);
    }
    return txt;
  }
  return bytes.map((b) => (b >= 32 && b <= 255 ? String.fromCharCode(b) : ' ')).join('');
}

function extractTextFromPdfBuffer(buffer) {
  if (!buffer || !Buffer.isBuffer(buffer)) return '';
  const latin = buffer.toString('latin1');
  const lines = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;

  while ((match = streamRegex.exec(latin)) !== null) {
    const rawSlice = buffer.subarray(
      match.index + match[0].indexOf(match[1]),
      match.index + match[0].indexOf(match[1]) + match[1].length
    );

    let textContent = '';
    try {
      textContent = zlib.inflateSync(rawSlice).toString('latin1');
    } catch {
      textContent = rawSlice.toString('latin1');
    }

    const textBlockRegex = /BT\b([\s\S]*?)ET\b/g;
    let block;
    while ((block = textBlockRegex.exec(textContent)) !== null) {
      const parts = [];
      const tokenRegex = /\(((?:\\.|[^\\()])*)\)|<([0-9a-fA-F\s]+)>|\b(T\*|TD|Td|Tm)\b/g;
      let tok;
      while ((tok = tokenRegex.exec(block[1])) !== null) {
        if (tok[1] !== undefined) {
          parts.push(decodePdfLiteralString(tok[1]));
        } else if (tok[2] !== undefined) {
          parts.push(decodePdfHexString(tok[2]));
        } else if (tok[3] && parts.length > 0) {
          const line = parts.join(' ').replace(/\s+/g, ' ').trim();
          if (line) lines.push(line);
          parts.length = 0;
        }
      }
      if (parts.length > 0) {
        const line = parts.join(' ').replace(/\s+/g, ' ').trim();
        if (line) lines.push(line);
      }
    }
  }

  return lines.join('\n').trim();
}

async function probeNativeTesseract() {
  if (nativeTesseractProbe) return nativeTesseractProbe;

  try {
    const { stdout: versionOut } = await execFileAsync('tesseract', ['--version'], { timeout: 5000 });
    let langs = [];
    try {
      const { stdout: langsOut } = await execFileAsync('tesseract', ['--list-langs'], { timeout: 5000 });
      langs = String(langsOut || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.toLowerCase().startsWith('list of available'));
    } catch {
      langs = [];
    }

    const hasPor = langs.includes('por');
    const hasEng = langs.includes('eng');
    const langArg = hasPor && hasEng ? 'por+eng' : hasPor ? 'por' : hasEng ? 'eng' : 'eng';

    nativeTesseractProbe = {
      available: true,
      version: String(versionOut || '').split(/\r?\n/)[0].trim(),
      languages: langs,
      langArg,
    };
  } catch {
    nativeTesseractProbe = {
      available: false,
      version: null,
      languages: [],
      langArg: null,
    };
  }

  return nativeTesseractProbe;
}

function getExtensionFromMime(mimeType = '', originalName = '') {
  const fromName = path.extname(originalName || '').toLowerCase();
  if (['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tif', '.tiff', '.pdf'].includes(fromName)) {
    return fromName;
  }
  const mime = String(mimeType || '').toLowerCase();
  if (mime.includes('png')) return '.png';
  if (mime.includes('webp')) return '.webp';
  if (mime.includes('pdf')) return '.pdf';
  if (mime.includes('bmp')) return '.bmp';
  return '.jpg';
}

async function runNativeTesseract(buffer, mimeType, originalName) {
  const probe = await probeNativeTesseract();
  if (!probe.available) return null;

  const ext = getExtensionFromMime(mimeType, originalName);
  const tmpFile = path.join(os.tmpdir(), `ocr_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`);

  try {
    await fs.promises.writeFile(tmpFile, buffer);
    const { stdout } = await execFileAsync(
      'tesseract',
      [tmpFile, 'stdout', '-l', probe.langArg || 'eng', '--psm', '6'],
      { timeout: 30000, maxBuffer: 10 * 1024 * 1024 }
    );
    const text = String(stdout || '').trim();
    return {
      rawText: text,
      engineConfidence: text.length > 15 ? 82 : 40,
      engine: 'tesseract_native',
    };
  } finally {
    fs.promises.unlink(tmpFile).catch(() => {});
  }
}

async function resetTesseractWorker() {
  const prevPromise = sharedTesseractWorkerPromise;
  sharedTesseractWorkerPromise = null;
  if (prevPromise) {
    try {
      const w = await prevPromise;
      if (w && typeof w.terminate === 'function') {
        await w.terminate();
      }
    } catch {
      // ignore
    }
  }
}

async function getTesseractJsWorker() {
  if (!sharedTesseractWorkerPromise) {
    sharedTesseractWorkerPromise = (async () => {
      await fs.promises.mkdir(OCR_CACHE_DIR, { recursive: true });
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('por+eng', 1, {
        cachePath: OCR_CACHE_DIR,
        logger: () => {},
        errorHandler: (err) => {
          console.warn('[OCR Worker Error]', err?.message || err);
          sharedTesseractWorkerPromise = null;
        },
      });
      return worker;
    })().catch((err) => {
      sharedTesseractWorkerPromise = null;
      throw err;
    });
  }
  return sharedTesseractWorkerPromise;
}

function runTesseractJs(buffer) {
  const task = tesseractQueue.then(async () => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const worker = await getTesseractJsWorker();
        const result = await worker.recognize(buffer);
        const rawText = String(result?.data?.text || '').trim();
        const engineConfidence = Number.isFinite(result?.data?.confidence)
          ? Math.round(result.data.confidence)
          : null;

        return {
          rawText,
          engineConfidence,
          engine: 'tesseract_js',
        };
      } catch (err) {
        console.warn(`[OCR] Falha na tentativa ${attempt} do tesseract.js:`, err?.message || err);
        await resetTesseractWorker();
        if (attempt === 2) throw err;
      }
    }
  });

  // Garantir que a fila continua mesmo se uma tarefa falhar
  tesseractQueue = task.catch(() => {});
  return task;
}

export async function getOcrEngineStatus() {
  const native = await probeNativeTesseract();
  let tesseractJsAvailable = false;
  try {
    await import('tesseract.js');
    tesseractJsAvailable = true;
  } catch {
    tesseractJsAvailable = false;
  }

  return {
    free: true,
    activeBackendEngine: native.available ? 'tesseract_native' : tesseractJsAvailable ? 'tesseract_js' : 'unavailable',
    nativeTesseract: native,
    tesseractJsAvailable,
    pdfTextExtraction: true,
    recommendedMobileEngine: 'mlkit_apple_vision_on_device',
  };
}

export async function extractFromRawText({ rawText, documentType = 'auto', engine = 'client_text', engineConfidence = null }) {
  const parsed = parseOcrText(rawText || '', documentType, engineConfidence);
  return {
    success: true,
    engine,
    ...parsed,
  };
}

export async function extractFromBuffer({
  buffer,
  mimeType = '',
  originalName = '',
  documentType = 'auto',
  skipQualityCheck = false,
}) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Ficheiro vazio ou inválido para OCR.');
  }

  const lowerMime = String(mimeType || '').toLowerCase();
  const isPdf = lowerMime.includes('pdf') || path.extname(originalName || '').toLowerCase() === '.pdf';

  // 1) Fast path for text-based PDFs (instant, zero CPU/memory overhead)
  if (isPdf) {
    const pdfText = extractTextFromPdfBuffer(buffer);
    if (pdfText && pdfText.replace(/\s+/g, '').length >= 20) {
      const parsed = parseOcrText(pdfText, documentType, 92);
      return {
        success: true,
        engine: 'pdf_text',
        qualityPassed: true,
        ...parsed,
      };
    }
    return {
      success: true,
      engine: 'pdf_text_empty',
      documentType: documentType === 'auto' ? 'identity' : documentType,
      confidence: 0,
      qualityPassed: true,
      fields: {},
      rawText: '',
      warnings: [
        'Este PDF parece ser uma imagem digitalizada sem camada de texto. Envie uma fotografia (JPG/PNG) para leitura automática.',
      ],
    };
  }

  const isIdentityFlow = ['identity', 'identity_back', 'auto'].includes(String(documentType || '').toLowerCase());
  let qualityReport = { passed: true, issues: [], primaryIssue: null, skewWarning: false, metrics: {} };

  // 1b) Validação automática da qualidade da imagem ANTES de executar o OCR (evita chamadas desnecessárias)
  if (isIdentityFlow && !skipQualityCheck) {
    try {
      qualityReport = await assessDocumentImageQuality(buffer);
      if (!qualityReport.passed) {
        await logOcrEvent({
          stage: 'quality_gate',
          documentType,
          originalName,
          primaryIssue: qualityReport.primaryIssue,
          issues: qualityReport.issues,
          metrics: qualityReport.metrics,
        });
        return {
          success: false,
          engine: 'quality_gate',
          documentType,
          confidence: 0,
          qualityPassed: false,
          qualityIssue: qualityReport.primaryIssue,
          qualityIssues: qualityReport.issues,
          qualityMetrics: qualityReport.metrics,
          fields: {},
          rawText: '',
          warnings: [qualityReport.message || QUALITY_MESSAGES.ocrFailed],
        };
      }
    } catch (qErr) {
      console.warn('[OCR] Erro na verificação de qualidade (seguindo para OCR):', qErr?.message || qErr);
    }
  }

  // Helper para executar OCR numa imagem (buffer)
  const recognizeImageBuffer = async (imgBuf, label = 'ocr.jpg') => {
    try {
      return await runNativeTesseract(imgBuf, 'image/jpeg', label);
    } catch {
      return runTesseractJs(imgBuf);
    }
  };

  // 2) Primeira leitura (tenta nativo ou tesseract.js)
  let ocrResult = null;
  try {
    ocrResult = await runNativeTesseract(buffer, mimeType, originalName);
  } catch (nativeErr) {
    console.warn('[OCR] Fallback para tesseract.js após erro no tesseract nativo:', nativeErr.message);
  }

  if (!ocrResult) {
    try {
      ocrResult = await runTesseractJs(buffer);
    } catch (jsErr) {
      console.error('[OCR] Falha ao processar imagem com tesseract.js:', jsErr?.message || jsErr);
      await logOcrEvent({
        stage: 'ocr_engine_failure',
        documentType,
        originalName,
        error: jsErr?.message || String(jsErr),
      });
      return {
        success: false,
        engine: 'unavailable',
        documentType: documentType === 'auto' ? 'identity' : documentType,
        confidence: 0,
        qualityPassed: qualityReport.passed,
        fields: {},
        rawText: '',
        warnings: [QUALITY_MESSAGES.ocrFailed],
      };
    }
  }

  let bestParsed = parseOcrText(ocrResult.rawText, documentType, ocrResult.engineConfidence);
  let bestOcrResult = ocrResult;

  // 3) Pré-processamento avançado: contraste, redução de ruído, rotação, deskew e recorte MRZ no verso
  const needsRetry =
    isIdentityFlow &&
    (!bestParsed.fields?.documentNumber || bestParsed.confidence < 55 || qualityReport.skewWarning);

  if (needsRetry) {
    try {
      const Jimp = require('jimp');
      const baseImg = await Jimp.read(buffer);
      if (Math.max(baseImg.bitmap.width, baseImg.bitmap.height) < 1600) {
        baseImg.scaleToFit(1800, 1800);
      }

      const angles = qualityReport.skewWarning ? [-4, 4, 0, 90, 270] : [0, 90, 270];
      let bestOrientedImg = baseImg;

      for (const angle of angles) {
        const variant = baseImg.clone().greyscale().contrast(0.35).normalize();
        if (angle !== 0) variant.rotate(angle);
        const variantBuf = await variant.getBufferAsync(Jimp.MIME_JPEG);

        const retryOcr = await recognizeImageBuffer(variantBuf, `ocr_${angle}.jpg`).catch(() => null);
        if (!retryOcr?.rawText) continue;

        const retryParsed = parseOcrText(retryOcr.rawText, documentType, retryOcr.engineConfidence);
        const retryScore =
          (retryParsed.fields?.documentNumber ? 50 : 0) +
          (retryParsed.fields?.fullName ? 25 : 0) +
          (retryParsed.confidence || 0);
        const currentScore =
          (bestParsed.fields?.documentNumber ? 50 : 0) +
          (bestParsed.fields?.fullName ? 25 : 0) +
          (bestParsed.confidence || 0);

        if (retryScore > currentScore) {
          bestParsed = retryParsed;
          bestOcrResult = retryOcr;
          bestOrientedImg = variant;
          if (bestParsed.fields?.documentNumber && bestParsed.confidence >= 70) break;
        }
      }

      // Tratamento específico da zona MRZ no verso do BI (terço inferior do cartão)
      if (String(documentType).toLowerCase() === 'identity_back' && !bestParsed.fields?.documentNumber) {
        const bw = bestOrientedImg.bitmap.width;
        const bh = bestOrientedImg.bitmap.height;
        const mrzTop = Math.floor(bh * 0.56);
        const mrzHeight = Math.max(40, bh - mrzTop);
        const mrzCrop = bestOrientedImg
          .clone()
          .crop(0, mrzTop, bw, mrzHeight)
          .greyscale()
          .contrast(0.5)
          .normalize();
        if (mrzCrop.bitmap.width < 1600) {
          mrzCrop.scaleToFit(1800, 1800);
        }
        const mrzBuf = await mrzCrop.getBufferAsync(Jimp.MIME_JPEG);
        const mrzOcr = await recognizeImageBuffer(mrzBuf, 'ocr_mrz.jpg').catch(() => null);
        if (mrzOcr?.rawText) {
          const combinedText = `${bestOcrResult.rawText || ''}\n${mrzOcr.rawText}`.trim();
          const combinedParsed = parseOcrText(
            combinedText,
            documentType,
            Math.max(bestOcrResult.engineConfidence || 0, mrzOcr.engineConfidence || 0)
          );
          if (
            combinedParsed.fields?.documentNumber ||
            combinedParsed.confidence > bestParsed.confidence
          ) {
            bestParsed = combinedParsed;
          }
        }
      }
    } catch (prepErr) {
      console.warn('[OCR] Pré-processamento avançado ignorado:', prepErr?.message || prepErr);
    }
  }

  // 4) Controlo de confiança mínima: não aceitar silenciosamente leituras fracas
  const hasCoreData = Boolean(
    bestParsed.fields?.documentNumber ||
      bestParsed.fields?.fullName ||
      bestParsed.fields?.expiryDate ||
      bestParsed.fields?.issueDate
  );

  if (isIdentityFlow && (!hasCoreData || bestParsed.confidence < MIN_IDENTITY_OCR_CONFIDENCE)) {
    await logOcrEvent({
      stage: 'low_confidence',
      documentType,
      originalName,
      confidence: bestParsed.confidence,
      metrics: qualityReport.metrics,
      extractedFields: bestParsed.fields,
    });
    return {
      success: false,
      engine: bestOcrResult.engine,
      qualityPassed: true,
      lowConfidence: true,
      ...bestParsed,
      warnings: [
        ...(Array.isArray(bestParsed.warnings) && bestParsed.warnings.length > 0
          ? bestParsed.warnings
          : [QUALITY_MESSAGES.ocrFailed]),
      ],
    };
  }

  return {
    success: true,
    engine: bestOcrResult.engine,
    qualityPassed: qualityReport.passed,
    qualityMetrics: qualityReport.metrics,
    ...bestParsed,
  };
}

export async function extractFromFilePath({ filePath, mimeType = '', documentType = 'auto' }) {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('Ficheiro físico não encontrado no servidor.');
  }
  const buffer = await fs.promises.readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const inferredMime =
    mimeType ||
    (ext === '.pdf'
      ? 'application/pdf'
      : ext === '.png'
      ? 'image/png'
      : ext === '.webp'
      ? 'image/webp'
      : 'image/jpeg');

  return extractFromBuffer({
    buffer,
    mimeType: inferredMime,
    originalName: path.basename(filePath),
    documentType,
  });
}

export default {
  getOcrEngineStatus,
  extractFromBuffer,
  extractFromFilePath,
  extractFromRawText,
};
