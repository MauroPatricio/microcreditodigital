import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import rateLimit from 'express-rate-limit';
import Document from '../models/Document.js';
import { protect, authorize } from '../middleware/auth.js';
import {
  extractFromBuffer,
  extractFromFilePath,
  extractFromRawText,
  getOcrEngineStatus,
} from '../services/ocrService.js';

const router = express.Router();

const ocrLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: {
    success: false,
    message: 'Demasiados pedidos de leitura OCR em pouco tempo. Aguarde alguns minutos.',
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
    return cb(new Error('Formato não suportado para OCR. Envie JPG, PNG, WEBP ou PDF.'));
  },
});

const handleUpload = (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || 'Erro ao receber ficheiro para OCR.',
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
      message: 'Não foi possível processar o documento por OCR. Preencha os dados manualmente.',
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
        identity_back: 'identity',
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

// @route   POST /api/ocr/validate-identity
// @desc    Pré-validar elegibilidade do BI (Frente e Verso) e Selfie antes da submissão
// @access  Private
router.post('/validate-identity', protect, ocrLimiter, async (req, res) => {
  try {
    const { frontOcr, backOcr, hasSelfie = false } = req.body || {};
    const reasons = [];
    const warnings = [];

    const frontFields = frontOcr?.fields || {};
    const backFields = backOcr?.fields || {};

    if (frontOcr) {
      if (!frontOcr.success) {
        reasons.push('BI (Frente) ilegível na validação OCR. Fotografe novamente com boa iluminação.');
      }
      if (frontFields.isExpired) {
        reasons.push(`BI (Frente) caducado (${frontFields.expiryDate?.display || 'validade expirada'}).`);
      }
      if (frontOcr.success && !frontFields.documentNumber && !frontFields.fullName) {
        reasons.push('Não foi possível identificar o número do BI nem o nome na frente do documento.');
      }
    }

    if (backOcr) {
      if (!backOcr.success) {
        reasons.push('BI (Verso) ilegível na validação OCR. Fotografe novamente com boa iluminação.');
      }
      if (backFields.isExpired) {
        reasons.push(`BI (Verso) caducado (${backFields.expiryDate?.display || 'validade expirada'}).`);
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
    };

    const comparison = buildClientComparison(req.user, mergedFields);
    if (comparison.mismatches.length > 0) {
      for (const m of comparison.mismatches) {
        if (m.field === 'documentNumber') {
          reasons.push(`O Nº do BI lido (${m.extracted}) não confere com o registado no perfil (${m.registered}).`);
        } else {
          warnings.push(`Divergência em ${m.label}: lido "${m.extracted}" vs perfil "${m.registered}".`);
        }
      }
    }

    const hasAllThree = Boolean(frontOcr && backOcr && hasSelfie);
    const eligible = reasons.length === 0 && Boolean(frontOcr || backOcr);
    const status = reasons.length > 0 ? 'not_eligible' : hasAllThree && eligible ? 'eligible' : 'incomplete';

    return res.json({
      success: true,
      data: {
        eligible,
        status,
        reasons,
        warnings,
        comparison,
        summary:
          reasons.length > 0
            ? reasons[0]
            : status === 'eligible'
            ? 'BI (Frente e Verso) e Selfie pré-validados e elegíveis para submissão.'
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

export default router;
