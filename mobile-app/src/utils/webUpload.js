import { Platform } from 'react-native';

const MIME_BY_EXT = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    heic: 'image/heic',
    pdf: 'application/pdf',
};

const EXT_BY_MIME = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/heic': 'heic',
    'application/pdf': 'pdf',
};

export function inferMimeAndExt(fileInput, fallbackName = 'upload.jpg', fallbackType = 'image/jpeg') {
    const uri = typeof fileInput === 'string' ? fileInput : (fileInput?.uri || '');
    const rawFile = fileInput instanceof Blob ? fileInput : (fileInput?.rawFile || fileInput?.file || null);

    let mimeType = fileInput?.mimeType || fileInput?.type || rawFile?.type || '';
    if ((!mimeType || !mimeType.includes('/')) && typeof uri === 'string' && uri.startsWith('data:')) {
        const match = uri.match(/^data:([^;]+);/i);
        if (match && match[1]) mimeType = match[1];
    }

    const candidateName = fileInput?.fileName || fileInput?.name || rawFile?.name || '';
    let ext = '';
    if (candidateName && candidateName.includes('.')) {
        ext = candidateName.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '');
    } else if (uri && !uri.startsWith('blob:') && !uri.startsWith('data:')) {
        const cleanUri = uri.split('?')[0].split('#')[0];
        if (cleanUri.includes('.')) {
            const candidate = cleanUri.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '');
            if (MIME_BY_EXT[candidate]) ext = candidate;
        }
    }

    if (!mimeType || !mimeType.includes('/')) {
        mimeType = MIME_BY_EXT[ext] || fallbackType || 'image/jpeg';
    }
    if (!ext) {
        ext = EXT_BY_MIME[mimeType.toLowerCase()] || 'jpg';
    }

    const baseFallback = fallbackName && fallbackName.includes('.')
        ? fallbackName.replace(/\.[^.]+$/, `.${ext}`)
        : `${fallbackName || 'upload'}.${ext}`;
    const safeName = candidateName || baseFallback;

    return { mimeType, ext, safeName };
}

/**
 * Anexa um ficheiro ao FormData de forma compatível com Android, iOS e Web (PWA).
 * No browser, converte `blob:` / `data:` URIs ou reutiliza `File`/`Blob` reais.
 */
export async function appendFileToFormData(
    formData,
    fieldName,
    fileInput,
    fallbackName = 'upload.jpg',
    fallbackType = 'image/jpeg'
) {
    if (!formData || !fileInput) return;

    const { mimeType, safeName } = inferMimeAndExt(fileInput, fallbackName, fallbackType);

    if (Platform.OS !== 'web') {
        if (typeof fileInput === 'string') {
            formData.append(fieldName, {
                uri: Platform.OS === 'ios' ? fileInput.replace('file://', '') : fileInput,
                name: safeName,
                type: mimeType,
            });
            return;
        }
        if (fileInput?.uri) {
            formData.append(fieldName, {
                uri: Platform.OS === 'ios' ? fileInput.uri.replace('file://', '') : fileInput.uri,
                name: safeName,
                type: mimeType,
            });
            return;
        }
        formData.append(fieldName, fileInput);
        return;
    }

    // Web / PWA: enviar Blob ou File binário real
    let blob = null;
    if (typeof Blob !== 'undefined' && fileInput instanceof Blob) {
        blob = fileInput;
    } else if (typeof Blob !== 'undefined' && fileInput?.rawFile instanceof Blob) {
        blob = fileInput.rawFile;
    } else if (typeof Blob !== 'undefined' && fileInput?.file instanceof Blob) {
        blob = fileInput.file;
    } else {
        const uri = typeof fileInput === 'string' ? fileInput : fileInput?.uri;
        if (!uri) {
            throw new Error('Ficheiro inválido para envio no navegador.');
        }
        const response = await fetch(uri);
        blob = await response.blob();
    }

    const resolvedType = (blob.type && blob.type !== 'application/octet-stream') ? blob.type : mimeType;
    if (typeof File !== 'undefined') {
        try {
            const webFile = new File([blob], safeName, { type: resolvedType });
            formData.append(fieldName, webFile);
            return;
        } catch (_e) {
            // fallback abaixo
        }
    }
    formData.append(fieldName, blob, safeName);
}

/**
 * Retorna headers seguros para multipart/form-data:
 * Na Web omite Content-Type para o browser gerar automaticamente o boundary correcto.
 */
export function getMultipartRequestConfig() {
    if (Platform.OS === 'web') {
        return {};
    }
    return {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
    };
}
