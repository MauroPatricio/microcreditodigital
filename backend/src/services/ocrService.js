import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { parseOcrText } from '../utils/ocrParser.js';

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

export async function extractFromBuffer({ buffer, mimeType = '', originalName = '', documentType = 'auto' }) {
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
        ...parsed,
      };
    }
    return {
      success: true,
      engine: 'pdf_text_empty',
      documentType: documentType === 'auto' ? 'identity' : documentType,
      confidence: 0,
      fields: {},
      rawText: '',
      warnings: [
        'Este PDF parece ser uma imagem digitalizada sem camada de texto. Envie uma fotografia (JPG/PNG) para leitura automática por OCR.',
      ],
    };
  }

  // 2) Try native OS tesseract binary (fastest on Linux VPS)
  let ocrResult = null;
  try {
    ocrResult = await runNativeTesseract(buffer, mimeType, originalName);
  } catch (nativeErr) {
    console.warn('[OCR] Fallback para tesseract.js após erro no tesseract nativo:', nativeErr.message);
  }

  // 3) Universal fallback: tesseract.js (pure JS/WASM, zero OS dependencies)
  if (!ocrResult) {
    try {
      ocrResult = await runTesseractJs(buffer);
    } catch (jsErr) {
      console.error('[OCR] Falha ao processar imagem com tesseract.js:', jsErr?.message || jsErr);
      return {
        success: false,
        engine: 'unavailable',
        documentType: documentType === 'auto' ? 'identity' : documentType,
        confidence: 0,
        fields: {},
        rawText: '',
        warnings: [
          'Não foi possível ler automaticamente esta imagem. Tire uma foto mais nítida ou carregue novamente.',
        ],
      };
    }
  }

  const parsed = parseOcrText(ocrResult.rawText, documentType, ocrResult.engineConfidence);
  return {
    success: true,
    engine: ocrResult.engine,
    ...parsed,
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
