import User from '../models/User.js';
import Document from '../models/Document.js';

const IDENTITY_FRONT_TYPES = ['identity_card', 'bi'];

function serializeDocSummary(doc) {
    if (!doc) return null;
    return {
        _id: doc._id,
        type: doc.type,
        fileName: doc.fileName,
        fileType: doc.fileType,
        isVerified: Boolean(doc.isVerified),
        rejectionReason: doc.rejectionReason || null,
        createdAt: doc.createdAt || null
    };
}

/**
 * Avalia se as fotografias do BI (frente e verso) e a foto tirada pelo cliente (Selfie)
 * estão completas, coincidem e permitem a autorização de crédito.
 *
 * Estados possíveis:
 * - 'mismatch'       -> Fotos diferentes / rejeitadas (NÃO ELEGÍVEL — bloqueio absoluto)
 * - 'missing_photos' -> Falta BI (Frente), BI (Verso) ou Selfie
 * - 'pending_review' -> Todas existem, mas ainda não foram validadas visualmente
 * - 'matched'        -> Todas conferem (Elegível)
 */
export async function evaluateClientIdentityEligibility(clientId) {
    if (!clientId) {
        return {
            eligible: false,
            status: 'missing_photos',
            code: 'IDENTITY_PHOTOS_MISSING',
            reason: 'Cliente não identificado para validação facial (BI frente/verso ↔ Selfie).',
            mismatchReason: null,
            verifiedAt: null,
            identityDoc: null,
            identityBackDoc: null,
            selfieDoc: null
        };
    }

    const [user, identityDoc, identityBackDoc, selfieDoc] = await Promise.all([
        User.findById(clientId)
            .select('name identityDocument isVerified onboardingStatus identityVerification')
            .lean(),
        Document.findOne({ client: clientId, type: { $in: IDENTITY_FRONT_TYPES } })
            .select('_id type fileName fileType isVerified rejectionReason createdAt')
            .sort({ createdAt: -1 })
            .lean(),
        Document.findOne({ client: clientId, type: 'identity_back' })
            .select('_id type fileName fileType isVerified rejectionReason createdAt')
            .sort({ createdAt: -1 })
            .lean(),
        Document.findOne({ client: clientId, type: 'selfie' })
            .select('_id type fileName fileType isVerified rejectionReason createdAt')
            .sort({ createdAt: -1 })
            .lean()
    ]);

    const iv = user?.identityVerification || {};
    const hasDocRejection =
        Boolean(identityDoc?.rejectionReason) ||
        Boolean(identityBackDoc?.rejectionReason) ||
        Boolean(selfieDoc?.rejectionReason);
    const isExplicitMismatch = iv.status === 'mismatch' || hasDocRejection;

    if (isExplicitMismatch) {
        const mismatchReason =
            iv.mismatchReason ||
            identityDoc?.rejectionReason ||
            identityBackDoc?.rejectionReason ||
            selfieDoc?.rejectionReason ||
            'As fotos do BI (frente/verso) e do cliente (Selfie) não coincidem.';
        return {
            eligible: false,
            status: 'mismatch',
            code: 'IDENTITY_PHOTO_MISMATCH',
            reason: `Cliente não elegível para crédito: a foto do documento (BI frente/verso) e a foto tirada pelo cliente (Selfie) são diferentes ou foram rejeitadas. (${mismatchReason})`,
            mismatchReason,
            verifiedAt: iv.verifiedAt || null,
            identityDoc: serializeDocSummary(identityDoc),
            identityBackDoc: serializeDocSummary(identityBackDoc),
            selfieDoc: serializeDocSummary(selfieDoc)
        };
    }

    const missingParts = [];
    if (!identityDoc) missingParts.push('BI (Frente)');
    if (!identityBackDoc) missingParts.push('BI (Verso)');
    if (!selfieDoc) missingParts.push('Selfie');

    if (missingParts.length > 0) {
        return {
            eligible: false,
            status: 'missing_photos',
            code: 'IDENTITY_PHOTOS_MISSING',
            missingParts,
            reason: `Cliente não elegível para autorização de crédito: é obrigatório submeter frente e verso do BI e a foto do cliente (Selfie). Em falta: ${missingParts.join(', ')}.`,
            mismatchReason: null,
            verifiedAt: null,
            identityDoc: serializeDocSummary(identityDoc),
            identityBackDoc: serializeDocSummary(identityBackDoc),
            selfieDoc: serializeDocSummary(selfieDoc)
        };
    }

    const allDocsVerified =
        Boolean(identityDoc.isVerified) &&
        Boolean(identityBackDoc.isVerified) &&
        Boolean(selfieDoc.isVerified);
    const isMatched = iv.status === 'matched' || allDocsVerified;

    if (isMatched) {
        return {
            eligible: true,
            status: 'matched',
            code: 'IDENTITY_MATCHED',
            reason: null,
            mismatchReason: null,
            verifiedAt: iv.verifiedAt || null,
            identityDoc: serializeDocSummary(identityDoc),
            identityBackDoc: serializeDocSummary(identityBackDoc),
            selfieDoc: serializeDocSummary(selfieDoc)
        };
    }

    return {
        eligible: false,
        status: 'pending_review',
        code: 'IDENTITY_PENDING_MATCH',
        reason: 'Autorização bloqueada: valide visualmente se o BI (frente e verso) confere com a foto tirada pelo cliente (Selfie) antes de autorizar o crédito.',
        mismatchReason: null,
        verifiedAt: null,
        identityDoc: serializeDocSummary(identityDoc),
        identityBackDoc: serializeDocSummary(identityBackDoc),
        selfieDoc: serializeDocSummary(selfieDoc)
    };
}

export default {
    evaluateClientIdentityEligibility
};
