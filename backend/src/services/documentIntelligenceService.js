import Document from '../models/Document.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';

export const REQUIRED_DOC_TYPES = [
    'identity_card',
    'identity_back',
    'nuit',
    'residence_proof',
    'income_proof',
    'selfie',
];

export const DOC_TYPE_LABELS = {
    identity_card: 'Bilhete de Identidade (Frente)',
    identity_back: 'Bilhete de Identidade (Verso)',
    bi: 'Bilhete de Identidade',
    nuit: 'NUIT',
    residence_proof: 'Comprovativo de Residência',
    proof_of_address: 'Comprovativo de Residência',
    income_proof: 'Extrato Bancário / Rendimento',
    selfie: 'Foto do Cliente (Selfie)',
    contract: 'Contrato',
    bank_statement: 'Extrato Bancário',
    other: 'Outro',
};

export const PREDEFINED_REJECTION_REASONS = [
    'Imagem desfocada',
    'Documento incompleto',
    'Documento ilegível',
    'Dados inconsistentes',
    'Documento incorrecto',
    'Documento expirado',
    'Necessidade de nova submissão',
];

export const CLIENT_NOTIFICATION_MESSAGES = {
    approved: 'Os seus documentos foram analisados e aprovados com sucesso. Pode continuar com o processo de solicitação de crédito.',
    rejected: 'O documento submetido necessita de correcção. Consulte o motivo indicado e efectue uma nova submissão.',
    needs_review: 'O seu documento encontra-se em análise adicional. Será informado assim que o processo estiver concluído.',
};

export const GLOBAL_DOC_STATES = {
    INCOMPLETE: 'Documentação incompleta',
    UNDER_ANALYSIS: 'Em análise',
    NEEDS_CORRECTION: 'Necessita de correcção',
    READY_FOR_FINAL_APPROVAL: 'Pronta para aprovação final',
    APPROVED: 'Documentação aprovada',
};

function normalizeComparable(val) {
    return String(val || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toUpperCase();
}

function tokenOverlapRatio(a, b) {
    const toTokens = (s) =>
        String(s || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z\s]/g, ' ')
            .split(/\s+/)
            .filter((t) => t.length >= 2);
    const ta = toTokens(a);
    const tb = toTokens(b);
    if (ta.length === 0 || tb.length === 0) return null;
    const setB = new Set(tb);
    const common = ta.filter((t) => setB.has(t));
    return common.length / Math.min(ta.length, tb.length);
}

/**
 * Remove PII sensível antes de gravar em logs de auditoria.
 */
export function sanitizeOcrForAudit(ocrSnapshot) {
    if (!ocrSnapshot || typeof ocrSnapshot !== 'object') return null;
    const f = ocrSnapshot.fields || {};
    return {
        success: Boolean(ocrSnapshot.success),
        engine: ocrSnapshot.engine || null,
        confidence: Number(ocrSnapshot.confidence || 0),
        qualityPassed: ocrSnapshot.qualityPassed !== false,
        qualityIssue: ocrSnapshot.qualityIssue || null,
        hasDocumentNumber: Boolean(f.documentNumber),
        hasFullName: Boolean(f.fullName),
        hasNuit: Boolean(f.nuit),
        isExpired: Boolean(f.isExpired),
        isInvalidIssueDate: Boolean(f.isInvalidIssueDate),
        warningsCount: Array.isArray(ocrSnapshot.warnings) ? ocrSnapshot.warnings.length : 0,
    };
}

/**
 * Avalia consistência cruzada entre documentos e perfil do cliente,
 * sem inventar resultados quando OCR ou comparação facial não foram executados.
 */
export function evaluateCrossDocumentConsistency({ client, latestByType }) {
    const inconsistencies = [];
    const warnings = [];

    const frontOcr = latestByType.identity_card?.ocrSnapshot || latestByType.bi?.ocrSnapshot || null;
    const backOcr = latestByType.identity_back?.ocrSnapshot || null;
    const nuitOcr = latestByType.nuit?.ocrSnapshot || null;
    const residenceOcr = latestByType.residence_proof?.ocrSnapshot || null;

    const frontFields = frontOcr?.fields || {};
    const backFields = backOcr?.fields || {};
    const nuitFields = nuitOcr?.fields || {};

    // 1) BI Frente vs Verso (quando ambos têm Nº de BI completo)
    if (frontFields.documentNumber && backFields.documentNumber) {
        if (normalizeComparable(frontFields.documentNumber) !== normalizeComparable(backFields.documentNumber)) {
            inconsistencies.push({
                code: 'bi_front_back_mismatch',
                severity: 'high',
                message: 'Inconsistência entre os dados lidos na frente e no verso do Bilhete de Identidade.',
            });
        }
    }

    // 2) BI vs Perfil do Cliente
    if (frontFields.documentNumber && client?.identityDocument) {
        if (normalizeComparable(frontFields.documentNumber) !== normalizeComparable(client.identityDocument)) {
            inconsistencies.push({
                code: 'bi_profile_mismatch',
                severity: 'high',
                message: 'O número do BI extraído não coincide com o registado no perfil do cliente.',
            });
        }
    }

    // 3) Validade do BI
    if (frontFields.isExpired || backFields.isExpired) {
        inconsistencies.push({
            code: 'bi_expired',
            severity: 'high',
            message: 'O Bilhete de Identidade encontra-se caducado/expirado.',
        });
    }

    // 4) NUIT vs Perfil (nome e número)
    if (nuitFields.nuit && client?.nuit) {
        if (normalizeComparable(nuitFields.nuit) !== normalizeComparable(client.nuit)) {
            inconsistencies.push({
                code: 'nuit_number_mismatch',
                severity: 'high',
                message: 'O número de NUIT extraído não coincide com o registado no perfil.',
            });
        }
    }
    if (nuitFields.fullName && client?.name) {
        const ratio = tokenOverlapRatio(nuitFields.fullName, client.name);
        if (ratio !== null && ratio < 0.6) {
            inconsistencies.push({
                code: 'nuit_name_mismatch',
                severity: 'high',
                message: 'O nome constante no NUIT diverge do nome registado no perfil do cliente.',
            });
        }
    }

    // 5) Comprovativo de residência incompleto
    if (residenceOcr) {
        const resText = String(residenceOcr.rawText || '').trim();
        const resFields = residenceOcr.fields || {};
        if (!residenceOcr.success || (resText.length > 0 && resText.length < 25) || (!resFields.residence && !resFields.issueLocation && resText.length < 40)) {
            inconsistencies.push({
                code: 'residence_incomplete',
                severity: 'medium',
                message: 'Comprovativo de residência com informação incompleta ou insuficiente para confirmação de morada.',
            });
        }
    }

    // 6) Falha de OCR em algum documento analisado
    for (const [docType, doc] of Object.entries(latestByType)) {
        if (doc?.ocrSnapshot && doc.ocrSnapshot.success === false) {
            warnings.push({
                code: 'ocr_failed',
                docType,
                message: `Falha na leitura automática (${DOC_TYPE_LABELS[docType] || docType}): revisão manual recomendada.`,
            });
        }
    }

    // 7) Comparação facial (BI ↔ Selfie)
    const fmStatus = client?.identityVerification?.faceMatchStatus;
    if (fmStatus === 'mismatch') {
        inconsistencies.push({
            code: 'face_mismatch',
            severity: 'high',
            message: 'A comparação facial entre a foto do BI e a Selfie indica rostos divergentes.',
        });
    } else if (fmStatus === 'no_face_id' || fmStatus === 'no_face_selfie' || fmStatus === 'error') {
        warnings.push({
            code: 'face_match_unavailable',
            message: client?.identityVerification?.faceMatchMessage || 'Comparação facial automática não concluída; confirmar visualmente.',
        });
    }

    return {
        consistent: inconsistencies.length === 0,
        inconsistencies,
        warnings,
    };
}

/**
 * Análise Global do Processo Documental de um cliente.
 */
export async function analyzeClientDocumentation(clientId) {
    const [client, allDocs] = await Promise.all([
        User.findById(clientId).select('name email phone identityDocument nuit dateOfBirth isVerified onboardingStatus identityVerification institution'),
        Document.find({ client: clientId }).sort({ createdAt: -1 }).lean(),
    ]);

    if (!client) {
        return null;
    }

    const latestByType = {};
    for (const doc of allDocs) {
        const normalizedType = doc.type === 'bi' ? 'identity_card' : doc.type === 'proof_of_address' ? 'residence_proof' : doc.type;
        if (!latestByType[normalizedType]) {
            latestByType[normalizedType] = doc;
        }
    }

    const approved = [];
    const pending = [];
    const rejected = [];
    const needsReview = [];
    const missing = [];

    for (const reqType of REQUIRED_DOC_TYPES) {
        const doc = latestByType[reqType];
        const label = DOC_TYPE_LABELS[reqType] || reqType;
        if (!doc) {
            missing.push({ type: reqType, label });
            continue;
        }
        const effectiveStatus = doc.isVerified
            ? 'approved'
            : doc.reviewStatus === 'needs_review'
            ? 'needs_review'
            : doc.rejectionReason || doc.reviewStatus === 'rejected'
            ? 'rejected'
            : 'pending';

        const summaryItem = {
            _id: doc._id,
            type: reqType,
            label,
            status: effectiveStatus,
            rejectionReason: doc.rejectionReason || null,
            systemProblem: doc.systemProblem || null,
            ocrConfidence: doc.ocrSnapshot?.confidence ?? null,
            createdAt: doc.createdAt,
        };

        if (effectiveStatus === 'approved') approved.push(summaryItem);
        else if (effectiveStatus === 'rejected') rejected.push(summaryItem);
        else if (effectiveStatus === 'needs_review') needsReview.push(summaryItem);
        else pending.push(summaryItem);
    }

    const consistency = evaluateCrossDocumentConsistency({ client, latestByType });

    let overallState = GLOBAL_DOC_STATES.UNDER_ANALYSIS;
    let recommendation = 'Analisar os documentos pendentes antes da decisão final.';

    if (rejected.length > 0 || !consistency.consistent) {
        overallState = GLOBAL_DOC_STATES.NEEDS_CORRECTION;
        recommendation = 'Existem documentos rejeitados ou inconsistências detectadas. Solicite correcção ou registe justificação manual fundamentada.';
    } else if (missing.length > 0) {
        overallState = GLOBAL_DOC_STATES.INCOMPLETE;
        recommendation = `Faltam ${missing.length} documento(s) obrigatório(s): ${missing.map((m) => m.label).join(', ')}.`;
    } else if (approved.length === REQUIRED_DOC_TYPES.length && client.isVerified) {
        overallState = GLOBAL_DOC_STATES.APPROVED;
        recommendation = 'Toda a documentação obrigatória foi aprovada e a conta do cliente está verificada.';
    } else if (approved.length === REQUIRED_DOC_TYPES.length || (pending.length === 0 && needsReview.length === 0)) {
        overallState = GLOBAL_DOC_STATES.READY_FOR_FINAL_APPROVAL;
        recommendation = 'Todos os documentos obrigatórios estão conformes. Pronto para aprovação global final pelo administrador.';
    } else {
        overallState = GLOBAL_DOC_STATES.UNDER_ANALYSIS;
        recommendation = `${pending.length + needsReview.length} documento(s) aguarda(m) validação individual ou revisão.`;
    }

    return {
        clientId: client._id,
        overallState,
        recommendation,
        summary: {
            totalRequired: REQUIRED_DOC_TYPES.length,
            submittedCount: REQUIRED_DOC_TYPES.length - missing.length,
            approvedCount: approved.length,
            pendingCount: pending.length,
            rejectedCount: rejected.length,
            needsReviewCount: needsReview.length,
            missingCount: missing.length,
        },
        approved,
        pending,
        rejected,
        needsReview,
        missing,
        consistency,
        faceMatch: client.identityVerification || null,
    };
}

/**
 * Operação idempotente e segura contra concorrência para aprovar, rejeitar
 * ou marcar para revisão adicional um documento individual.
 */
export async function processDocumentDecision({
    documentId,
    adminUser,
    institutionId,
    status,
    reason = '',
    systemProblem = '',
    notes = '',
    clientMessage = '',
    expectedVersion = undefined,
}) {
    if (!['approved', 'rejected', 'needs_review'].includes(status)) {
        return { ok: false, httpStatus: 400, message: 'Decisão inválida. Use approved, rejected ou needs_review.' };
    }

    const existing = await Document.findById(documentId).populate('client');
    if (!existing) {
        return { ok: false, httpStatus: 404, message: 'Documento não encontrado.' };
    }

    const currentInstId = (institutionId || adminUser?.institution?._id || adminUser?.institution || '').toString();
    const docInstId = (existing.institution?._id || existing.institution || existing.client?.institution || '').toString();
    if (adminUser?.role !== 'super_admin' && (!docInstId || docInstId !== currentInstId)) {
        return { ok: false, httpStatus: 403, message: 'Acesso negado a este documento.' };
    }

    // Idempotência: impedir aprovação duplicada
    if (status === 'approved' && existing.isVerified && existing.reviewStatus === 'approved') {
        return {
            ok: false,
            httpStatus: 409,
            code: 'ALREADY_APPROVED',
            message: 'Este documento já foi aprovado anteriormente.',
            data: existing,
        };
    }

    const isApproved = status === 'approved';
    const isRejected = status === 'rejected';
    const finalReason = isApproved ? null : (reason || (isRejected ? 'Documento não em conformidade' : 'Necessita de revisão adicional'));
    const finalClientMessage =
        String(clientMessage || '').trim() ||
        CLIENT_NOTIFICATION_MESSAGES[status] ||
        CLIENT_NOTIFICATION_MESSAGES.needs_review;

    const ocrSummary = sanitizeOcrForAudit(existing.ocrSnapshot);
    const analysisSummary = existing.intelligentAnalysis || null;

    const auditEntry = {
        action: `document_${status}`,
        status,
        reason: finalReason,
        systemProblem: systemProblem || null,
        notes: notes || null,
        clientMessage: finalClientMessage,
        ocrSummary,
        analysisSummary,
        adminId: adminUser?._id,
        adminName: adminUser?.name || 'Administrador',
        createdAt: new Date(),
    };

    const lockFilter = { _id: existing._id };
    if (expectedVersion !== undefined && expectedVersion !== null && Number.isFinite(Number(expectedVersion))) {
        lockFilter.version = Number(expectedVersion);
    } else {
        lockFilter.version = existing.version || 0;
    }
    if (isApproved) {
        lockFilter.isVerified = { $ne: true };
    }

    const updated = await Document.findOneAndUpdate(
        lockFilter,
        {
            $set: {
                isVerified: isApproved,
                reviewStatus: status,
                verifiedBy: adminUser?._id,
                verifiedAt: new Date(),
                rejectionReason: isRejected ? finalReason : null,
                systemProblem: systemProblem || null,
                notes: notes || null,
                clientMessage: finalClientMessage,
            },
            $push: { auditHistory: auditEntry },
            $inc: { version: 1 },
        },
        { new: true }
    ).populate('client');

    if (!updated) {
        return {
            ok: false,
            httpStatus: 409,
            code: 'CONCURRENT_MODIFICATION',
            message: 'Este documento foi atualizado simultaneamente por outro administrador. Recarregue a página.',
        };
    }

    // Sincronizar estado de identidade visual (BI ↔ Selfie) sem auto-aprovar os outros documentos
    if (updated.client?._id) {
        const isIdentityType = ['identity_card', 'identity_back', 'bi', 'selfie'].includes(String(updated.type || '').toLowerCase());
        if (isIdentityType) {
            if (isRejected) {
                await User.findByIdAndUpdate(updated.client._id, {
                    isVerified: false,
                    onboardingStatus: 'rejected',
                    'identityVerification.status': 'mismatch',
                    'identityVerification.mismatchReason': finalReason,
                    'identityVerification.verifiedBy': adminUser?._id,
                    'identityVerification.verifiedAt': new Date(),
                });
            } else if (isApproved) {
                const [latestId, latestIdBack, latestSelfie] = await Promise.all([
                    Document.findOne({ client: updated.client._id, type: { $in: ['identity_card', 'bi'] } }).sort({ createdAt: -1 }),
                    Document.findOne({ client: updated.client._id, type: 'identity_back' }).sort({ createdAt: -1 }),
                    Document.findOne({ client: updated.client._id, type: 'selfie' }).sort({ createdAt: -1 }),
                ]);
                if (latestId?.isVerified && latestIdBack?.isVerified && latestSelfie?.isVerified) {
                    await User.findByIdAndUpdate(updated.client._id, {
                        'identityVerification.status': 'matched',
                        'identityVerification.mismatchReason': null,
                        'identityVerification.verifiedBy': adminUser?._id,
                        'identityVerification.verifiedAt': new Date(),
                        'identityVerification.identityDocId': latestId._id,
                        'identityVerification.identityBackDocId': latestIdBack._id,
                        'identityVerification.selfieDocId': latestSelfie._id,
                    });
                }
            }
        }

        // Notificar o cliente com as mensagens oficiais
        const notifTitle =
            status === 'approved'
                ? 'Documento Aprovado'
                : status === 'rejected'
                ? 'Documento Necessita de Correcção'
                : 'Documento em Análise Adicional';

        await Notification.create({
            user: updated.client._id,
            institution: updated.institution,
            type: 'document_update',
            title: notifTitle,
            message: finalClientMessage,
            metadata: {
                documentId: updated._id,
                type: updated.type,
                status,
                reason: finalReason,
            },
        }).catch(() => {});
    }

    // Registo de auditoria sem exposição desnecessária de PII
    await AuditLog.create({
        user: adminUser?._id,
        institution: updated.institution,
        action: `document_${status}`,
        resource: 'Document',
        resourceId: updated._id,
        severity: isRejected ? 'medium' : 'low',
        details: {
            clientId: updated.client?._id || null,
            documentType: updated.type,
            decision: status,
            reason: finalReason,
            systemProblem: systemProblem || null,
            ocrSummary,
            version: updated.version,
        },
    }).catch(() => {});

    return {
        ok: true,
        httpStatus: 200,
        message:
            status === 'approved'
                ? 'Documento aprovado com sucesso.'
                : status === 'rejected'
                ? 'Documento rejeitado e cliente notificado.'
                : 'Documento marcado para revisão adicional.',
        data: updated,
    };
}

export default {
    REQUIRED_DOC_TYPES,
    DOC_TYPE_LABELS,
    PREDEFINED_REJECTION_REASONS,
    CLIENT_NOTIFICATION_MESSAGES,
    GLOBAL_DOC_STATES,
    sanitizeOcrForAudit,
    evaluateCrossDocumentConsistency,
    analyzeClientDocumentation,
    processDocumentDecision,
};
