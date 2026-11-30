import multer from 'multer';
import path from 'path';
import fs from 'fs';

// Garantir que a pasta de uploads/corrections existe
const correctionsDir = path.join(process.cwd(), 'uploads', 'corrections');
if (!fs.existsSync(correctionsDir)) {
    fs.mkdirSync(correctionsDir, { recursive: true });
}

// Configuração de armazenamento do multer
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, correctionsDir);
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, `correction-${uniqueSuffix}${ext}`);
    }
});

// Filtro para aceitar PDF ou imagens como evidência justificativa
const fileFilter = (req, file, cb) => {
    const allowedMimes = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const allowedExts = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname || '').toLowerCase();

    if (allowedMimes.includes(file.mimetype) && allowedExts.includes(ext)) {
        cb(null, true);
    } else {
        cb(new Error('Formato inválido. Apenas PDF ou imagens (JPG, PNG, WEBP) são permitidos como evidência.'), false);
    }
};

const uploadCorrectionEvidence = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 10 * 1024 * 1024 // Limite de 10MB
    }
});

export default uploadCorrectionEvidence;

