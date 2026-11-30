import multer from 'multer';
import path from 'path';
import fs from 'fs';

// Garantir que a pasta de uploads/collateral existe
const collateralDir = path.join(process.cwd(), 'uploads', 'collateral');
if (!fs.existsSync(collateralDir)) {
    fs.mkdirSync(collateralDir, { recursive: true });
}

// Configuração de armazenamento do multer
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, collateralDir);
    },
    filename: function (req, file, cb) {
        // Gerar nome único: collateral-TIMESTAMP-RANDOM.ext
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname || '').toLowerCase();
        cb(null, 'collateral-' + uniqueSuffix + ext);
    }
});

// Filtro estrito para aceitar apenas imagens seguras (sem SVG/HTML)
const fileFilter = (req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const allowedExts = ['.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname || '').toLowerCase();

    if (allowedMimes.includes(file.mimetype) && allowedExts.includes(ext)) {
        cb(null, true);
    } else {
        cb(new Error('Formato de arquivo inválido. Apenas imagens (JPG, PNG, WEBP) são permitidas.'), false);
    }
};

const uploadCollateral = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 10 * 1024 * 1024 // Limite de 10MB para fotos detalhadas
    }
});

export default uploadCollateral;
