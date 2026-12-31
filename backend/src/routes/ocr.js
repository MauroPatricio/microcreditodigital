import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import rateLimit from 'express-rate-limit';
import Document from '../models/Document.js';
import User from '../models/User.js';
import { protect, authorize } from '../middleware/auth.js';
import {
  extractFromBuffer,
  extractFromFilePath,
  extractFromRawText,
  getOcrEngineStatus,
} from '../services/ocrService.js';
import {
  compareIdAndSelfieFaces,
  compareClientIdentityDocs,
} from '../services/faceMatchService.js';

const router = express.Router();

const ocrLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: {
    success: false,
    message: 'Demasiados pedidos de validação de documentos em pouco tempo. Aguarde alguns minutos.',
  },
});

const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024, // 8 MB
  },
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ALLOWED_MIMES.has(mime) || ALLOWED_EXTS.has(ext)) {
      return cb(null, true);
    }
    return cb(new Error('Formato não suportado. Envie JPG, PNG, WEBP ou PDF.'));
  },
});

const handleUpload = (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || 'Erro ao receber ficheiro para validação.',
      });
    }
    next();
  });
};

const resolveSafeUploadPath = (fileUrl) => {
  if (!fileUrl || typeof fileUrl !== 'string') return null;
  const uploadsRoot = path.resolve(process.cwd(), 'uploads');
  const cleaned = fileUrl.replace(/^\/+/, '');
  const candidates = [
    path.resolve(process.cwd(), cleaned),
    path.resolve(fileUrl),
  ];
  for (const candidate of candidates) {
    if ((candidate.startsWith(uploadsRoot + path.sep) || candidate === uploadsRoot) && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
};

function normalizeComparable(val) {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

function buildClientComparison(client, extractedFields = {}) {
  const matches = [];
  const mismatches = [];

  if (!client) {
    return { matches, mismatches, summary: 'Cliente sem perfil associado para comparação.' };
  }

  // Compare BI / Document Number
  if (extractedFields.documentNumber && client.identityDocument) {
    const extDoc = normalizeComparable(extractedFields.documentNumber);
    const regDoc = normalizeComparable(client.identityDocument);
    if (extDoc === regDoc) {
      matches.push({ field: 'documentNumber', label: 'Nº do BI / Documento', extracted: extractedFields.documentNumber, registered: client.identityDocument });
    } else {
      mismatches.push({ field: 'documentNumber', label: 'Nº do BI / Documento', extracted: extractedFields.documentNumber, registered: client.identityDocument });
    }
  }

  // Compare NUIT
  if (extractedFields.nuit && client.nuit) {
    const extNuit = normalizeComparable(extractedFields.nuit);
    const regNuit = normalizeComparable(client.nuit);
    if (extNuit === regNuit) {
      matches.push({ field: 'nuit', label: 'NUIT', extracted: extractedFields.nuit, registered: client.nuit });
    } else {
      mismatches.push({ field: 'nuit', label: 'NUIT', extracted: extractedFields.nuit, registered: client.nuit });
    }
  }

  // Compare Name (token overlap >= 60%)
  if (extractedFields.fullName && client.name) {
    const toTokens = (s) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 2);
    const extTokens = toTokens(extractedFields.fullName);
    const regTokens = toTokens(client.name);
    const regSet = new Set(regTokens);
    const common = extTokens.filter((t) => regSet.has(t));
    const ratio = regTokens.length > 0 ? common.length / Math.min(extTokens.length || 1, regTokens.length) : 0;

    if (ratio >= 0.6) {
      matches.push({ field: 'fullName', label: 'Nome', extracted: extractedFields.fullName, registered: client.name });
    } else {
      mismatches.push({ field: 'fullName', label: 'Nome', extracted: extractedFields.fullName, registered: client.name });
    }
  }

  // Compare Birth Date
  if (extractedFields.birthDate?.iso && client.dateOfBirth) {
    const profDate = new Date(client.dateOfBirth);
    if (!isNaN(profDate.getTime())) {
      const localYmd = `${profDate.getFullYear()}-${String(profDate.getMonth() + 1).padStart(2, '0')}-${String(profDate.getDate()).padStart(2, '0')}`;
      const utcYmd = profDate.toISOString().slice(0, 10);
      const profDisplay = profDate.toLocaleDateString('pt-PT');
      if (extractedFields.birthDate.iso === localYmd || extractedFields.birthDate.iso === utcYmd) {
        matches.push({ field: 'birthDate', label: 'Data de Nascimento', extracted: extractedFields.birthDate.display, registered: profDisplay });
      } else {
        mismatches.push({ field: 'birthDate', label: 'Data de Nascimento', extracted: extractedFields.birthDate.display, registered: profDisplay });
      }
    }
  }

  let summary = 'Sem campos em comum suficientes para validação cruzada.';
  if (mismatches.length > 0) {
    summary = `Divergência detectada em: ${mismatches.map((m) => m.label).join(', ')}.`;
  } else if (matches.length > 0) {
    summary = `Todos os campos comparados conferem (${matches.map((m) => m.label).join(', ')}).`;
  }

  return { matches, mismatches, summary };
}

// @route   GET /api/ocr/status
// @desc    Consultar estado do motor OCR gratuito no backend
// @access  Private
router.get('/status', protect, async (req, res) => {
  try {
    const status = await getOcrEngineStatus();
    res.json({ success: true, data: status });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @route   POST /api/ocr/extract
// @desc    Extrair texto e dados estruturados (BI, NUIT, Comprovativos) via OCR gratuito
// @access  Public rate-limited (permite uso no Registo/KYC antes do login na PWA)
router.post('/extract', ocrLimiter, handleUpload, async (req, res) => {
  try {
    const documentType = String(req.body?.documentType || 'auto').trim().toLowerCase();

    if (req.file?.buffer) {
      const result = await extractFromBuffer({
        buffer: req.file.buffer,
        mimeType: req.file.mimetype,
        originalName: req.file.originalname,
        documentType,
      });
      return res.json(result);
    }

    if (req.body?.rawText && typeof req.body.rawText === 'string') {
      const result = await extractFromRawText({
        rawText: req.body.rawText,
        documentType,
        engine: req.body.engine || 'client_text',
      });
      return res.json(result);
    }

    return res.status(400).json({
      success: false,
      message: 'Envie um ficheiro (campo "file") ou texto bruto ("rawText") para processamento OCR.',
    });
  } catch (error) {
    console.error('[OCR] Erro ao extrair dados:', error);
    return res.status(500).json({
      success: false,
      message: 'Não foi possível processar o documento automaticamente. Preencha os dados manualmente.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined,
    });
  }
});

// @route   POST /api/ocr/document/:id
// @desc    Executar OCR sobre um documento já submetido e comparar com o perfil do cliente
// @access  Private (Staff)
router.post(
  '/document/:id',
  protect,
  authorize('manager', 'owner', 'super_admin', 'admin', 'supervisor', 'agent', 'analyst', 'representative'),
  async (req, res) => {
    try {
      const document = await Document.findById(req.params.id).populate(
        'client',
        'name identityDocument nuit phone dateOfBirth institution'
      );

      if (!document) {
        return res.status(404).json({ success: false, message: 'Documento não encontrado' });
      }

      const currentInstId = (req.institutionId || req.user.institution?._id || req.user.institution || '').toString();
      const docInstId = (
        document.institution?._id ||
        document.institution ||
        document.client?.institution ||
        ''
      ).toString();

      if (req.user.role !== 'super_admin' && (!docInstId || docInstId !== currentInstId)) {
        return res.status(403).json({ success: false, message: 'Acesso negado a este documento' });
      }

      const filePath = resolveSafeUploadPath(document.fileUrl);
      if (!filePath) {
        return res.status(404).json({
          success: false,
          message: 'Ficheiro físico não encontrado no servidor para análise OCR.',
        });
      }

      const docTypeMap = {
        identity_card: 'identity',
        identity_back: 'identity_back',
        bi: 'identity',
        passport: 'identity',
        dire: 'identity',
        nuit: 'nuit',
      };
      const targetType = docTypeMap[String(document.type || '').toLowerCase()] || 'auto';

      const ocrResult = await extractFromFilePath({
        filePath,
        mimeType: document.mimeType || '',
        documentType: targetType,
      });

      const comparison = buildClientComparison(document.client, ocrResult.fields || {});

      document.ocrSnapshot = {
        success: Boolean(ocrResult.success),
        engine: ocrResult.engine,
        confidence: ocrResult.confidence || 0,
        qualityPassed: ocrResult.qualityPassed !== false,
        qualityIssue: ocrResult.qualityIssue || null,
        fields: ocrResult.fields || {},
        warnings: ocrResult.warnings || [],
        rawText: String(ocrResult.rawText || '').slice(0, 1500),
      };
      document.intelligentAnalysis = {
        checkedAt: new Date(),
        comparison,
      };
      await document.save().catch(() => {});

      return res.json({
        success: true,
        data: {
          ...ocrResult,
          documentId: document._id,
          originalType: document.type,
          comparison,
        },
      });
    } catch (error) {
      console.error('[OCR] Erro ao analisar documento guardado:', error);
      return res.status(500).json({
        success: false,
        message: 'Erro ao executar OCR neste documento.',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      });
    }
  }
);

const handleFaceCompareUpload = (req, res, next) => {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }
  upload.fields([
    { name: 'idImage', maxCount: 1 },
    { name: 'selfieImage', maxCount: 1 },
  ])(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || 'Erro ao receber fotografias para comparação facial.',
      });
    }
    next();
  });
};

// @route   POST /api/ocr/validate-identity
// @desc    Pré-validar elegibilidade do BI (Frente e Verso) e Selfie (incluindo comparação facial) antes da submissão
// @access  Private
router.post('/validate-identity', protect, ocrLimiter, handleFaceCompareUpload, async (req, res) => {
  try {
    let { frontOcr, backOcr, hasSelfie = false, idImageBase64, selfieImageBase64, useStoredDocs = false } = req.body || {};
    if (typeof frontOcr === 'string') {
      try { frontOcr = JSON.parse(frontOcr); } catch { frontOcr = null; }
    }
    if (typeof backOcr === 'string') {
      try { backOcr = JSON.parse(backOcr); } catch { backOcr = null; }
    }
    hasSelfie = hasSelfie === true || hasSelfie === 'true';
    useStoredDocs = useStoredDocs === true || useStoredDocs === 'true';

    const reasons = [];
    const warnings = [];

    const frontFields = frontOcr?.fields || {};
    const backFields = backOcr?.fields || {};

    if (frontOcr) {
      if (!frontOcr.success) {
        reasons.push('BI (Frente) ilegível na validação. Fotografe novamente com boa iluminação.');
      }
      if (frontFields.isExpired) {
        reasons.push(`O documento já não é válido ou está caducado/expirado (validade: ${frontFields.expiryDate?.display || 'expirada'}).`);
      }
      if (frontFields.isInvalidIssueDate) {
        reasons.push(`BI (Frente): data de emissão inválida (${frontFields.issueDate?.display || ''}).`);
      }
      if (frontOcr.success && !frontFields.documentNumber && !frontFields.fullName) {
        reasons.push('Não foi possível identificar o número do BI nem o nome na frente do documento.');
      }
    }

    if (backOcr) {
      if (!backOcr.success) {
        reasons.push('BI (Verso) ilegível na validação. Fotografe novamente com boa iluminação.');
      }
      if (backFields.isExpired) {
        reasons.push(`O documento já não é válido ou está caducado/expirado (validade: ${backFields.expiryDate?.display || 'expirada'}).`);
      }
      if (backFields.isInvalidIssueDate) {
        reasons.push(`BI (Verso): data de emissão inválida (${backFields.issueDate?.display || ''}) — deve ser igual ou inferior ao ano corrente.`);
      }
    }

    if (frontFields.documentNumber && backFields.documentNumber) {
      if (normalizeComparable(frontFields.documentNumber) !== normalizeComparable(backFields.documentNumber)) {
        reasons.push('O número do BI na frente e no verso do documento não coincidem.');
      }
    }

    const mergedFields = {
      documentNumber: frontFields.documentNumber || backFields.documentNumber || null,
      fullName: frontFields.fullName || backFields.fullName || null,
      nuit: frontFields.nuit || backFields.nuit || null,
      birthDate: frontFields.birthDate || backFields.birthDate || null,
    };

    const comparison = buildClientComparison(req.user, mergedFields);
    if (comparison.mismatches.length > 0) {
      for (const m of comparison.mismatches) {
        if (m.field === 'documentNumber') {
          reasons.push(`O Nº do BI lido (${m.extracted}) não confere com o registado no perfil (${m.registered}).`);
        } else if (m.field === 'birthDate') {
          reasons.push(`A data de nascimento lida (${m.extracted}) não confere com a definida no perfil (${m.registered}).`);
        } else {
          warnings.push(`Divergência em ${m.label}: lido "${m.extracted}" vs perfil "${m.registered}".`);
        }
      }
    }

    // Comparação facial automática (BI Frente ↔ Selfie) quando ambas as imagens estiverem disponíveis
    let faceMatch = null;
    const uploadedIdFile = req.files?.idImage?.[0];
    const uploadedSelfieFile = req.files?.selfieImage?.[0];
    const idSource = uploadedIdFile?.buffer || idImageBase64 || null;
    const selfieSource = uploadedSelfieFile?.buffer || selfieImageBase64 || null;

    try {
      if (idSource && selfieSource) {
        faceMatch = await compareIdAndSelfieFaces(idSource, selfieSource);
      } else if (useStoredDocs) {
        faceMatch = await compareClientIdentityDocs(req.user._id, { saveToUser: true });
      }
    } catch (faceErr) {
      faceMatch = {
        success: false,
        matched: false,
        status: 'error',
        score: 0,
        distance: null,
        message: 'Não foi possível concluir a comparação facial automática neste momento.',
      };
    }

    if (faceMatch) {
      if (faceMatch.status === 'mismatch') {
        reasons.push(`As fotos do BI e da Selfie são diferentes (${faceMatch.score}% de semelhança). Cliente não elegível.`);
      } else if (faceMatch.status === 'no_face_id' || faceMatch.status === 'no_face_selfie') {
        reasons.push(faceMatch.message);
      } else if (faceMatch.status === 'review') {
        warnings.push(faceMatch.message);
      }
    }

    const hasAllThree = Boolean(frontOcr && backOcr && (hasSelfie || selfieSource));
    const eligible = reasons.length === 0 && Boolean(frontOcr || backOcr || faceMatch);
    const status = reasons.length > 0 ? 'not_eligible' : hasAllThree && eligible ? 'eligible' : 'incomplete';

    return res.json({
      success: true,
      data: {
        eligible,
        status,
        reasons,
        warnings,
        comparison,
        faceMatch,
        summary:
          reasons.length > 0
            ? reasons[0]
            : status === 'eligible'
            ? faceMatch?.status === 'matched'
              ? `BI (Frente e Verso) e Selfie validados com ${faceMatch.score}% de semelhança facial.`
              : 'BI (Frente e Verso) e Selfie pré-validados e elegíveis para submissão.'
            : 'Complete as fotografias em falta para concluir a pré-validação.',
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Erro ao validar elegibilidade pré-envio.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined,
    });
  }
});

// @route   POST /api/ocr/compare-faces/:clientId
// @desc    Executar comparação facial automática (BI Frente ↔ Selfie) para um cliente no painel Admin
// @access  Private (Staff)
router.post(
  '/compare-faces/:clientId',
  protect,
  authorize('manager', 'owner', 'super_admin', 'admin', 'supervisor', 'agent', 'analyst', 'representative'),
  async (req, res) => {
    try {
      const client = await User.findById(req.params.clientId).select('_id institution role');
      if (!client) {
        return res.status(404).json({ success: false, message: 'Cliente não encontrado.' });
      }
      if (req.user.role !== 'super_admin') {
        const instId = req.institutionId || req.user.institution?._id || req.user.institution || req.user.activeInstitution;
        if (instId && client.institution && client.institution.toString() !== instId.toString()) {
          return res.status(403).json({ success: false, message: 'Acesso negado a este cliente.' });
        }
      }

      const result = await compareClientIdentityDocs(client._id, { saveToUser: true });
      return res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: 'Erro ao comparar fotografias do BI e Selfie.',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      });
    }
  }
);

export default router;
