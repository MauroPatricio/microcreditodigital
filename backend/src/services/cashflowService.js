import mongoose from 'mongoose';
import CashTransaction from '../models/CashTransaction.js';
import Institution from '../models/Institution.js';

const toObjectId = (id) => (id && mongoose.Types.ObjectId.isValid(id) ? new mongoose.Types.ObjectId(id) : id);

/**
 * Calcula o saldo atual da instituição com base no saldo inicial configurado
 * e no histórico completo de transações de caixa (entradas e saídas).
 *
 * @param {String|ObjectId} institutionId - ID da Instituição
 * @param {Date} [upToDate=null] - Data limite para calcular o saldo. Se não for passada, calcula até o momento atual.
 * @returns {Promise<Number>} - Saldo atual do caixa
 */
export const getCurrentBalance = async (institutionId, upToDate = null) => {
    const instObjId = toObjectId(institutionId);
    const institution = await Institution.findById(instObjId).select('settings.initialBalance');
    const baseInitialBalance = institution?.settings?.initialBalance || 0;

    const matchQuery = { institution: instObjId };
    if (upToDate) {
        matchQuery.date = { $lt: upToDate };
    }

    const transactions = await CashTransaction.aggregate([
        { $match: matchQuery },
        {
            $group: {
                _id: null,
                totalEntradas: {
                    $sum: { $cond: [{ $eq: ['$type', 'entrada'] }, '$amount', 0] }
                },
                totalSaidas: {
                    $sum: { $cond: [{ $eq: ['$type', 'saida'] }, '$amount', 0] }
                }
            }
        }
    ]);

    const totalEntradas = transactions[0]?.totalEntradas || 0;
    const totalSaidas = transactions[0]?.totalSaidas || 0;

    return Math.round((baseInitialBalance + totalEntradas - totalSaidas) * 100) / 100;
};

/**
 * Regista uma transação validada no fluxo de caixa da instituição.
 */
export const registerTransaction = async ({
    institution,
    type,
    category,
    amount,
    description,
    reference = '',
    paymentMethod = 'dinheiro',
    date = new Date(),
    createdBy = null
}) => {
    const numericAmount = Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
    if (!institution) {
        throw new Error('Instituição é obrigatória para registar movimento de caixa.');
    }
    if (!['entrada', 'saida'].includes(type)) {
        throw new Error(`Tipo de movimento inválido: ${type}`);
    }
    if (!numericAmount || numericAmount <= 0 || isNaN(numericAmount)) {
        throw new Error('O montante da transação deve ser superior a zero.');
    }

    return await CashTransaction.create({
        institution,
        type,
        category,
        amount: numericAmount,
        description,
        reference,
        paymentMethod,
        date,
        createdBy
    });
};

export default {
    getCurrentBalance,
    registerTransaction
};
