import multer from 'multer';
import path from 'path';
import fs from 'fs';

const signedContractsDir = path.join(process.cwd(), 'uploads', 'contracts', 'signed');
if (!fs.existsSync(signedContractsDir)) {
    fs.mkdirSync(signedContractsDir, { recursive: true });
}

const allowedExts = ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'];
const allowedMimes = [
    'application/pdf',
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif'
];

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, signedContractsDir);
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        const ext = path.extname(file.originalname || '').toLowerCase();
        const safeExt = allowedExts.includes(ext) ? ext : (file.mimetype === 'application/pdf' ? '.pdf' : '.jpg');
        cb(null, `signed-contract-${uniqueSuffix}${safeExt}`);
    }
});

const fileFilter = (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();

    const isValidMime = allowedMimes.includes(mime);
    const isOctetWithValidExt = mime === 'application/octet-stream' && allowedExts.includes(ext);
    const isValidExt = !ext || allowedExts.includes(ext);

    if ((isValidMime && isValidExt) || isOctetWithValidExt) {
        cb(null, true);
    } else {
        cb(new Error('Formato inválido. Envie o contrato assinado em PDF ou imagem (JPG, PNG, WEBP, HEIC).'), false);
    }
};

const uploadSignedContract = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 15 * 1024 * 1024 // Limite de 15MB
    }
});

export default uploadSignedContract;
