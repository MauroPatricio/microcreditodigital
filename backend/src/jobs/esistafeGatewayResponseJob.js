import cron from 'node-cron';
import Institution from '../models/Institution.js';
import DiscountFixationRequest from '../models/DiscountFixationRequest.js';
import {
    getDefaultTransactionCode,
    queryFixationResponses
} from '../services/esistafeGatewayService.js';

let isRunning = false;
let scheduledTask = null;

/**
 * Equivalent to Kuyakana's PublicEmployeeServiceImpl.apiGatewayResponse()
 * (@Scheduled(cron = "0 0/5 * * * ?")):
 * Polls the real CEDSIF API Gateway (ESISTAFE_RESPONSE_URL) for all active pending
 * DiscountFixationRequest records (fixationStatus === null) and updates the request record
 * when the gateway responds with statusCode === "00" and payload[0].status (only "100" means fixed).
 *
 * @param {Object} [options]
 * @param {string|null} [options.institutionId] Restrict polling to a single institution
 * @param {boolean} [options.fromCron=false] True when triggered automatically by node-cron
 * @param {number} [options.limit=100] Max pending requests processed per run
 */
export async function apiGatewayResponse({
    institutionId = null,
    fromCron = false,
    limit = 100
} = {}) {
    if (isRunning) {
        console.warn('[EsistafeGatewayResponseJob] Execução anterior ainda em curso; ciclo ignorado.');
        return {
            skippedOverlap: true,
            processed: 0,
            updatedCount: 0,
            fixedCount: 0,
            skippedCount: 0,
            errorCount: 0,
            results: []
        };
    }

    isRunning = true;
    const summary = {
        skippedOverlap: false,
        processed: 0,
        updatedCount: 0,
        fixedCount: 0,
        skippedCount: 0,
        errorCount: 0,
        results: []
    };

    try {
        const filter = {
            recordStatus: { $ne: 'INACTIVE' },
            fixationStatus: null,
            businessCode: { $nin: [null, ''] }
        };
        if (institutionId) {
            filter.institution = institutionId;
        }

        const pendingRequests = await DiscountFixationRequest.find(filter)
            .sort({ createdAt: 1 })
            .limit(Math.max(1, Number(limit) || 100));

        if (!pendingRequests || pendingRequests.length === 0) {
            if (!fromCron) {
                console.log('[EsistafeGatewayResponseJob] Não foi encontrada nenhuma solicitação de fixação de desconto pendente.');
            }
            return summary;
        }

        // Group pending requests by institution so each tenant uses its own e-SISTAFE config with .env fallbacks
        const byInstitution = new Map();
        for (const reqDoc of pendingRequests) {
            const instKey = String(reqDoc.institution);
            if (!byInstitution.has(instKey)) {
                byInstitution.set(instKey, []);
            }
            byInstitution.get(instKey).push(reqDoc);
        }

        for (const [instKey, docs] of byInstitution.entries()) {
            const institution = await Institution.findById(instKey).select('+settings.esistafeConfig.authKey');
            const cfg = institution?.settings?.esistafeConfig || {};

            const effectiveConfig = {
                mode: 'production',
                transactionCode: cfg.transactionCode || getDefaultTransactionCode(),
                authUrl: String(cfg.authUrl || process.env.ESISTAFE_AUTH_URL || '').trim(),
                requestUrl: String(cfg.requestUrl || process.env.ESISTAFE_REQUEST_URL || '').trim(),
                responseUrl: String(cfg.responseUrl || process.env.ESISTAFE_RESPONSE_URL || '').trim(),
                authKey: String(cfg.authKey || process.env.ESISTAFE_AUTH_KEY || '').trim(),
                timeoutMs: Number(cfg.timeoutMs) || 30000
            };

            const hasGatewayCredentials = Boolean(
                effectiveConfig.authUrl &&
                effectiveConfig.responseUrl &&
                effectiveConfig.authKey
            );

            if (!hasGatewayCredentials) {
                summary.skippedCount += docs.length;
                if (fromCron) {
                    console.warn(
                        `[EsistafeGatewayResponseJob] Instituição ${instKey}: credenciais do API Gateway (ESISTAFE_AUTH_URL, ESISTAFE_RESPONSE_URL, ESISTAFE_AUTH_KEY) não configuradas; ${docs.length} pedido(s) ignorado(s).`
                    );
                    continue;
                }
                throw new Error(
                    'Credenciais do API Gateway e-SISTAFE não configuradas (ESISTAFE_AUTH_URL, ESISTAFE_RESPONSE_URL e ESISTAFE_AUTH_KEY).'
                );
            }

            // Matches Kuyakana: query each pending businessCode individually so one failure does not abort others
            for (const requestEntity of docs) {
                summary.processed += 1;
                const txCode = String(
                    requestEntity.transactionCode || effectiveConfig.transactionCode || getDefaultTransactionCode()
                ).trim();

                try {
                    const gatewayResp = await queryFixationResponses(effectiveConfig, {
                        transactionCode: txCode,
                        businessCodes: [requestEntity.businessCode]
                    });

                    const matched = (gatewayResp.results || []).find(
                        (item) => item.businessCode === requestEntity.businessCode
                    );

                    // Regra Kuyakana / CEDSIF:
                    // Só actualiza quando o API Gateway devolve statusCode === "00" e payload[0].status preenchido.
                    // Apenas fixationStatus === "100" indica Desconto Fixado com Sucesso.
                    if (
                        matched &&
                        matched.statusCode === '00' &&
                        matched.fixationStatus &&
                        (matched.statusCode !== requestEntity.statusCode ||
                            matched.fixationStatus !== requestEntity.fixationStatus)
                    ) {
                        requestEntity.statusCode = matched.statusCode;
                        requestEntity.fixationStatus = matched.fixationStatus;
                        requestEntity.reason = matched.reason || null;
                        requestEntity.lastSyncedAt = new Date();
                        requestEntity.rawResponsePayload = gatewayResp.raw;

                        if (matched.payloadItem) {
                            if (!requestEntity.employeeNuit && matched.payloadItem.employeeNuit) {
                                requestEntity.employeeNuit = String(matched.payloadItem.employeeNuit).trim();
                            }
                            if (!requestEntity.organicCode && matched.payloadItem.organicCode) {
                                requestEntity.organicCode = String(matched.payloadItem.organicCode).trim();
                            }
                        }

                        await requestEntity.save();

                        const isFixed = matched.fixationStatus === '100';
                        summary.updatedCount += 1;
                        if (isFixed) {
                            summary.fixedCount += 1;
                        }

                        summary.results.push({
                            id: String(requestEntity._id),
                            businessCode: requestEntity.businessCode,
                            transactionCode: matched.transactionCode || txCode,
                            statusCode: matched.statusCode,
                            fixationStatus: matched.fixationStatus,
                            fixed: isFixed,
                            reason: matched.reason || null,
                            updated: true
                        });
                    } else {
                        summary.results.push({
                            id: String(requestEntity._id),
                            businessCode: requestEntity.businessCode,
                            transactionCode: matched?.transactionCode || txCode,
                            statusCode: matched?.statusCode || requestEntity.statusCode || '',
                            fixationStatus: null,
                            fixed: false,
                            reason: matched?.reason || null,
                            updated: false
                        });
                    }
                } catch (err) {
                    summary.errorCount += 1;
                    console.error(
                        `[EsistafeGatewayResponseJob] Erro ao consultar resposta para businessCode=${requestEntity.businessCode}:`,
                        err.message
                    );
                }
            }
        }

        if (summary.updatedCount > 0 || summary.errorCount > 0) {
            console.log(
                `[EsistafeGatewayResponseJob] Ciclo concluído: ${summary.processed} verificado(s), ${summary.updatedCount} actualizado(s) (${summary.fixedCount} fixado(s) com 100), ${summary.errorCount} erro(s).`
            );
        }

        return summary;
    } finally {
        isRunning = false;
    }
}

/**
 * Starts the recurring e-SISTAFE API Gateway response polling task.
 * Default schedule: every 5 minutes ('*\/5 * * * *'), matching Kuyakana's @Scheduled(cron = "0 0/5 * * * ?").
 * Parametrizable via ESISTAFE_SYNC_ENABLED ('true'|'false') and ESISTAFE_SYNC_CRON.
 */
export function startEsistafeGatewayResponseJob() {
    if (String(process.env.ESISTAFE_SYNC_ENABLED || 'true').trim().toLowerCase() === 'false') {
        console.log('[EsistafeGatewayResponseJob] Agendamento desactivado via ESISTAFE_SYNC_ENABLED=false.');
        return null;
    }

    if (scheduledTask) {
        return scheduledTask;
    }

    const cronExpr = String(process.env.ESISTAFE_SYNC_CRON || '*/5 * * * *').trim() || '*/5 * * * *';
    if (!cron.validate(cronExpr)) {
        console.error(`[EsistafeGatewayResponseJob] Expressão cron inválida em ESISTAFE_SYNC_CRON: "${cronExpr}". A usar "*/5 * * * *".`);
    }
    const effectiveCron = cron.validate(cronExpr) ? cronExpr : '*/5 * * * *';

    scheduledTask = cron.schedule(effectiveCron, async () => {
        try {
            await apiGatewayResponse({ fromCron: true });
        } catch (error) {
            console.error('[EsistafeGatewayResponseJob] Erro inesperado na rotina apiGatewayResponse:', error);
        }
    });

    console.log(`[EsistafeGatewayResponseJob] Task apiGatewayResponse agendada (${effectiveCron}).`);
    return scheduledTask;
}

export function stopEsistafeGatewayResponseJob() {
    if (scheduledTask) {
        scheduledTask.stop();
        scheduledTask = null;
    }
}

export default {
    apiGatewayResponse,
    startEsistafeGatewayResponseJob,
    stopEsistafeGatewayResponseJob
};
