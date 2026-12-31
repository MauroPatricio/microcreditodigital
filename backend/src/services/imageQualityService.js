import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

const OCR_ERROR_LOG_PATH = path.resolve(process.cwd(), 'logs', 'ocr-errors.log');

export const QUALITY_MESSAGES = {
    distant: 'Aproxime mais o BI da câmara para facilitar a leitura dos dados.',
    blurry: 'A imagem está desfocada. Mantenha a câmara estável e tente novamente.',
    glare: 'Evite reflexos de luz sobre o documento. Ajuste ligeiramente a posição do BI.',
    dark: 'Melhore a iluminação para garantir a correcta leitura dos dados.',
    incomplete: 'Certifique-se de que todo o BI está visível dentro da área de captura.',
    lowResolution: 'A resolução da fotografia é muito baixa. Aproxime o BI da câmara com boa luz.',
    skewed: 'O documento está demasiado inclinado. Alinhe o BI dentro da moldura.',
    ocrFailed: 'Não foi possível identificar correctamente os dados. Por favor, volte a fotografar o documento, aproximando-o da câmara.',
};

export async function logOcrEvent(entry = {}) {
    try {
        await fs.promises.mkdir(path.dirname(OCR_ERROR_LOG_PATH), { recursive: true });
        const line = JSON.stringify({
            timestamp: new Date().toISOString(),
            ...entry,
        });
        await fs.promises.appendFile(OCR_ERROR_LOG_PATH, `${line}\n`, 'utf8');
    } catch {
        // Ignore logging IO errors so OCR flow is never interrupted
    }
}

/**
 * Avalia automaticamente a qualidade da imagem do BI antes de executar o OCR:
 * - Resolução mínima
 * - Iluminação insuficiente (escuro)
 * - Excesso de luminosidade / reflexos (glare)
 * - Nitidez / desfoque (Laplacian gradient energy)
 * - Proximidade / preenchimento e enquadramento (bordas no centro vs margens)
 * - Inclinação excessiva (assimetria de gradientes horizontais/verticais)
 */
export async function assessDocumentImageQuality(buffer, options = {}) {
    if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
        return {
            passed: false,
            issues: ['lowResolution'],
            primaryIssue: 'lowResolution',
            message: QUALITY_MESSAGES.lowResolution,
            metrics: {},
        };
    }

    const Jimp = require('jimp');
    const img = await Jimp.read(buffer);
    const origWidth = img.bitmap.width;
    const origHeight = img.bitmap.height;

    if (origWidth < 420 || origHeight < 300) {
        return {
            passed: false,
            issues: ['lowResolution'],
            primaryIssue: 'lowResolution',
            message: QUALITY_MESSAGES.lowResolution,
            metrics: { width: origWidth, height: origHeight },
        };
    }

    // Trabalhar numa cópia reduzida para análise rápida e determinística
    const sample = img.clone().scaleToFit(480, 480);
    const w = sample.bitmap.width;
    const h = sample.bitmap.height;
    const data = sample.bitmap.data;

    const luma = new Float32Array(w * h);
    let sumLuma = 0;
    let brightPixels = 0;
    let darkPixels = 0;

    for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        const y = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        luma[i] = y;
        sumLuma += y;
        if (y >= 244) brightPixels += 1;
        if (y <= 35) darkPixels += 1;
    }

    const totalPixels = w * h;
    const avgLuminance = sumLuma / totalPixels;
    const brightRatio = brightPixels / totalPixels;
    const darkRatio = darkPixels / totalPixels;

    // Gradientes de nitidez (Laplaciano) no centro e nas margens
    let laplacianSum = 0;
    let laplacianSqSum = 0;
    let lapCount = 0;

    const marginX = Math.max(4, Math.floor(w * 0.08));
    const marginY = Math.max(4, Math.floor(h * 0.08));

    let borderHighGrad = 0;
    let borderPixels = 0;
    let centerHighGrad = 0;
    let centerPixels = 0;
    let horizGradSum = 0;
    let vertGradSum = 0;

    // Bounding box de pixéis com alto detalhe (onde está o documento/texto)
    let minActiveX = w;
    let maxActiveX = 0;
    let minActiveY = h;
    let maxActiveY = 0;

    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            const p = y * w + x;
            const c = luma[p];
            const gx = Math.abs(luma[p + 1] - luma[p - 1]);
            const gy = Math.abs(luma[p + w] - luma[p - w]);
            const lap = Math.abs(
                4 * c - luma[p - 1] - luma[p + 1] - luma[p - w] - luma[p + w]
            );

            laplacianSum += lap;
            laplacianSqSum += lap * lap;
            lapCount += 1;
            horizGradSum += gx;
            vertGradSum += gy;

            const isEdge = lap > 18;
            const inBorder = x < marginX || x >= w - marginX || y < marginY || y >= h - marginY;
            if (inBorder) {
                borderPixels += 1;
                if (isEdge) borderHighGrad += 1;
            } else {
                centerPixels += 1;
                if (isEdge) {
                    centerHighGrad += 1;
                    if (x < minActiveX) minActiveX = x;
                    if (x > maxActiveX) maxActiveX = x;
                    if (y < minActiveY) minActiveY = y;
                    if (y > maxActiveY) maxActiveY = y;
                }
            }
        }
    }

    const meanLap = lapCount > 0 ? laplacianSum / lapCount : 0;
    const sharpnessVariance = lapCount > 0 ? laplacianSqSum / lapCount - meanLap * meanLap : 0;
    const centerEdgeDensity = centerPixels > 0 ? centerHighGrad / centerPixels : 0;
    const borderEdgeDensity = borderPixels > 0 ? borderHighGrad / borderPixels : 0;

    const activeWidthRatio = maxActiveX > minActiveX ? (maxActiveX - minActiveX) / w : 0;
    const activeHeightRatio = maxActiveY > minActiveY ? (maxActiveY - minActiveY) / h : 0;
    const activeAreaRatio = activeWidthRatio * activeHeightRatio;

    const issues = [];

    // 1. Iluminação insuficiente
    if (avgLuminance < 52 || (avgLuminance < 68 && darkRatio > 0.6)) {
        issues.push('dark');
    }

    // 2. Excesso de luminosidade / reflexos (glare)
    if (brightRatio > 0.24 || (avgLuminance > 228 && brightRatio > 0.14)) {
        issues.push('glare');
    }

    // 3. Imagem desfocada (baixa variância de gradiente)
    if (sharpnessVariance < 110 && meanLap < 6.5) {
        issues.push('blurry');
    }

    // 4. Documento distante (texto ocupa área muito pequena no centro)
    if (!options.skipDistanceCheck && activeAreaRatio > 0 && activeAreaRatio < 0.16 && centerEdgeDensity < 0.04) {
        issues.push('distant');
    }

    // 5. Documento incompleto (muito detalhe cortado nas extremidades e centro pobre)
    if (borderEdgeDensity > 0.22 && centerEdgeDensity < 0.045) {
        issues.push('incomplete');
    }

    // 6. Inclinação excessiva (opcional, só se muito acentuada)
    const gradRatio = vertGradSum > 0 ? horizGradSum / vertGradSum : 1;
    const skewWarning = gradRatio < 0.35 || gradRatio > 2.85;

    const primaryIssue = issues[0] || null;
    const passed = issues.length === 0;

    return {
        passed,
        issues,
        primaryIssue,
        skewWarning,
        message: primaryIssue ? QUALITY_MESSAGES[primaryIssue] : null,
        metrics: {
            width: origWidth,
            height: origHeight,
            avgLuminance: Math.round(avgLuminance),
            brightRatio: Number(brightRatio.toFixed(3)),
            sharpnessVariance: Math.round(sharpnessVariance),
            meanLap: Number(meanLap.toFixed(2)),
            centerEdgeDensity: Number(centerEdgeDensity.toFixed(3)),
            activeAreaRatio: Number(activeAreaRatio.toFixed(3)),
            gradRatio: Number(gradRatio.toFixed(2)),
        },
    };
}

export default {
    QUALITY_MESSAGES,
    assessDocumentImageQuality,
    logOcrEvent,
};
