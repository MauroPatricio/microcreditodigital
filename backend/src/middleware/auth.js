import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Institution from '../models/Institution.js';

// Middleware para verificar JWT token
export const protect = async (req, res, next) => {
    try {
        let token;

        // Aceitar token apenas via header Authorization: Bearer <token>
        if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
            token = req.headers.authorization.split(' ')[1];
        }

        if (!token) {
            return res.status(401).json({
                success: false,
                message: 'Não autorizado. Token não fornecido.'
            });
        }

        try {
            // Verificar token
            const decoded = jwt.verify(token, process.env.JWT_SECRET);

            // Buscar usuário e popular instituições
            req.user = await User.findById(decoded.id)
                .populate('institution')
                .populate('activeInstitution');

            if (!req.user) {
                return res.status(401).json({
                    success: false,
                    message: 'Usuário não encontrado'
                });
            }

            if (decoded.tv !== undefined && (req.user.tokenVersion || 0) !== decoded.tv) {
                return res.status(401).json({
                    success: false,
                    message: 'Sessão expirada ou revogada. Faça login novamente.'
                });
            }

            if (req.user.isBlocked) {
                return res.status(403).json({
                    success: false,
                    message: 'Usuário bloqueado. Contate o suporte.'
                });
            }

            if (req.user.isActive === false) {
                return res.status(403).json({
                    success: false,
                    message: req.user.inactivationReason || 'A sua conta foi inativada por falta de validação no prazo de 7 dias.'
                });
            }

            if (req.user.mustChangePassword) {
                const reqPath = (req.originalUrl || req.url || '').split('?')[0];
                const allowedPaths = [
                    '/api/auth/first-access-change-password',
                    '/api/auth/me',
                    '/api/auth/logout'
                ];
                if (!allowedPaths.some(p => reqPath.startsWith(p))) {
                    return res.status(403).json({
                        success: false,
                        mustChangePassword: true,
                        message: 'É obrigatório definir uma nova palavra-passe no primeiro acesso antes de utilizar o sistema.'
                    });
                }
            }

            // Lógica Multi-Tenant: Priorizar activeInstitution para Owners e Super Admins
            if (req.user.role === 'owner' || req.user.role === 'super_admin') {
                const headerInstId = req.headers['x-institution-id'] || req.query.institutionId;
                if (headerInstId && req.user.role === 'super_admin') {
                    req.institution = await Institution.findById(headerInstId);
                } else {
                    req.institution = req.user.activeInstitution || req.user.institution;
                }

                // Se for super_admin e ainda não tiver nenhuma instituição ativa selecionada,
                // usar por padrão a primeira instituição ativa do sistema como contexto operacional
                if (req.user.role === 'super_admin' && !req.institution) {
                    req.institution = await Institution.findOne({ isActive: true });
                }
            } else {
                req.institution = req.user.institution;
            }

            if (req.institution) {
                // Se estiver populado é um objeto com _id, se não é o próprio ID (string/ObjectId)
                req.institutionId = req.institution._id || req.institution;
                if (!req.user.institution) {
                    req.user.institution = req.institution;
                }
            }

            next();
        } catch (error) {
            return res.status(401).json({
                success: false,
                message: 'Token inválido ou expirado'
            });
        }
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Erro no servidor',
            error: process.env.NODE_ENV === 'production' ? undefined : error.message
        });
    }
};

// Middleware para verificar roles específicos
export const authorize = (...roles) => {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: `Acesso negado. Role '${req.user.role}' não tem permissão.`
            });
        }
        next();
    };
};

// Gerar JWT token
export const generateToken = (id, tokenVersion = 0) => {
    return jwt.sign({ id, tv: tokenVersion }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRE || '1h'
    });
};

// Gerar refresh token
export const generateRefreshToken = (id, tokenVersion = 0) => {
    return jwt.sign({ id, tv: tokenVersion }, process.env.JWT_REFRESH_SECRET, {
        expiresIn: process.env.JWT_REFRESH_EXPIRE || '7d'
    });
};

// Verificar refresh token
export const verifyRefreshToken = (token) => {
    try {
        return jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    } catch (error) {
        return null;
    }
};
