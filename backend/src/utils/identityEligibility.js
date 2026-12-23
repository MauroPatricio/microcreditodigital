import User from '../models/User.js';
import Document from '../models/Document.js';

const IDENTITY_DOC_TYPES = ['identity_card', 'bi'];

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
 * Avalia se a foto do documento de identificação (BI) e a foto tirada pelo cliente (Selfie)
 * coincidem e permitem a autorização de crédito.
 *
 * Estados possíveis:
 * - 'mismatch'       -> Fotos diferentes / rejeitadas (NÃO ELEGÍVEL — bloqueio absoluto)
 * - 'missing_photos' -> Falta BI ou Selfie
 * - 'pending_review' -> Ambas existem, mas ainda não foram validadas visualmente
 * - 'matched'        -> Fotos conferem (Elegível)
 */
export async function evaluateClientIdentityEligibility(clientId) {
    if (!clientId) {
        return {
            eligible: false,
            status: 'missing_photos',
            code: 'IDENTITY_PHOTOS_MISSING',
            reason: 'Cliente não identificado para validação facial (BI ↔ Selfie).',
            mismatchReason: null,
            verifiedAt: null,
            identityDoc: null,
            selfieDoc: null
        };
    }

    const [user, identityDoc, selfieDoc] = await Promise.all([
        User.findById(clientId)
            .select('name identityDocument isVerified onboardingStatus identityVerification')
            .lean(),
        Document.findOne({ client: clientId, type: { $in: IDENTITY_DOC_TYPES } })
            .select('_id type fileName fileType isVerified rejectionReason createdAt')
            .sort({ createdAt: -1 })
            .lean(),
        Document.findOne({ client: clientId, type: 'selfie' })
            .select('_id type fileName fileType isVerified rejectionReason createdAt')
            .sort({ createdAt: -1 })
            .lean()
    ]);

    const iv = user?.identityVerification || {};
    const hasDocRejection = Boolean(identityDoc?.rejectionReason) || Boolean(selfieDoc?.rejectionReason);
    const isExplicitMismatch = iv.status === 'mismatch' || hasDocRejection;

    if (isExplicitMismatch) {
        const mismatchReason =
            iv.mismatchReason ||
            identityDoc?.rejectionReason ||
            selfieDoc?.rejectionReason ||
            'As fotos do BI e do cliente (Selfie) não coincidem.';
        return {
            eligible: false,
            status: 'mismatch',
            code: 'IDENTITY_PHOTO_MISMATCH',
            reason: `Cliente não elegível para crédito: a foto do documento (BI) e a foto tirada pelo cliente (Selfie) são diferentes. (${mismatchReason})`,
            mismatchReason,
            verifiedAt: iv.verifiedAt || null,
            identityDoc: serializeDocSummary(identityDoc),
            selfieDoc: serializeDocSummary(selfieDoc)
        };
    }

    if (!identityDoc || !selfieDoc) {
        return {
            eligible: false,
            status: 'missing_photos',
            code: 'IDENTITY_PHOTOS_MISSING',
            reason: 'Cliente não elegível para autorização de crédito: é obrigatório submeter a foto do BI e a foto do cliente (Selfie) para validação facial.',
            mismatchReason: null,
            verifiedAt: null,
            identityDoc: serializeDocSummary(identityDoc),
            selfieDoc: serializeDocSummary(selfieDoc)
        };
    }

    const isMatched = iv.status === 'matched' || (Boolean(identityDoc.isVerified) && Boolean(selfieDoc.isVerified));
    if (isMatched) {
        return {
            eligible: true,
            status: 'matched',
            code: 'IDENTITY_MATCHED',
            reason: null,
            mismatchReason: null,
            verifiedAt: iv.verifiedAt || null,
            identityDoc: serializeDocSummary(identityDoc),
            selfieDoc: serializeDocSummary(selfieDoc)
        };
    }

    return {
        eligible: false,
        status: 'pending_review',
        code: 'IDENTITY_PENDING_MATCH',
        reason: 'Autorização bloqueada: valide visualmente se a foto do BI confere com a foto tirada pelo cliente (Selfie) antes de autorizar o crédito.',
        mismatchReason: null,
        verifiedAt: null,
        identityDoc: serializeDocSummary(identityDoc),
        selfieDoc: serializeDocSummary(selfieDoc)
    };
}

export default {
    evaluateClientIdentityEligibility
};
