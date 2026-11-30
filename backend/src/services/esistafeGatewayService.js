import { URL } from 'url';

const DEFAULT_TIMEOUT_MS = 30000;

/**
 * Formats a Date or YYYY-MM / MMYYYY string into MMYYYY expected by CEDSIF API Gateway.
 */
export function formatMonthYear(input) {
    if (input === undefined || input === null) {
        throw new Error('Data de início/fim obrigatória no formato MMYYYY ou YYYY-MM.');
    }
    const raw = String(input).trim();
    if (/^(0[1-9]|1[0-2])\d{4}$/.test(raw)) {
        return raw;
    }
    const ymMatch = raw.match(/^(\d{4})-(0[1-9]|1[0-2])(?:-\d{2})?$/);
    if (ymMatch) {
        return `${ymMatch[2]}${ymMatch[1]}`;
    }
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const yyyy = String(d.getUTCFullYear());
        return `${mm}${yyyy}`;
    }
    throw new Error(`Formato de data inválido ("${raw}"). Utilize MMYYYY ou YYYY-MM.`);
}

/**
 * Generates sequential Kuyakana-compatible bankReference: PREFIX + NUIT + CR + YY + 001..999.
 */
export function generateBankReference(prefix = 'MCR', employeeNuit = '', existingRefs = [], suffixType = 'CR', refDate = new Date()) {
    const cleanPrefix = String(prefix || 'MCR').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'MCR';
    const cleanNuit = String(employeeNuit || '').replace(/\D/g, '').slice(0, 12) || '000000000';
    const cleanType = String(suffixType || 'CR').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 2) || 'CR';
    const yy = String(refDate.getFullYear()).slice(-2);
    const base = `${cleanPrefix}${cleanNuit}${cleanType}${yy}`;

    let maxSeq = 0;
    for (const ref of existingRefs || []) {
        const s = String(ref || '');
        if (s.startsWith(base)) {
            const tail = s.slice(base.length);
            const num = parseInt(tail, 10);
            if (!Number.isNaN(num) && num > maxSeq) {
                maxSeq = num;
            }
        }
    }
    return `${base}${String(maxSeq + 1).padStart(3, '0')}`;
}

function validateGatewayUrl(rawUrl, label) {
    if (!rawUrl || !String(rawUrl).trim()) {
        throw new Error(`${label} não configurado na instituição.`);
    }
    let parsed;
    try {
        parsed = new URL(String(rawUrl).trim());
    } catch {
        throw new Error(`${label} inválido.`);
    }
    if (!['https:', 'http:'].includes(parsed.protocol)) {
        throw new Error(`${label} deve usar HTTP ou HTTPS.`);
    }
    const host = parsed.hostname.toLowerCase();
    if (
        host === '169.254.169.254' ||
        host === 'metadata.google.internal' ||
        host === '0.0.0.0'
    ) {
        throw new Error(`${label} aponta para um endereço não permitido.`);
    }
    return parsed.toString();
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { ...options, signal: controller.signal });
        const text = await res.text();
        let data = null;
        try {
            data = text ? JSON.parse(text) : null;
        } catch {
            data = { rawText: text };
        }
        return { res, data };
    } finally {
        clearTimeout(timer);
    }
}

export async function authenticate(config = {}) {
    const mode = config.mode === 'production' ? 'production' : 'sandbox';
    if (mode === 'sandbox') {
        return {
            mode: 'sandbox',
            accessToken: 'sandbox-esistafe-bearer-token',
            headerValue: 'Bearer sandbox-esistafe-bearer-token'
        };
    }

    const authUrl = validateGatewayUrl(config.authUrl || process.env.ESISTAFE_AUTH_URL, 'URL de Autenticação API Gateway');
    const authKey = String(config.authKey || '').trim();
    if (!authKey) {
        throw new Error('Chave Basic Auth (authKey) do e-SISTAFE não configurada.');
    }

    const timeoutMs = Number(config.timeoutMs) > 0 ? Number(config.timeoutMs) : DEFAULT_TIMEOUT_MS;
    const { res, data } = await fetchJsonWithTimeout(authUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Basic ${authKey}`
        },
        body: authKey
    }, timeoutMs);

    if (!res.ok) {
        throw new Error(`Falha na autenticação e-SISTAFE API Gateway (HTTP ${res.status}).`);
    }

    const authHeader = res.headers.get('authorization') || res.headers.get('Authorization') || data?.access_token || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : String(authHeader).trim();
    if (!token) {
        throw new Error('API Gateway e-SISTAFE não devolveu token Bearer de autorização.');
    }

    return {
        mode: 'production',
        accessToken: token,
        headerValue: `Bearer ${token}`
    };
}

export async function submitFixationRequest(config = {}, { transactionCode, payload = [] } = {}) {
    const mode = config.mode === 'production' ? 'production' : 'sandbox';
    const txCode = String(transactionCode || config.transactionCode || '001').trim();
    if (!Array.isArray(payload) || payload.length === 0) {
        throw new Error('Payload de fixação e-SISTAFE deve conter pelo menos 1 item.');
    }

    const normalizedPayload = payload.map((item) => {
        const entry = {
            deductionCode: String(item.deductionCode || config.deductionCode || process.env.ESISTAFE_DEFAULT_DEDUCTION_CODE || '527'),
            organicCode: String(item.organicCode || ''),
            startDate: formatMonthYear(item.startDate),
            endDate: formatMonthYear(item.endDate),
            bankReference: String(item.bankReference || '').trim(),
            operatingType: String(item.operatingType || 'C').toUpperCase(),
            discountValue: String(Number(item.discountValue).toFixed(2))
        };
        if (item.token) {
            entry.token = String(item.token).trim();
        } else {
            entry.employeeNuit = String(item.employeeNuit || '').trim();
        }
        return entry;
    });

    const gatewayPayload = {
        transactionCode: txCode,
        payload: normalizedPayload
    };

    if (mode === 'sandbox') {
        const businessCode = `ESF${Date.now()}${Math.floor(100 + Math.random() * 900)}`;
        return {
            mode: 'sandbox',
            requestPayload: gatewayPayload,
            businessCode,
            statusCode: '200',
            transactionCode: txCode,
            payload: normalizedPayload,
            raw: {
                success: {
                    content: {
                        transactionCode: txCode,
                        businessCode,
                        statusCode: '200',
                        payload: normalizedPayload
                    }
                }
            }
        };
    }

    const requestUrl = validateGatewayUrl(config.requestUrl || process.env.ESISTAFE_REQUEST_URL, 'URL de Envio de Fixação API Gateway');
    const auth = await authenticate(config);
    const timeoutMs = Number(config.timeoutMs) > 0 ? Number(config.timeoutMs) : DEFAULT_TIMEOUT_MS;

    const { res, data } = await fetchJsonWithTimeout(requestUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: auth.headerValue
        },
        body: JSON.stringify(gatewayPayload)
    }, timeoutMs);

    if (!res.ok) {
        const msg = data?.message || data?.error || `HTTP ${res.status}`;
        throw new Error(`Erro ao enviar pedido ao API Gateway e-SISTAFE: ${msg}`);
    }

    const content = data?.success?.content || data?.content || data || {};
    return {
        mode: 'production',
        requestPayload: gatewayPayload,
        businessCode: String(content.businessCode || ''),
        statusCode: String(content.statusCode || res.status),
        transactionCode: String(content.transactionCode || txCode),
        payload: Array.isArray(content.payload) ? content.payload : normalizedPayload,
        raw: data
    };
}

export async function queryFixationResponses(config = {}, { transactionCode, businessCodes = [], requestDocs = [] } = {}) {
    const mode = config.mode === 'production' ? 'production' : 'sandbox';
    const txCode = String(transactionCode || config.transactionCode || '001').trim();
    const cleanCodes = (businessCodes || []).map((c) => String(c || '').trim()).filter(Boolean);

    if (cleanCodes.length === 0) {
        return { mode, results: [], raw: null };
    }

    const queryBody = {
        transactionCode: txCode,
        businessCodes: cleanCodes
    };

    if (mode === 'sandbox') {
        const docsByCode = new Map(
            (requestDocs || []).map((d) => [String(d.businessCode || ''), d])
        );
        const results = cleanCodes.map((code) => {
            const doc = docsByCode.get(code);
            const simulateErr = doc?.remarks && String(doc.remarks).includes('[SIMULATE_ERROR]');
            return {
                businessCode: code,
                fixationStatus: simulateErr ? '402' : '100',
                statusCode: simulateErr ? '402' : '100',
                reason: simulateErr
                    ? 'Margem salarial insuficiente ou NUIT não elegível (simulação).'
                    : null
            };
        });
        return {
            mode: 'sandbox',
            results,
            raw: { success: { content: { transactionCode: txCode, businessCodes: results } } }
        };
    }

    const responseUrl = validateGatewayUrl(config.responseUrl || process.env.ESISTAFE_RESPONSE_URL, 'URL de Resposta API Gateway');
    const auth = await authenticate(config);
    const timeoutMs = Number(config.timeoutMs) > 0 ? Number(config.timeoutMs) : DEFAULT_TIMEOUT_MS;

    const { res, data } = await fetchJsonWithTimeout(responseUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: auth.headerValue
        },
        body: JSON.stringify(queryBody)
    }, timeoutMs);

    if (!res.ok) {
        const msg = data?.message || data?.error || `HTTP ${res.status}`;
        throw new Error(`Erro ao consultar estado no API Gateway e-SISTAFE: ${msg}`);
    }

    const rawItems =
        data?.success?.content?.businessCodes ||
        data?.content?.businessCodes ||
        data?.businessCodes ||
        (Array.isArray(data) ? data : []);

    const results = (Array.isArray(rawItems) ? rawItems : []).map((item) => ({
        businessCode: String(item.businessCode || item.code || ''),
        fixationStatus: item.fixationStatus != null
            ? String(item.fixationStatus)
            : (item.statusCode != null ? String(item.statusCode) : null),
        statusCode: item.statusCode != null ? String(item.statusCode) : '',
        reason: item.reason || item.message || null
    })).filter((r) => r.businessCode);

    return { mode: 'production', results, raw: data };
}

function escapeCsvCell(value) {
    const str = value === undefined || value === null ? '' : String(value);
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Generates official batch export file formatted identically to Kuyakana PEDIDORT<deductionCode><YYYYMMDD>.csv
 */
export function buildBatchCsv(deductionCode = '527', records = [], date = new Date()) {
    const yyyy = String(date.getFullYear());
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const yyyymmdd = `${yyyy}${mm}${dd}`;
    const cleanDeduction = String(deductionCode || '527').trim();

    const firstLine = `${escapeCsvCell(cleanDeduction)}, ${escapeCsvCell(yyyymmdd)}`;
    const headerLine = 'NUIT,ORGANICO,REFERENCIA,VALOR,DATA_INICIO,DATA_FIM,OPERACAO,ESTADO,MOTIVO';
    const dataLines = (records || []).map((row) => [
        row.employeeNuit || '',
        row.organicCode || '',
        row.bankReference || '',
        row.discountValue != null ? Number(row.discountValue).toFixed(2) : '',
        row.startDate || '',
        row.endDate || '',
        row.operatingType || 'C',
        row.fixationStatus || '',
        row.reason || ''
    ].map(escapeCsvCell).join(','));

    return {
        filename: `PEDIDORT${cleanDeduction}${yyyymmdd}.csv`,
        content: [firstLine, headerLine, ...dataLines].join('\n')
    };
}

export async function testConnection(config = {}) {
    const mode = config.mode === 'production' ? 'production' : 'sandbox';
    if (mode === 'sandbox') {
        return {
            connected: true,
            mode: 'sandbox',
            message: 'Modo Sandbox e-SISTAFE operacional (sem chamadas externas ao CEDSIF).'
        };
    }

    const auth = await authenticate(config);
    return {
        connected: Boolean(auth?.accessToken),
        mode: 'production',
        message: 'Autenticação com a API Gateway do e-SISTAFE validada com sucesso.'
    };
}

export default {
    formatMonthYear,
    generateBankReference,
    authenticate,
    submitFixationRequest,
    queryFixationResponses,
    buildBatchCsv,
    testConnection
};
