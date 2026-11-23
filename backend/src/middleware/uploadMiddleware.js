import multer from 'multer';
import path from 'path';
import fs from 'fs';

// Garantir que a pasta de uploads/logos existe
const logosDir = path.join(process.cwd(), 'uploads', 'logos');
if (!fs.existsSync(logosDir)) {
    fs.mkdirSync(logosDir, { recursive: true });
}

// Configuração de armazenamento do multer
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, logosDir);
    },
    filename: function (req, file, cb) {
        // Gerar nome único: logo-TIMESTAMP-RANDOM.ext
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, 'logo-' + uniqueSuffix + ext);
    }
});

// Filtro para aceitar apenas formatos de imagem válidos
const fileFilter = (req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/svg+xml', 'image/gif'];
    const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.svg', '.gif'];
    const ext = path.extname(file.originalname).toLowerCase();

    if (allowedMimes.includes(file.mimetype) || file.mimetype.startsWith('image/') || allowedExts.includes(ext)) {
        cb(null, true);
    } else {
        cb(new Error(`Formato de imagem inválido (${ext || file.mimetype}). Use formatos válidos: PNG, JPG, JPEG, WEBP ou SVG.`), false);
    }
};

const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024 // Limite de 5MB
    }
});

export default upload;
