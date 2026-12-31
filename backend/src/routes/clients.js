import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import User from '../models/User.js';
import Institution from '../models/Institution.js';
import Document from '../models/Document.js';
import Credit from '../models/Credit.js';
import Notification from '../models/Notification.js';
import emailService from '../services/emailService.js';
import { simulateOnboardingRisk } from '../services/confidenceService.js';
import { compareClientIdentityDocs } from '../services/faceMatchService.js';
import { notifyInstitutionActivity } from '../services/institutionActivityNotifier.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature, requirePermission } from '../middleware/rbac.js';
import { auditAction } from '../middleware/auditMiddleware.js';
import { clientValidation, validate } from '../middleware/validation.js';
import multer from 'multer';
import path from 'path';

const router = express.Router();
router.use(protect, requireFeature('clients'));

// Configurar multer para upload de documentos e extratos
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const uploadDir = process.env.UPLOAD_PATH || './uploads/documents';
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, 'doc-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({
    storage: storage,
    limits: {
        fileSize: parseInt(process.env.MAX_FILE_SIZE) || 10485760 // 10MB
    },
    fileFilter: function (req, file, cb) {
        const allowedExts = ['.jpeg', '.jpg', '.png', '.pdf', '.xlsx', '.xls', '.csv'];
        const allowedMimes = [
            'image/jpeg',
            'image/jpg',
            'image/png',
            'application/pdf',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-excel',
            'text/csv',
            'application/csv'
        ];
        const ext = path.extname(file.originalname || '').toLowerCase();

        if (allowedMimes.includes(String(file.mimetype || '').toLowerCase()) || allowedExts.includes(ext)) {
            return cb(null, true);
        } else {
            cb(new Error('Apenas arquivos JPEG, PNG, PDF, Excel e CSV são permitidos'));
        }
    }
});

// @route   POST /api/clients
// @desc    Registar novo cliente (pelo Agente/Manager)
// @access  Private (Agent, Manager, Owner)
router.post('/', protect, authorize('agent', 'manager', 'owner', 'super_admin', 'admin', 'representative'), auditAction('User', 'create_client', 'medium'), clientValidation, validate, async (req, res) => {
    try {
        const {
            name, email, phone, password, identityDocument,
            dateOfBirth, address, nuit,
            professionalInfo, businessInfo, references, isPEP,
            initialRiskProfile
        } = req.body;

        // Limpar campos opcionais para evitar conflitos de string vazia em índices únicos (sparse)
        const cleanEmail = email && email.trim() !== '' ? email.trim().toLowerCase() : undefined;
        const cleanNuit = nuit && nuit.trim() !== '' ? nuit.trim().toLowerCase() : undefined;

        // Verificar se usuário já existe (Global para Phone/Email, Instituição para BI/NUIT)
        const existingMatch = await User.findOne({
            $or: [
                { phone },
                ...(cleanEmail ? [{ email: cleanEmail }] : []),
                { identityDocument, institution: req.institutionId },
                ...(cleanNuit ? [{ nuit: cleanNuit, institution: req.institutionId }] : [])
            ]
        });

        if (existingMatch) {
            let field = 'Telefone ou BI';
            if (existingMatch.phone === phone) field = 'Telefone';
            else if (cleanEmail && existingMatch.email === cleanEmail) field = 'Email';
            else if (existingMatch.identityDocument === identityDocument) field = 'Número do BI';
            else if (cleanNuit && existingMatch.nuit === cleanNuit) field = 'NUIT';

            return res.status(400).json({
                success: false,
                message: `${field} já está em uso.`
            });
        }

        if (!req.institutionId) {
            return res.status(400).json({
                success: false,
                message: 'Usuário logado não possui uma instituição associada.'
            });
        }

        const generatedTempPassword = (!password || String(password).trim() === '')
            ? crypto.randomBytes(8).toString('base64url')
            : password;

        const cleanOptionalNum = (val) => {
            if (val === '' || val === null || val === undefined) return undefined;
            const n = Number(val);
            return Number.isFinite(n) ? n : undefined;
        };

        const normalizedBusinessInfo = (businessInfo && typeof businessInfo === 'object' && !Array.isArray(businessInfo))
            ? {
                ...(businessInfo.name !== undefined ? { name: businessInfo.name } : {}),
                ...(businessInfo.type !== undefined ? { type: businessInfo.type } : {}),
                ...(businessInfo.location !== undefined ? { location: businessInfo.location } : {}),
                yearsInOperation: cleanOptionalNum(businessInfo.yearsInOperation),
                monthlyRevenue: cleanOptionalNum(businessInfo.monthlyRevenue),
                monthlyExpenses: cleanOptionalNum(businessInfo.monthlyExpenses),
                estimatedNetIncome: cleanOptionalNum(businessInfo.estimatedNetIncome)
            }
            : undefined;

        const allowedRiskLabels = ['Muito Arriscado', 'Arriscado', 'Moderado', 'Confiável', 'Muito Confiável'];
        const hasValidInitialRisk = (
            initialRiskProfile &&
            typeof initialRiskProfile === 'object' &&
            Number.isFinite(Number(initialRiskProfile.score)) &&
            Number(initialRiskProfile.score) >= 0 &&
            Number(initialRiskProfile.score) <= 1000 &&
            Number.isFinite(Number(initialRiskProfile.confidenceLevel)) &&
            Number(initialRiskProfile.confidenceLevel) >= 1 &&
            Number(initialRiskProfile.confidenceLevel) <= 5 &&
            allowedRiskLabels.includes(initialRiskProfile.label)
        );

        const client = new User({
            name,
            email: cleanEmail,
            nuit: cleanNuit,
            phone,
            password: generatedTempPassword,
            mustChangePassword: !password || String(password).trim() === '',
            identityDocument,
            dateOfBirth,
            address,
            ...(professionalInfo ? { professionalInfo } : {}),
            ...(normalizedBusinessInfo ? { businessInfo: normalizedBusinessInfo } : {}),
            ...(Array.isArray(references) ? { references } : {}),
            ...(isPEP !== undefined ? { isPEP: Boolean(isPEP) } : {}),
            ...(hasValidInitialRisk ? {
                riskProfile: {
                    score: Math.round(Number(initialRiskProfile.score)),
                    confidenceLevel: Math.round(Number(initialRiskProfile.confidenceLevel)),
                    label: initialRiskProfile.label,
                    lastCalculated: new Date(),
                    history: [{
                        score: Math.round(Number(initialRiskProfile.score)),
                        confidenceLevel: Math.round(Number(initialRiskProfile.confidenceLevel)),
                        date: new Date(),
                        reason: 'Simulação Inicial no Onboarding (Declaração de Rendimentos)'
                    }]
                }
            } : {}),
            role: 'client',
            institution: req.institutionId,
            registeredBy: ['agent', 'representative'].includes(req.user.role) ? req.user._id : req.user._id,
            isVerified: false
        });

        await client.save();

        // Atualizar painel em tempo real e notificar proprietário + email configurado
        if (req.institutionId) {
            notifyInstitutionActivity({
                institutionId: req.institutionId,
                eventType: 'client_registered',
                notificationType: 'general',
                title: 'Novo Cliente Registado',
                message: `O cliente ${client.name} (${client.phone || client.email || 'sem contacto'}) foi registado.`,
                link: '/clients',
                client,
                detailsRows: [
                    { label: 'Nome do Cliente', value: client.name },
                    { label: 'Telefone', value: client.phone || '—' },
                    { label: 'Email', value: client.email || '—' },
                    { label: 'Nº do BI', value: client.identityDocument || 'Pendente' },
                    { label: 'Registado por', value: req.user?.name || 'Operador' },
                ],
            });
        }

        console.log(`Client registered: ${client._id} by user ${req.user._id} in institution ${req.institutionId}`); // Added logging

        res.status(201).json({
            success: true,
            message: 'Cliente registrado com sucesso',
            data: {
                client: client.toJSON()
            }
        });
    } catch (error) {
        console.error("ERRO CRÍTICO NO REGISTER_CLIENT:", error);
        res.status(500).json({
            success: false,
            message: 'Erro ao registrar cliente',
            error: error.message,
            stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        });
    }
});

// @route   GET /api/clients
// @desc    Listar clientes
// @access  Private (Agent, Manager, Owner)
router.get('/', protect, authorize('agent', 'manager', 'owner', 'super_admin', 'admin', 'analyst', 'approver', 'financial', 'collector', 'support', 'auditor', 'supervisor', 'representative'), async (req, res) => {
    try {
        const { search, isVerified, isBlocked, page = 1, limit = 20 } = req.query;

        console.log('GET /clients request');
        console.log('User:', req.user._id, req.user.role);
        console.log('Institution Context:', req.institutionId);

        let query = {
            role: 'client',
            institution: req.institutionId
        };

        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { phone: { $regex: search, $options: 'i' } }
            ];
        }

        if (isVerified !== undefined) {
            query.isVerified = isVerified === 'true';
        }

        if (isBlocked !== undefined) {
            query.isBlocked = isBlocked === 'true';
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const clients = await User.find(query)
            .select('-password')
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .skip(skip);

        const total = await User.countDocuments(query);

        res.json({
            success: true,
            data: {
                clients,
                pagination: {
                    total,
                    page: parseInt(page),
                    pages: Math.ceil(total / parseInt(limit))
                }
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao listar clientes',
            error: error.message
        });
    }
});

// @route   GET /api/clients/:id
// @desc    Obter detalhes de cliente
// @access  Private
router.get('/:id', protect, async (req, res) => {
    try {
        if (!req.params.id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.status(404).json({
                success: false,
                message: 'Cliente não encontrado (ID inválido)'
            });
        }

        const client = await User.findById(req.params.id)
            .select('-password')
            .populate('documents');

        if (!client) {
            return res.status(404).json({
                success: false,
                message: 'Cliente não encontrado'
            });
        }

        const isSuperAdmin = req.user.role === 'super_admin';
        const isSameInstitution = req.institutionId && client.institution?.toString() === req.institutionId.toString();
        const isOwnProfile = client._id.toString() === req.user._id.toString();

        if (!isSuperAdmin && (req.user.role === 'client' ? !isOwnProfile : !isSameInstitution)) {
            return res.status(403).json({
                success: false,
                message: 'Acesso negado'
            });
        }

        const credits = await Credit.find({ client: client._id })
            .sort({ createdAt: -1 })
            .limit(10);

        const clientObj = client.toJSON();
        const rp = client.riskProfile || {};
        clientObj.confidenceAnalysis = {
            level: rp.confidenceLevel || 3,
            score: rp.score ?? 500,
            label: rp.label || 'Moderado',
            percentage: Math.round((rp.score ?? 500) / 10),
        };

        res.json({
            success: true,
            data: {
                client: clientObj,
                credits
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao obter cliente',
            error: error.message
        });
    }
});

// @route   PUT /api/clients/:id
// @desc    Atualizar perfil de cliente
// @access  Private
router.put('/:id', protect, auditAction('User', 'update', 'medium'), async (req, res, next) => {
    if (req.user.role === 'client') return next();
    return requirePermission('clientes.edit')(req, res, next);
}, async (req, res) => {
    try {
        if (!req.params.id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.status(404).json({
                success: false,
                message: 'Cliente não encontrado (ID inválido)'
            });
        }

        const {
            name, phone, address, email, identityDocument, nuit,
            dateOfBirth, demographics, professionalInfo, businessInfo, references,
            guarantor, collateralType, paymentNotificationEmail, receivePaymentEmails
        } = req.body;

        const client = await User.findById(req.params.id);

        if (!client) {
            return res.status(404).json({
                success: false,
                message: 'Cliente não encontrado'
            });
        }

        if (req.user.role !== 'super_admin' && client.institution?.toString() !== req.institutionId?.toString()) {
            return res.status(403).json({ success: false, message: 'Acesso negado a cliente de outra instituição' });
        }

        const isSuperAdmin = req.user.role === 'super_admin';
        const isSameInstitution = req.institutionId && client.institution?.toString() === req.institutionId.toString();
        const isOwnProfile = client._id.toString() === req.user._id.toString();

        if (!isSuperAdmin && (!isSameInstitution || (req.user.role === 'client' && !isOwnProfile))) {
            return res.status(403).json({
                success: false,
                message: 'Acesso negado'
            });
        }

        const cleanEnum = (val) => (val === '' || val === null ? undefined : val);
        const cleanNum = (val, current) => {
            if (val === undefined) return current;
            if (val === '' || val === null) return undefined;
            const num = Number(val);
            return isNaN(num) ? current : num;
        };

        if (name !== undefined && String(name).trim() !== '') client.name = String(name).trim();
        if (phone !== undefined && String(phone).trim() !== '') client.phone = String(phone).trim();
        if (identityDocument !== undefined && String(identityDocument).trim() !== '') client.identityDocument = String(identityDocument).trim();
        if (nuit !== undefined) client.nuit = String(nuit).trim();
        if (email !== undefined) {
            const trimmedEmail = String(email).trim();
            client.email = trimmedEmail === '' ? undefined : trimmedEmail.toLowerCase();
        }
        if (dateOfBirth !== undefined && String(dateOfBirth).trim() !== '') {
            client.dateOfBirth = dateOfBirth;
        }

        if (address !== undefined && typeof address === 'object') {
            const curAddr = client.address?.toObject?.() || client.address || {};
            client.address = {
                ...curAddr,
                street: address.street !== undefined ? address.street : curAddr.street,
                city: address.city !== undefined ? address.city : curAddr.city,
                province: address.province !== undefined ? address.province : curAddr.province,
                country: address.country !== undefined ? (address.country || 'Moçambique') : (curAddr.country || 'Moçambique'),
                coordinates: curAddr.coordinates
            };
        }

        if (demographics !== undefined && typeof demographics === 'object') {
            const curDemo = client.demographics?.toObject?.() || client.demographics || {};
            client.demographics = {
                ...curDemo,
                gender: demographics.gender !== undefined ? cleanEnum(demographics.gender) : curDemo.gender,
                maritalStatus: demographics.maritalStatus !== undefined ? cleanEnum(demographics.maritalStatus) : curDemo.maritalStatus,
                educationLevel: demographics.educationLevel !== undefined ? cleanEnum(demographics.educationLevel) : curDemo.educationLevel,
                residenceType: demographics.residenceType !== undefined ? cleanEnum(demographics.residenceType) : curDemo.residenceType,
                dependents: cleanNum(demographics.dependents, curDemo.dependents),
                yearsInResidence: cleanNum(demographics.yearsInResidence, curDemo.yearsInResidence)
            };
        }

        if (professionalInfo !== undefined && typeof professionalInfo === 'object') {
            const curProf = client.professionalInfo?.toObject?.() || client.professionalInfo || {};
            client.professionalInfo = {
                ...curProf,
                employmentStatus: professionalInfo.employmentStatus !== undefined ? cleanEnum(professionalInfo.employmentStatus) : curProf.employmentStatus,
                employerName: professionalInfo.employerName !== undefined ? professionalInfo.employerName : curProf.employerName,
                sector: professionalInfo.sector !== undefined ? cleanEnum(professionalInfo.sector) : curProf.sector,
                department: professionalInfo.department !== undefined ? professionalInfo.department : curProf.department,
                contractType: professionalInfo.contractType !== undefined ? professionalInfo.contractType : curProf.contractType,
                position: professionalInfo.position !== undefined ? professionalInfo.position : curProf.position,
                incomeSource: professionalInfo.incomeSource !== undefined ? professionalInfo.incomeSource : curProf.incomeSource,
                employmentDuration: professionalInfo.employmentDuration !== undefined ? professionalInfo.employmentDuration : curProf.employmentDuration,
                workAddress: professionalInfo.workAddress !== undefined ? professionalInfo.workAddress : curProf.workAddress,
                monthlyIncome: cleanNum(professionalInfo.monthlyIncome, curProf.monthlyIncome),
                monthlyExpenses: cleanNum(professionalInfo.monthlyExpenses, curProf.monthlyExpenses)
            };
        }

        if (businessInfo !== undefined && typeof businessInfo === 'object') {
            const curBiz = client.businessInfo?.toObject?.() || client.businessInfo || {};
            client.businessInfo = {
                ...curBiz,
                name: businessInfo.name !== undefined ? businessInfo.name : curBiz.name,
                type: businessInfo.type !== undefined ? businessInfo.type : curBiz.type,
                location: businessInfo.location !== undefined ? businessInfo.location : curBiz.location,
                yearsInOperation: cleanNum(businessInfo.yearsInOperation, curBiz.yearsInOperation),
                monthlyRevenue: cleanNum(businessInfo.monthlyRevenue, curBiz.monthlyRevenue),
                monthlyExpenses: cleanNum(businessInfo.monthlyExpenses, curBiz.monthlyExpenses),
                estimatedNetIncome: cleanNum(businessInfo.estimatedNetIncome, curBiz.estimatedNetIncome)
            };
        }

        if (references !== undefined && Array.isArray(references)) {
            client.references = references.filter(
                (r) => r && (String(r.name || '').trim() || String(r.phone || '').trim())
            );
        }

        if (guarantor !== undefined && typeof guarantor === 'object') {
            const curGuar = client.guarantor?.toObject?.() || client.guarantor || {};
            client.guarantor = {
                ...curGuar,
                name: guarantor.name !== undefined ? guarantor.name : curGuar.name,
                relationship: guarantor.relationship !== undefined ? guarantor.relationship : curGuar.relationship,
                phone: guarantor.phone !== undefined ? guarantor.phone : curGuar.phone,
                nuit: guarantor.nuit !== undefined ? guarantor.nuit : curGuar.nuit,
                documentType: guarantor.documentType !== undefined ? guarantor.documentType : curGuar.documentType,
                documentNumber: guarantor.documentNumber !== undefined ? guarantor.documentNumber : curGuar.documentNumber,
                address: guarantor.address !== undefined ? guarantor.address : curGuar.address,
                profession: guarantor.profession !== undefined ? guarantor.profession : curGuar.profession,
                monthlyIncome: cleanNum(guarantor.monthlyIncome, curGuar.monthlyIncome),
                user: curGuar.user,
                documents: curGuar.documents
            };
        }

        if (collateralType !== undefined) client.collateralType = collateralType;
        if (req.body.isPEP !== undefined && req.user.role !== 'client') client.isPEP = Boolean(req.body.isPEP);
        if (paymentNotificationEmail !== undefined) client.paymentNotificationEmail = String(paymentNotificationEmail).trim().toLowerCase();
        if (receivePaymentEmails !== undefined) client.receivePaymentEmails = Boolean(receivePaymentEmails);

        await client.save();
        await client.populate('documents');

        res.json({
            success: true,
            message: 'Perfil atualizado com sucesso',
            data: { client }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao atualizar perfil',
            error: error.message
        });
    }
});

// @route   POST /api/clients/:id/documents
// @desc    Upload de documento
// @access  Private
router.post('/:id/documents', protect, upload.single('document'), async (req, res) => {
    try {
        const { type } = req.body;
        const normalizedType = type === 'proof_of_address' ? 'residence_proof' : (type || 'other');

        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: 'Nenhum arquivo foi enviado'
            });
        }

        const targetClient = await User.findById(req.params.id);
        if (!targetClient) {
            if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
            return res.status(404).json({ success: false, message: 'Cliente não encontrado' });
        }

        const isSuperAdmin = req.user.role === 'super_admin';
        const isSameInst = req.institutionId && targetClient.institution?.toString() === req.institutionId.toString();
        const isOwn = targetClient._id.toString() === req.user._id.toString();

        if (!isSuperAdmin && (req.user.role === 'client' ? !isOwn : !isSameInst)) {
            if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
            return res.status(403).json({
                success: false,
                message: 'Acesso negado'
            });
        }

        let statementAnalysis = null;
        let riskEvaluation = null;

        if (normalizedType === 'income_proof' || normalizedType === 'bank_statement') {
            try {
                const fileBuffer = fs.readFileSync(req.file.path);
                riskEvaluation = await simulateOnboardingRisk(targetClient.toObject(), {
                    buffer: fileBuffer,
                    originalname: req.file.originalname,
                    mimetype: req.file.mimetype,
                    size: req.file.size,
                });
                statementAnalysis = riskEvaluation?.statementAnalysis || null;

                if (riskEvaluation) {
                    const prevRisk = targetClient.riskProfile?.toObject?.() || targetClient.riskProfile || {};
                    const historyArr = Array.isArray(prevRisk.history) ? [...prevRisk.history] : [];
                    historyArr.push({
                        score: riskEvaluation.score,
                        confidenceLevel: riskEvaluation.confidenceLevel,
                        date: new Date(),
                        reason: 'Análise Automática do Extrato Bancário no Cadastro'
                    });
                    targetClient.riskProfile = {
                        ...prevRisk,
                        score: riskEvaluation.score,
                        confidenceLevel: riskEvaluation.confidenceLevel,
                        label: riskEvaluation.label,
                        lastCalculated: new Date(),
                        history: historyArr.slice(-20),
                    };
                    await targetClient.save();
                }
            } catch (analysisErr) {
                console.warn('Falha ao analisar extrato enviado:', analysisErr.message);
            }
        }

        const document = await Document.create({
            client: targetClient._id,
            institution: targetClient.institution || req.institutionId,
            type: normalizedType,
            fileUrl: req.file.path,
            fileName: req.file.originalname,
            fileType: req.file.mimetype,
            fileSize: req.file.size,
            ...(statementAnalysis ? { statementAnalysis } : {})
        });

        await User.findByIdAndUpdate(req.params.id, {
            $push: { documents: document._id }
        });

        let faceMatch = null;
        if (['identity_card', 'bi', 'selfie'].includes(String(normalizedType || '').toLowerCase())) {
            try {
                faceMatch = await compareClientIdentityDocs(targetClient._id, { saveToUser: true });
            } catch (faceErr) {
                console.warn('Falha na comparação facial automática:', faceErr?.message || faceErr);
            }
        }

        const docInstId = targetClient.institution || req.institutionId;
        if (docInstId) {
            notifyInstitutionActivity({
                institutionId: docInstId,
                eventType: 'document_submitted',
                notificationType: 'general',
                title: 'Nova Documentação Submetida',
                message: `Documento (${normalizedType}) submetido para o cliente ${targetClient.name}.`,
                link: '/documents/pending',
                client: targetClient,
                detailsRows: [
                    { label: 'Cliente', value: targetClient.name },
                    { label: 'Tipo de Documento', value: normalizedType },
                    { label: 'Ficheiro', value: req.file.originalname },
                ],
            });
        }

        res.status(201).json({
            success: true,
            message: statementAnalysis ? 'Documento enviado e analisado com sucesso' : 'Documento enviado com sucesso',
            data: {
                document,
                ...(statementAnalysis ? { statementAnalysis } : {}),
                ...(riskEvaluation ? { riskEvaluation } : {}),
                ...(faceMatch ? { faceMatch } : {})
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao enviar documento',
            error: error.message
        });
    }
});

// @route   POST /api/clients/documents/me
// @desc    Upload de documento para o próprio perfil
// @access  Private (Client)
router.post('/documents/me', protect, upload.single('document'), async (req, res) => {
    try {
        const { type } = req.body;

        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: 'Nenhum arquivo foi enviado'
            });
        }

        const docType = type || 'other';
        const resolvedInstitution = req.institutionId || req.user.institution?._id || req.user.institution || undefined;

        // Limpar documentos anteriores não verificados do mesmo tipo para evitar duplicados pendentes
        const oldUnverifiedDocs = await Document.find({
            client: req.user._id,
            type: docType,
            isVerified: { $ne: true }
        });
        if (oldUnverifiedDocs.length > 0) {
            const oldIds = oldUnverifiedDocs.map(d => d._id);
            await User.findByIdAndUpdate(req.user._id, {
                $pull: { documents: { $in: oldIds } }
            });
            await Document.deleteMany({ _id: { $in: oldIds } });
        }

        const document = await Document.create({
            client: req.user._id,
            institution: resolvedInstitution,
            type: docType,
            fileUrl: req.file.path,
            fileName: req.file.originalname,
            fileType: req.file.mimetype,
            fileSize: req.file.size
        });

        const userUpdate = { $push: { documents: document._id } };
        if (['identity_card', 'identity_back', 'bi', 'selfie'].includes(String(docType || '').toLowerCase())) {
            userUpdate.$set = {
                isVerified: false,
                onboardingStatus: 'pending_verification',
                'identityVerification.status': 'pending',
                'identityVerification.mismatchReason': null
            };
        }
        await User.findByIdAndUpdate(req.user._id, userUpdate);

        let faceMatch = null;
        if (['identity_card', 'bi', 'selfie'].includes(String(docType || '').toLowerCase())) {
            try {
                // Evita bloquear o upload se a primeira carga dos modelos WASM demorar mais que 10s
                const facePromise = compareClientIdentityDocs(req.user._id, { saveToUser: true }).catch((faceErr) => {
                    console.warn('Falha na comparação facial automática (cliente):', faceErr?.message || faceErr);
                    return null;
                });
                faceMatch = await Promise.race([
                    facePromise,
                    new Promise((resolve) => setTimeout(() => resolve(null), 10000)),
                ]);
            } catch (faceErr) {
                console.warn('Falha na comparação facial automática (cliente):', faceErr?.message || faceErr);
            }
        }

        if (resolvedInstitution) {
            notifyInstitutionActivity({
                institutionId: resolvedInstitution,
                eventType: 'document_submitted',
                notificationType: 'general',
                title: 'Nova Documentação Submetida',
                message: `O cliente ${req.user.name} submeteu o documento (${docType}).`,
                link: '/documents/pending',
                client: req.user,
                detailsRows: [
                    { label: 'Cliente', value: req.user.name },
                    { label: 'Telefone', value: req.user.phone || '—' },
                    { label: 'Tipo de Documento', value: docType },
                    { label: 'Ficheiro', value: req.file.originalname },
                ],
            });
        }

        res.status(201).json({
            success: true,
            message: 'Documento enviado com sucesso',
            data: {
                document,
                ...(faceMatch ? { faceMatch } : {})
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao enviar documento',
            error: error.message
        });
    }
});

// @route   PUT /api/clients/:id/verify
// @desc    Verificar cliente
// @access  Private (Manager/Owner/Admin)
router.put('/:id/verify', protect, authorize('manager', 'owner', 'super_admin', 'admin', 'supervisor'), auditAction('User', 'verify_client', 'high'), async (req, res) => {
    try {
        const client = await User.findById(req.params.id);

        if (!client) {
            return res.status(404).json({
                success: false,
                message: 'Cliente não encontrado'
            });
        }

        if (req.user.role !== 'super_admin' && client.institution?.toString() !== req.institutionId?.toString()) {
            return res.status(403).json({ success: false, message: 'Acesso negado a cliente de outra instituição' });
        }

        const { isVerified = true } = req.body;
        if (isVerified && client.identityVerification?.status === 'mismatch') {
            return res.status(400).json({
                success: false,
                message: 'Não é possível verificar a conta enquanto as fotos do BI e do cliente (Selfie) estiverem marcadas como divergentes. Valide primeiro a comparação facial.'
            });
        }
        client.isVerified = isVerified;
        if (isVerified) {
            client.onboardingStatus = 'verified';
        }
        await client.save();

        // Notificar cliente da validação da conta
        try {
            await Notification.create({
                user: client._id,
                institution: client.institution,
                type: 'account_verified',
                title: isVerified ? 'Conta Verificada' : 'Verificação Atualizada',
                message: isVerified
                    ? 'Parabéns! A sua documentação e conta foram validadas com sucesso pela instituição de crédito.'
                    : 'O estado de verificação da sua conta foi atualizado pela instituição de crédito.',
                isRead: false
            });
        } catch (notifErr) {
            console.error('Erro ao criar notificação de verificação de conta:', notifErr);
        }

        res.json({
            success: true,
            message: `Cliente ${isVerified ? 'verificado' : 'invalidado'} com sucesso`,
            data: { client }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao verificar cliente',
            error: error.message
        });
    }
});

// @route   PUT /api/clients/:id/block
// @desc    Bloquear/Desbloquear cliente
// @access  Private (Manager/Owner)
router.put('/:id/block', protect, authorize('manager', 'owner', 'super_admin'), auditAction('User', 'block_client', 'critical'), async (req, res) => {
    try {
        const { isBlocked } = req.body;

        const client = await User.findById(req.params.id);

        if (!client) {
            return res.status(404).json({
                success: false,
                message: 'Cliente não encontrado'
            });
        }

        if (req.user.role !== 'super_admin' && client.institution?.toString() !== req.institutionId?.toString()) {
            return res.status(403).json({ success: false, message: 'Acesso negado a cliente de outra instituição' });
        }

        client.isBlocked = isBlocked;
        if (isBlocked) {
            client.tokenVersion = (client.tokenVersion || 0) + 1;
        }
        await client.save();

        res.json({
            success: true,
            message: `Cliente ${isBlocked ? 'bloqueado' : 'desbloqueado'} com sucesso`,
            data: { client }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao atualizar status do cliente',
            error: error.message
        });
    }
});

// @route   PUT /api/clients/documents/:docId/verify
// @desc    Verificar/Rejeitar documento individual
// @access  Private (Manager/Owner)
router.put('/documents/:docId/verify', protect, authorize('manager', 'owner', 'super_admin', 'admin', 'supervisor'), auditAction('Document', 'verify', 'medium'), async (req, res) => {
    try {
        const { isVerified, rejectionReason, notes } = req.body;

        const document = await Document.findById(req.params.docId);

        if (!document) {
            return res.status(404).json({
                success: false,
                message: 'Documento não encontrado'
            });
        }

        if (req.user.role !== 'super_admin' && document.institution?.toString() !== req.institutionId?.toString()) {
            return res.status(403).json({ success: false, message: 'Acesso negado a documento de outra instituição' });
        }

        document.isVerified = isVerified;
        document.rejectionReason = isVerified ? null : rejectionReason;
        document.notes = notes;
        document.verifiedBy = req.user._id;
        document.verifiedAt = new Date();

        await document.save();

        // Sincronizar estado de validação facial (BI ↔ Selfie)
        const clientId = document.client?._id || document.client;
        if (clientId && ['identity_card', 'identity_back', 'bi', 'selfie'].includes(String(document.type || '').toLowerCase())) {
            if (!isVerified) {
                const mismatchMsg = rejectionReason || 'Foto do documento/cliente rejeitada.';
                await User.findByIdAndUpdate(clientId, {
                    isVerified: false,
                    onboardingStatus: 'rejected',
                    'identityVerification.status': 'mismatch',
                    'identityVerification.mismatchReason': mismatchMsg,
                    'identityVerification.verifiedBy': req.user._id,
                    'identityVerification.verifiedAt': new Date()
                });
            } else {
                const [latestId, latestIdBack, latestSelfie] = await Promise.all([
                    Document.findOne({ client: clientId, type: { $in: ['identity_card', 'bi'] } }).sort({ createdAt: -1 }),
                    Document.findOne({ client: clientId, type: 'identity_back' }).sort({ createdAt: -1 }),
                    Document.findOne({ client: clientId, type: 'selfie' }).sort({ createdAt: -1 })
                ]);
                if (latestId?.isVerified && latestIdBack?.isVerified && latestSelfie?.isVerified) {
                    await User.findByIdAndUpdate(clientId, {
                        'identityVerification.status': 'matched',
                        'identityVerification.mismatchReason': null,
                        'identityVerification.verifiedBy': req.user._id,
                        'identityVerification.verifiedAt': new Date(),
                        'identityVerification.identityDocId': latestId._id,
                        'identityVerification.identityBackDocId': latestIdBack._id,
                        'identityVerification.selfieDocId': latestSelfie._id
                    });
                }
            }
        }

        // Se todos os documentos obrigatórios estiverem validados, marcar cliente como verificado
        if (clientId && isVerified) {
            const REQUIRED_DOC_TYPES = ['identity_card', 'identity_back', 'nuit', 'residence_proof', 'income_proof', 'selfie'];
            const verifiedDocs = await Document.find({
                client: clientId,
                type: { $in: REQUIRED_DOC_TYPES },
                isVerified: true
            });
            const verifiedTypeSet = new Set(verifiedDocs.map(d => d.type));
            const allVerified = REQUIRED_DOC_TYPES.every(t => verifiedTypeSet.has(t));
            if (allVerified) {
                await User.findByIdAndUpdate(clientId, { isVerified: true, onboardingStatus: 'verified' });
                try {
                    await Notification.create({
                        user: clientId,
                        institution: document.institution,
                        type: 'account_verified',
                        title: 'Conta Verificada',
                        message: 'Todos os seus documentos foram aprovados! A sua conta foi verificada com sucesso pela instituição de crédito.',
                        isRead: false
                    });
                } catch (e) {
                    console.error('Erro ao notificar verificação automática:', e);
                }
            }
        }

        res.json({
            success: true,
            message: `Documento ${isVerified ? 'verificado' : 'rejeitado'} com sucesso`,
            data: { document }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao verificar documento',
            error: error.message
        });
    }
});

export default router;
