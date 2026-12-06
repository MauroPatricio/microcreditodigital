import multer from 'multer';
import path from 'path';
import fs from 'fs';

// Garantir que a pasta uploads/disbursements existe
const disbursementsDir = path.join(process.cwd(), 'uploads', 'disbursements');
if (!fs.existsSync(disbursementsDir)) {
    fs.mkdirSync(disbursementsDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, disbursementsDir);
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        const ext = path.extname(file.originalname || '').toLowerCase();
        cb(null, `disbursement-${uniqueSuffix}${ext}`);
    }
});

const fileFilter = (req, file, cb) => {
    const allowedMimes = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const allowedExts = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname || '').toLowerCase();

    if (allowedMimes.includes(file.mimetype) && allowedExts.includes(ext)) {
        cb(null, true);
    } else {
        cb(new Error('Formato inválido. Apenas PDF ou imagens (JPG, PNG, WEBP) são permitidos como comprovativo.'), false);
    }
};

const uploadDisbursementProof = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 10 * 1024 * 1024 // Limite de 10MB
    }
});

export default uploadDisbursementProof;
