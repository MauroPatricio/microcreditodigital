import mongoose from 'mongoose';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ler package.json
const packageJsonParams = JSON.parse(
    readFileSync(path.join(__dirname, '../../package.json'), 'utf-8')
);

// Obter status do sistema
export const getSystemStatus = async (req, res) => {
    try {
        const uptimeSeconds = process.uptime();
        const days = Math.floor(uptimeSeconds / (3600 * 24));
        const hours = Math.floor((uptimeSeconds % (3600 * 24)) / 3600);
        const minutes = Math.floor((uptimeSeconds % 3600) / 60);
        const seconds = Math.floor(uptimeSeconds % 60);
        const uptimeString = `${days > 0 ? days + 'd ' : ''}${hours}h ${minutes}m ${seconds}s`;

        const dbStates = {
            0: 'disconnected',
            1: 'connected',
            2: 'connecting',
            3: 'disconnecting',
        };
        const readyState = mongoose.connection.readyState;
        const dbState = dbStates[readyState] || 'unknown';
        const isDbConnected = readyState === 1;

        res.status(isDbConnected ? 200 : 503).json({
            success: isDbConnected,
            data: {
                status: isDbConnected ? 'online' : 'degraded',
                uptime: uptimeString,
                uptimeSeconds: Math.floor(uptimeSeconds),
                database: {
                    status: dbState
                },
                version: packageJsonParams.version,
                timestamp: new Date().toISOString()
            }
        });
    } catch (error) {
        res.status(503).json({
            success: false,
            message: 'Serviço indisponível'
        });
    }
};
