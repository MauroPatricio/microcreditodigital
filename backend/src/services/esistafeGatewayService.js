import { URL } from 'url';

const DEFAULT_TIMEOUT_MS = 30000;
const VALID_OPERATING_TYPES = new Set(['C', 'U', 'D']);

/**
 * Resolves the global default deductionCode from environment variables
 * (ESISTAFE_DEDUCTION_CODE -> ESISTAFE_DEFAULT_DEDUCTION_CODE -> '527').
 */
export function getDefaultDeductionCode() {
    const fromEnv = String(
        process.env.ESISTAFE_DEDUCTION_CODE ||
        process.env.ESISTAFE_DEFAULT_DEDUCTION_CODE ||
        ''
    ).trim();
    return fromEnv || '527';
}

/**
 * Resolves effective deductionCode with precedence:
 * explicit request value -> institution config -> env variable (ESISTAFE_DEDUCTION_CODE / ESISTAFE_DEFAULT_DEDUCTION_CODE).
 */
export function resolveDeductionCode(explicitValue, config = {}) {
    const direct = explicitValue !== undefined && explicitValue !== null ? String(explicitValue).trim() : '';
    if (direct) return direct;
    const fromConfig = config?.deductionCode !== undefined && config?.deductionCode !== null
        ? String(config.deductionCode).trim()
        : '';
    if (fromConfig) return fromConfig;
    return getDefaultDeductionCode();
}

/**
 * Resolves global default transactionCode from environment variable (ESISTAFE_TRANSACTION_CODE -> '001').
 */
export function getDefaultTransactionCode() {
    return String(process.env.ESISTAFE_TRANSACTION_CODE || '').trim() || '001';
}

/**
 * Formats a Date into Kuyakana's twoDigitYearDate format: ddMMyy (6 digits).
 */
export function formatTwoDigitYearDate(date = new Date()) {
    const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yy = String(d.getFullYear()).slice(-2);
    return `${dd}${mm}${yy}`;
}

/**
 * Formats a Date or YYYY-MM / YYYY-MM-DD / MMYYYY string into MMYYYY expected by CEDSIF API Gateway / Kuyakana.
 */
export function formatMonthYear(input) {
    if (input === undefined || input === null) {
        throw new Error('Data de início/fim obrigatória no formato MMYYYY ou YYYY-MM.');
    }
    if (input instanceof Date) {
        if (Number.isNaN(input.getTime())) {
            throw new Error('Data inválida para formato MMYYYY.');
        }
        const mm = String(input.getMonth() + 1).padStart(2, '0');
        const yyyy = String(input.getFullYear());
        return `${mm}${yyyy}`;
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
 * Computes default Kuyakana fixation period for a credit request:
 * startDate = next month N+1 (MMYYYY), endDate = N + installments (MMYYYY),
 * handling 12-month year rollover cleanly (e.g., month 12 + 6 months => 01(Y+1) to 06(Y+1)).
 */
export function computeDefaultFixationPeriod(installments = 1, refDate = new Date()) {
    const base = refDate instanceof Date && !Number.isNaN(refDate.getTime()) ? refDate : new Date();
    const count = Math.max(1, parseInt(installments, 10) || 1);
    const startTotalMonths = base.getFullYear() * 12 + base.getMonth() + 1;
    const endTotalMonths = startTotalMonths + count - 1;
    const toMMYYYY = (total) => {
        const year = Math.floor(total / 12);
        const month = (total % 12) + 1;
        return `${String(month).padStart(2, '0')}${year}`;
    };
    return {
        startDate: toMMYYYY(startTotalMonths),
        endDate: toMMYYYY(endTotalMonths)
    };
}

/**
 * Formats discountValue as numeric string matching Kuyakana's wire format.
 */
export function formatDiscountValue(value) {
    if (value === undefined || value === null || String(value).trim() === '') {
        throw new Error('O valor mensal de desconto (discountValue) é obrigatório.');
    }
    const raw = String(value).trim();
    const num = Number(raw);
    if (Number.isNaN(num) || num <= 0) {
        throw new Error('O valor mensal de desconto (discountValue) deve ser superior a 0.');
    }
    if (typeof value === 'string' && /^\d+(?:\.\d{1,2})?$/.test(raw)) {
        return raw;
    }
    const rounded = Math.round((num + Number.EPSILON) * 100) / 100;
    return String(rounded);
}

/**
 * Generates sequential Kuyakana-compatible bankReference:
 * PREFIX(3..6) + NUIT(9) + TYPE(CR|CA) + ddMMyy(6) + SEQ(001..999).
 * Matches Kuyakana: "KYK" + nuit + "CR" + twoDigitYearDate(new Date()) + "001"
 */
export function generateBankReference(prefix = 'MCR', employeeNuit = '', existingRefs = [], suffixType = 'CR', refDate = new Date()) {
    const cleanPrefix = String(prefix || 'MCR').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'MCR';
    const cleanNuit = String(employeeNuit || '').replace(/\D/g, '').slice(0, 12) || '000000000';
    const cleanType = String(suffixType || 'CR').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 2) || 'CR';
    const ddMMyy = formatTwoDigitYearDate(refDate);
    const base = `${cleanPrefix}${cleanNuit}${cleanType}${ddMMyy}`;

    return resolveNextBankReference(`${base}001`, existingRefs);
}

/**
 * Generates Kuyakana Token-mode bankReference:
 * PREFIX + rawReference + endDate(MMYYYY) + deductionCode.
 * Matches Kuyakana TokenRequestComponent: 'KYK' + bankReference + formatDate(endDate) + deductionCode
 */
export function generateTokenBankReference(prefix = 'MCR', rawReference = '', endDate = '', deductionCode) {
    const cleanPrefix = String(prefix || 'MCR').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'MCR';
    const cleanRef = String(rawReference || '').trim();
    if (!cleanRef) {
        throw new Error('Referência bancária obrigatória para fixação por token.');
    }
    const formattedEnd = formatMonthYear(endDate);
    const cleanDeduction = resolveDeductionCode(deductionCode);
    return `${cleanPrefix}${cleanRef}${formattedEnd}${cleanDeduction}`;
}

/**
 * Exact equivalent of Kuyakana CreditRequestQueryServiceImpl.findCreditNewBankReference(String bankReference).
 * If candidate bankReference already exists, increments its last 3 numeric digits until unique.
 */
export function resolveNextBankReference(bankReference, existingRefs = []) {
    const initial = String(bankReference || '').trim();
    if (initial.length < 3) {
        throw new Error('Referência Bancária Inválida.');
    }

    const existingSet = new Set((existingRefs || []).map((r) => String(r || '').trim()).filter(Boolean));
    if (!existingSet.has(initial)) {
        return initial;
    }

    let candidate = initial;
    const prefixPart = candidate.slice(0, -3);
    const tailPart = candidate.slice(-3);
    let seq = /^\d{3}$/.test(tailPart) ? parseInt(tailPart, 10) : 0;

    let guard = 0;
    while (existingSet.has(candidate) && guard < 999) {
        seq += 1;
        const nextLast3 = String(seq).padStart(3, '0');
        candidate = `${prefixPart}${nextLast3}`;
        guard += 1;
    }
    return candidate;
}

/**
 * Builds an exact Kuyakana FixationRequestPayloadModel (NUIT mode):
 * { bankReference, startDate, endDate, employeeNuit, organicCode, discountValue, operatingType, deductionCode }
 * Does NOT include 'token'.
 */
export function buildNuitFixationItemPayload(item = {}, config = {}) {
    const operatingType = String(item.operatingType || 'C').trim().toUpperCase();
    if (!VALID_OPERATING_TYPES.has(operatingType)) {
        throw new Error(`Tipo de operação inválido ("${operatingType}"). Utilize C, U ou D.`);
    }

    const employeeNuit = String(item.employeeNuit || item.nuit || '').trim();
    if (!/^\d{9}$/.test(employeeNuit)) {
        throw new Error('O NUIT do funcionário público (employeeNuit) deve conter exactamente 9 dígitos.');
    }

    const organicCode = String(item.organicCode || '').trim();
    if (!organicCode) {
        throw new Error('O código orgânico (organicCode) é obrigatório para fixação por NUIT.');
    }

    const bankReference = String(item.bankReference || '').trim();
    if (!bankReference) {
        throw new Error('A referência bancária (bankReference) é obrigatória.');
    }

    const deductionCode = resolveDeductionCode(item.deductionCode, config);

    return {
        bankReference,
        deductionCode,
        discountValue: formatDiscountValue(item.discountValue),
        employeeNuit,
        organicCode,
        endDate: formatMonthYear(item.endDate),
        operatingType,
        startDate: formatMonthYear(item.startDate)
    };
}

/**
 * Builds an exact Kuyakana FixationRequestPayloadByTokenModel (Token mode):
 * { deductionCode, token, startDate, endDate, bankReference, operatingType, discountValue }
 * Strictly omits 'employeeNuit' and 'organicCode', matching Kuyakana's token-fixation-request.model.ts.
 */
export function buildTokenFixationItemPayload(item = {}, config = {}) {
    const operatingType = String(item.operatingType || 'C').trim().toUpperCase();
    if (!VALID_OPERATING_TYPES.has(operatingType)) {
        throw new Error(`Tipo de operação inválido ("${operatingType}"). Utilize C, U ou D.`);
    }

    const token = String(item.token || item.employeeToken || '').trim();
    if (!token) {
        throw new Error('O token de autorização (token) é obrigatório para fixação por token.');
    }

    const bankReference = String(item.bankReference || '').trim();
    if (!bankReference) {
        throw new Error('A referência bancária (bankReference) é obrigatória.');
    }

    const deductionCode = resolveDeductionCode(item.deductionCode, config);

    return {
        deductionCode,
        token,
        startDate: formatMonthYear(item.startDate),
        endDate: formatMonthYear(item.endDate),
        bankReference,
        operatingType,
        discountValue: formatDiscountValue(item.discountValue)
    };
}

/**
 * Builds exact Kuyakana ApiGatewayRequestPayload:
 * { transactionCode: "001", payload: [ FixationRequestPayloadModel | FixationRequestPayloadByTokenModel ] }
 */
export function buildApiGatewayRequestPayload({ transactionCode, payload = [] } = {}, config = {}) {
    const txCode = String(transactionCode || config.transactionCode || '001').trim() || '001';
    if (!Array.isArray(payload) || payload.length === 0) {
        throw new Error('Payload de fixação e-SISTAFE deve conter pelo menos 1 item.');
    }

    const normalizedPayload = payload.map((item) => {
        const hasToken = Boolean(item && String(item.token || item.employeeToken || '').trim());
        return hasToken
            ? buildTokenFixationItemPayload(item, config)
            : buildNuitFixationItemPayload(item, config);
    });

    return {
        transactionCode: txCode,
        payload: normalizedPayload
    };
}

/**
 * Builds exact Kuyakana ApiGatewayResponsePayload:
 * { transactionCode: "001", businessCodes: ["..."] }
 */
export function buildApiGatewayResponsePayload({ transactionCode, businessCodes = [] } = {}, config = {}) {
    const txCode = String(transactionCode || config.transactionCode || '001').trim() || '001';
    const cleanCodes = (Array.isArray(businessCodes) ? businessCodes : [])
        .map((c) => String(c || '').trim())
        .filter(Boolean);

    return {
        transactionCode: txCode,
        businessCodes: cleanCodes
    };
}

/**
 * Parses CEDSIF API Gateway /request response matching Kuyakana:
 * { success: { content: { transactionCode, businessCode, statusCode, payload: [...] } } }
 */
export function parseApiGatewayRequestResponse(data, fallback = {}) {
    const content = data?.success?.content || data?.content || data || {};
    return {
        transactionCode: String(content.transactionCode || fallback.transactionCode || '001'),
        businessCode: String(content.businessCode || ''),
        statusCode: String(content.statusCode || fallback.statusCode || '200'),
        payload: Array.isArray(content.payload) ? content.payload : (fallback.payload || [])
    };
}

/**
 * Parses CEDSIF API Gateway /response matching Kuyakana PublicEmployeeServiceImpl.apiGatewayResponse():
 * Expected CEDSIF format:
 *   {
 *     "success": {
 *       "content": [
 *         {
 *           "businessCode": "94d1eff8-a1ee-4d8b-a2e6-880ee0fd2ee3",
 *           "transactionCode": "001",
 *           "statusCode": "00",
 *           "payload": [
 *             {
 *               "reason": "",
 *               "deductionCode": "527",
 *               "bankReference": "KYK10379120CT021226001",
 *               "endDate": "012027",
 *               "employeeNuit": "100379120",
 *               "discountValue": "200",
 *               "organicCode": "27A001141",
 *               "startDate": "012027",
 *               "operatingType": "C",
 *               "status": "100"
 *             }
 *           ]
 *         }
 *       ]
 *     }
 *   }
 *
 * Strictly follows Kuyakana rule: only when statusCode === "00" and payload[0] is present
 * is fixationStatus populated from payload[0].status (where "100" = Desconto Fixado com Sucesso).
 */
export function parseApiGatewayStatusResponse(data) {
    const contentNode = data?.success?.content ?? data?.content;

    if (!Array.isArray(contentNode)) {
        return [];
    }

    return contentNode
        .map((contentItem) => {
            if (!contentItem || typeof contentItem !== 'object') return null;
            const businessCode = String(contentItem.businessCode || '').trim();
            if (!businessCode) return null;

            const statusCode = contentItem.statusCode != null ? String(contentItem.statusCode).trim() : '';
            const transactionCode = contentItem.transactionCode != null ? String(contentItem.transactionCode).trim() : '';

            // Kuyakana rule: only when statusCode === "00" and payload[0] exists has CEDSIF finished processing
            if (statusCode === '00' && Array.isArray(contentItem.payload) && contentItem.payload.length > 0) {
                const first = contentItem.payload[0] || {};
                const rawStatus = first.status != null ? String(first.status).trim() : '';
                const rawReason = first.reason != null ? String(first.reason).trim() : '';
                return {
                    businessCode,
                    transactionCode,
                    statusCode,
                    fixationStatus: rawStatus || null,
                    reason: rawReason || null,
                    payloadItem: first
                };
            }

            return {
                businessCode,
                transactionCode,
                statusCode,
                fixationStatus: null,
                reason: null,
                payloadItem: null
            };
        })
        .filter(Boolean);
}

/**
 * Serializes a DiscountFixationRequest document into Kuyakana's RequestEntity DTO shape.
 */
export function serializeKuyakanaRequestEntity(doc) {
    if (!doc) return null;
    const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
    return {
        id: String(obj._id),
        _id: obj._id,
        creditRequestId: obj.credit ? String(obj.credit._id || obj.credit) : null,
        capitalSubscriptionId: null,
        businessCode: obj.businessCode || '',
        transactionCode: obj.transactionCode || '001',
        startDate: obj.startDate || '',
        endDate: obj.endDate || '',
        bankReference: obj.bankReference || '',
        discountValue: obj.discountValue != null ? String(obj.discountValue) : '',
        operatingType: obj.operatingType || 'C',
        deductionCode: resolveDeductionCode(obj.deductionCode),
        statusCode: obj.statusCode || '',
        fixationStatus: obj.fixationStatus ?? null,
        reason: obj.reason ?? null,
        remarks: obj.remarks || '',
        discountFixationReprocessed: Boolean(obj.reprocessed),
        parentId: obj.parentRequest ? String(obj.parentRequest._id || obj.parentRequest) : null,
        status: obj.recordStatus || 'ACTIVE',
        creationTime: obj.createdAt || null,
        updateTime: obj.updatedAt || null
    };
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

function extractGatewayErrorMessage(data, status) {
    const rawError = data?.error;
    const nestedMsg =
        (typeof rawError === 'object' && rawError !== null ? rawError.message : null) ||
        (typeof rawError === 'string' ? rawError : null) ||
        data?.message ||
        data?.rawText;
    const clean = nestedMsg ? String(nestedMsg).trim() : '';
    return clean ? `${clean} (HTTP ${status})` : `HTTP ${status}`;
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
    const authUrl = validateGatewayUrl(config.authUrl || process.env.ESISTAFE_AUTH_URL, 'URL de Autenticação API Gateway (ESISTAFE_AUTH_URL)');
    const rawAuthKey = String(config.authKey || process.env.ESISTAFE_AUTH_KEY || '').trim();
    const authKey = rawAuthKey.replace(/^Basic\s+/i, '').trim();
    if (!authKey) {
        throw new Error('Chave Basic Auth (authKey / ESISTAFE_AUTH_KEY) do e-SISTAFE não configurada.');
    }

    const timeoutMs = Number(config.timeoutMs) > 0 ? Number(config.timeoutMs) : DEFAULT_TIMEOUT_MS;
    const { res, data } = await fetchJsonWithTimeout(authUrl, {
        method: 'POST',
        headers: {
            Authorization: `Basic ${authKey}`
        }
    }, timeoutMs);

    if (!res.ok) {
        const detail = extractGatewayErrorMessage(data, res.status);
        throw new Error(`Falha na autenticação e-SISTAFE API Gateway: ${detail}.`);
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

/**
 * Sends ApiGatewayRequestPayload to CEDSIF API Gateway /request (ESISTAFE_REQUEST_URL),
 * matching ApiGatewayServiceImpl.requestToApiGateway. No mocks — always performs real HTTP call.
 */
export async function submitFixationRequest(config = {}, { transactionCode, payload = [] } = {}) {
    const gatewayPayload = buildApiGatewayRequestPayload({ transactionCode, payload }, config);

    const requestUrl = validateGatewayUrl(
        config.requestUrl || process.env.ESISTAFE_REQUEST_URL,
        'URL de Envio de Fixação API Gateway (ESISTAFE_REQUEST_URL)'
    );
    console.log(`[e-SISTAFE /request] URL: ${requestUrl} | Payload:`, JSON.stringify(gatewayPayload));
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
        const msg = extractGatewayErrorMessage(data, res.status);
        throw new Error(`Erro ao enviar pedido ao API Gateway e-SISTAFE: ${msg}`);
    }

    const parsed = parseApiGatewayRequestResponse(data, {
        transactionCode: gatewayPayload.transactionCode,
        statusCode: String(res.status),
        payload: gatewayPayload.payload
    });

    if (!parsed.businessCode) {
        throw new Error('API Gateway e-SISTAFE não devolveu businessCode válido na resposta do pedido de fixação.');
    }

    return {
        mode: 'production',
        requestPayload: gatewayPayload,
        businessCode: parsed.businessCode,
        statusCode: parsed.statusCode,
        transactionCode: parsed.transactionCode,
        payload: parsed.payload,
        raw: data
    };
}

/**
 * Queries CEDSIF API Gateway /response (ESISTAFE_RESPONSE_URL) with ApiGatewayResponsePayload,
 * matching ApiGatewayServiceImpl.responseFromApiGateway & PublicEmployeeServiceImpl.apiGatewayResponse.
 * No mocks — always performs real HTTP call.
 */
export async function queryFixationResponses(config = {}, { transactionCode, businessCodes = [] } = {}) {
    const queryBody = buildApiGatewayResponsePayload({ transactionCode, businessCodes }, config);

    if (queryBody.businessCodes.length === 0) {
        return { mode: 'production', requestPayload: queryBody, results: [], raw: { success: { content: [] } } };
    }

    const responseUrl = validateGatewayUrl(
        config.responseUrl || process.env.ESISTAFE_RESPONSE_URL,
        'URL de Resposta API Gateway (ESISTAFE_RESPONSE_URL)'
    );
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
        const msg = extractGatewayErrorMessage(data, res.status);
        throw new Error(`Erro ao consultar estado no API Gateway e-SISTAFE: ${msg}`);
    }

    return {
        mode: 'production',
        requestPayload: queryBody,
        results: parseApiGatewayStatusResponse(data),
        raw: data
    };
}

function escapeCsvCell(value) {
    const str = value === undefined || value === null ? '' : String(value);
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Generates official batch export file formatted identically to Kuyakana FicheirosDeDescontoDeCreditoComponent:
 * Filename: PEDIDORT<deductionCode><YYYYMMDDHHmmss>.csv
 * Line 1: "<deductionCode>", "<YYYYMMDDHHmmss>"
 * Line 2: NUIT,ORGANICO,REFERENCIA,VALOR,DATA_INICIO,DATA_FIM,OPERACAO,ESTADO,MOTIVO
 */
export function buildBatchCsv(deductionCode, records = [], date = new Date()) {
    const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const yyyy = String(d.getFullYear());
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    const timestamp = `${yyyy}${mm}${dd}${hh}${mi}${ss}`;
    const cleanDeduction = resolveDeductionCode(deductionCode);

    const firstLine = `${escapeCsvCell(cleanDeduction)}, ${escapeCsvCell(timestamp)}`;
    const headerLine = 'NUIT,ORGANICO,REFERENCIA,VALOR,DATA_INICIO,DATA_FIM,OPERACAO,ESTADO,MOTIVO';
    const dataLines = (records || []).map((row) => [
        row.employeeNuit || '',
        row.organicCode || '',
        row.bankReference || '',
        row.discountValue != null && Number(row.discountValue) > 0
            ? formatDiscountValue(row.discountValue)
            : (row.discountValue != null ? String(row.discountValue) : ''),
        row.startDate || '',
        row.endDate || '',
        row.operatingType || 'C',
        row.fixationStatus || '',
        row.reason || ''
    ].map(escapeCsvCell).join(','));

    return {
        filename: `PEDIDORT${cleanDeduction}${timestamp}.csv`,
        content: [firstLine, headerLine, ...dataLines].join('\n')
    };
}

export async function testConnection(config = {}) {
    const auth = await authenticate(config);
    return {
        connected: Boolean(auth?.accessToken),
        mode: 'production',
        message: 'Autenticação com a API Gateway do e-SISTAFE validada com sucesso.'
    };
}

export default {
    getDefaultDeductionCode,
    resolveDeductionCode,
    getDefaultTransactionCode,
    formatTwoDigitYearDate,
    formatMonthYear,
    computeDefaultFixationPeriod,
    formatDiscountValue,
    generateBankReference,
    generateTokenBankReference,
    resolveNextBankReference,
    buildNuitFixationItemPayload,
    buildTokenFixationItemPayload,
    buildApiGatewayRequestPayload,
    buildApiGatewayResponsePayload,
    parseApiGatewayRequestResponse,
    parseApiGatewayStatusResponse,
    serializeKuyakanaRequestEntity,
    authenticate,
    submitFixationRequest,
    queryFixationResponses,
    buildBatchCsv,
    testConnection
};
