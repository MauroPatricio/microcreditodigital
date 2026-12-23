import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import compression from 'compression';
import path from 'path';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import connectDB from './src/config/database.js';

// Routes
import authRoutes from './src/routes/auth.js';
import clientRoutes from './src/routes/clients.js';
import institutionRoutes from './src/routes/institutions.js';
import creditRoutes from './src/routes/credits.js';
import paymentRoutes from './src/routes/payments.js';
import analyticsRoutes from './src/routes/analytics.js';
import reportRoutes from './src/routes/reports.js';
import documentRoutes from './src/routes/documents.js';
import notificationRoutes from './src/routes/notifications.js';
import whatsappRoutes from './src/routes/whatsapp.js';
import healthRoutes from './src/routes/health.js';
import auditRoutes from './src/routes/audit.js';
import commissionRoutes from './src/routes/commissions.js';
import smsRoutes from './src/routes/sms.js';
import contractTemplateRoutes from './src/routes/contractTemplates.js';
import cashflowRoutes from './src/routes/cashflow.js';
import communicationRoutes from './src/routes/communicationRoutes.js';
import confidenceRoutes from './src/routes/confidence.js';
import simulationRoutes from './src/routes/simulations.js';
import contractRoutes from './src/routes/contracts.js';
import userRoutes from './src/routes/users.js';
import roleRoutes from './src/routes/roles.js';
import subscriptionRoutes from './src/routes/subscriptions.js';
import promotionRoutes from './src/routes/promotions.js';
import creditPackageRoutes from './src/routes/creditPackages.js';
import riskRoutes from './src/routes/risk.js';
import esistafeRoutes from './src/routes/esistafe.js';
import ocrRoutes from './src/routes/ocr.js';

import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

// Services
import whatsappService from './src/services/whatsappService.js';
import whatsappJobs from './src/jobs/whatsappJobs.js';
import cronService from './src/services/cronService.js';

// Config
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '.env') });

const app = express();
app.set('trust proxy', 1);

// Security Headers
app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

app.use(compression());

// CORS allowlist configurável via CORS_ORIGINS / CLIENT_URL
const normalizeOrigin = (value) => String(value || '').trim().replace(/\/+$/, '');
const defaultProductionOrigins = [
    'https://microcredito.gestaomodernaonline.com',
    'https://www.microcredito.gestaomodernaonline.com',
    'https://cliente.gestaomodernaonline.com',
    'http://cliente.gestaomodernaonline.com',
    'https://www.cliente.gestaomodernaonline.com'
];
const configuredOrigins = (process.env.CORS_ORIGINS || process.env.CLIENT_URL || '')
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);
const allowedOrigins = new Set([...defaultProductionOrigins, ...configuredOrigins]);

const corsOptions = {
    origin: (origin, callback) => {
        if (!origin) return callback(null, true); // mobile apps / curl / same-origin
        const normalizedOrigin = normalizeOrigin(origin);
        if (allowedOrigins.has(normalizedOrigin)) return callback(null, true);
        if (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.|10\.)/i.test(normalizedOrigin)) {
            return callback(null, true);
        }
        if (configuredOrigins.length === 0 && process.env.NODE_ENV !== 'production') {
            return callback(null, true);
        }
        return callback(null, false);
    },
    credentials: true
};

// Rate Limiting global (500 requisições por 15 minutos por IP)
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 500,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Muitos pedidos a partir deste IP, tente novamente mais tarde.' }
});

// Rate Limiting rigoroso para autenticação (20 requisições por 15 minutos em produção)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 20 : 100,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    message: { success: false, message: 'Demasiadas tentativas de autenticação, tente novamente mais tarde.' }
});

// Middleware (CORS antes do rate limiter para preservar headers em 429 e evitar bloqueio de preflights)
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(globalLimiter);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Ficheiros estáticos públicos limitados estritamente a logótipos institucionais
app.use('/uploads/logos', express.static(path.join(__dirname, 'uploads', 'logos'), {
    setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
    }
}));

// Routes Middleware
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/institutions', institutionRoutes);
app.use('/api/credits', creditRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api/health', healthRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/commissions', commissionRoutes);
app.use('/api/sms', smsRoutes);
app.use('/api/contract-templates', contractTemplateRoutes);
app.use('/api/cashflow', cashflowRoutes);
app.use('/api/communication', communicationRoutes);
app.use('/api/confidence', confidenceRoutes);
app.use('/api/simulations', simulationRoutes);
app.use('/api/contracts', contractRoutes);
app.use('/api/users', userRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/promotions', promotionRoutes);
app.use('/api/credit-packages', creditPackageRoutes);
app.use('/api/risk', riskRoutes);
app.use('/api/esistafe', esistafeRoutes);
app.use('/api/ocr', ocrRoutes);

// Root
app.get('/', (req, res) => {
    res.send(`
    <html>
        <head>
            <title>TaquiMola MicroCrédito Digital API</title>
            <style>
                body { font-family: sans-serif; display: flex; justify-content: center; align-items: center; height: 100vh; background: #0f172a; color: #f8fafc; margin: 0; }
                .container { text-align: center; padding: 2rem; border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; background: #1e293b; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06); }
                .status { color: #10b981; font-weight: bold; }
                h1 { margin-bottom: 0.5rem; }
                p { margin: 0.5rem 0; color: #94a3b8; }
            </style>
        </head>
        <body>
            <div class="container">
                <h1>TaquiMola MicroCrédito Digital API</h1>
                <p>Status: <span class="status">OPERATIONAL</span></p>
                <p>Version: 1.0.0</p>
            </div>
        </body>
    </html>
    `);
});

// Error Handling Middleware
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({
        success: false,
        message: 'Erro interno do servidor',
        error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
});

const PORT = process.env.PORT || 4000;
let server;

const startServer = async () => {
    await connectDB();

    // Start Services
    try {
        import('./src/services/communicationService.js')
            .then(m => m.default.seedTemplates())
            .catch(err => console.warn('Aviso ao semear templates de comunicação:', err.message));
        whatsappService.initializeClient();
        console.log('   ✓ Serviços de Comunicação e WhatsApp iniciados');
    } catch (error) {
        console.error('Falha ao iniciar serviços de comunicação:', error);
    }

    server = app.listen(PORT, () => {
        console.log(`\nServidor ativo na porta ${PORT}`);
        console.log(`Ambiente: ${process.env.NODE_ENV || 'development'}`);
        cronService.start();
    });
};

if (process.env.NODE_ENV !== 'test') {
    startServer().catch((err) => {
        console.error('Falha crítica no arranque do servidor:', err);
        process.exit(1);
    });
}

const shutdown = async (signal) => {
    console.log(`\n[${signal}] A encerrar servidor graciosamente...`);
    if (server) {
        server.close(async () => {
            try {
                await mongoose.connection.close();
            } catch (_) {}
            process.exit(0);
        });
    } else {
        try {
            await mongoose.connection.close();
        } catch (_) {}
        process.exit(0);
    }
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
    console.error('[UnhandledRejection]', reason);
});
process.on('uncaughtException', (err) => {
    console.error('[UncaughtException]', err);
    if (process.env.NODE_ENV === 'production') {
        shutdown('UNCAUGHT_EXCEPTION');
    }
});

export default app;
