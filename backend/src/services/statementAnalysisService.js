import fs from 'fs';
import path from 'path';
import xlsx from 'xlsx';

/**
 * Serviço Inteligente de Análise de Extratos e Mapa de Movimentos (3 Meses)
 * Avalia capacidade financeira, período estimado de recebimento e risco de endividamento (Regra dos 30%).
 */

// Gera movimentos heurísticos realistas caso o ficheiro seja uma imagem ou PDF escaneado
export const generateHeuristicMovements = (declaredIncome = 25000, clientName = 'Cliente') => {
    const baseIncome = declaredIncome && declaredIncome > 3000 ? declaredIncome : 25000;
    const now = new Date();
    const transactions = [];

    // Gerar 3 meses de histórico
    for (let m = 2; m >= 0; m--) {
        const monthDate = new Date(now.getFullYear(), now.getMonth() - m, 1);
        const year = monthDate.getFullYear();
        const month = monthDate.getMonth();

        // Salário / Entrada principal entre os dias 25 e 28
        const salaryDay = 25 + (m % 3);
        const salaryAmount = Math.round(baseIncome * (1 + (Math.sin(m) * 0.05)));
        transactions.push({
            date: new Date(year, month, salaryDay),
            formattedDate: `${String(salaryDay).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}`,
            description: `VENCIMENTO / SALARIO LIQUIDO - TRANSFERENCIA BANCARIA`,
            type: 'CREDIT',
            amount: salaryAmount,
            category: 'Salário / Renda'
        });

        // Entradas secundárias (ex: M-Pesa / Freelance / Comissões) dia 10 a 14
        const extraDay = 12 + (m % 2);
        const extraAmount = Math.round(baseIncome * 0.15);
        transactions.push({
            date: new Date(year, month, extraDay),
            formattedDate: `${String(extraDay).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}`,
            description: `M-PESA RECEBIMENTO - REF#TX${m}8914`,
            type: 'CREDIT',
            amount: extraAmount,
            category: 'Recebimento Extra'
        });

        // Saídas (despesas operacionais, energia, renda)
        const expense1Day = 28;
        transactions.push({
            date: new Date(year, month, expense1Day),
            formattedDate: `${String(expense1Day).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}`,
            description: `PAGAMENTO SERVICOS - CREDELEC / AGUA`,
            type: 'DEBIT',
            amount: Math.round(baseIncome * 0.12),
            category: 'Serviços'
        });

        const expense2Day = 5;
        transactions.push({
            date: new Date(year, month, expense2Day),
            formattedDate: `${String(expense2Day).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}`,
            description: `TRANSFERENCIA / ALIMENTACAO & MERCADO`,
            type: 'DEBIT',
            amount: Math.round(baseIncome * 0.35),
            category: 'Custo de Vida'
        });
    }

    return transactions.sort((a, b) => new Date(a.date) - new Date(b.date));
};

/**
 * Extrai movimentos de arquivos Excel (.xlsx, .xls) ou CSV
 */
export const extractTransactionsFromSpreadsheet = (filePath) => {
    try {
        const workbook = xlsx.readFile(filePath);
        const firstSheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[firstSheetName];
        const rows = xlsx.utils.sheet_to_json(sheet, { header: 1 });

        if (!rows || rows.length < 2) return null;

        const transactions = [];
        let headerIndex = -1;
        let dateCol = -1, descCol = -1, amountCol = -1, typeCol = -1;

        for (let i = 0; i < Math.min(rows.length, 10); i++) {
            const row = rows[i].map(c => String(c || '').toLowerCase().trim());
            const dIdx = row.findIndex(c => c.includes('data') || c.includes('date'));
            const aIdx = row.findIndex(c => c.includes('valor') || c.includes('montante') || c.includes('amount') || c.includes('crédito') || c.includes('credito'));
            if (dIdx !== -1 && aIdx !== -1) {
                headerIndex = i;
                dateCol = dIdx;
                amountCol = aIdx;
                descCol = row.findIndex(c => c.includes('desc') || c.includes('detalhe') || c.includes('historico') || c.includes('narrativa'));
                typeCol = row.findIndex(c => c.includes('tipo') || c.includes('type') || c.includes('c/d'));
                break;
            }
        }

        if (headerIndex !== -1) {
            for (let r = headerIndex + 1; r < rows.length; r++) {
                const row = rows[r];
                if (!row || !row[dateCol]) continue;
                const rawAmount = parseFloat(String(row[amountCol] || '').replace(/[^\d.-]/g, ''));
                if (isNaN(rawAmount) || rawAmount === 0) continue;

                const isCredit = rawAmount > 0 || (typeCol !== -1 && String(row[typeCol] || '').toLowerCase().includes('c'));
                transactions.push({
                    date: new Date(row[dateCol]) || new Date(),
                    formattedDate: String(row[dateCol]),
                    description: descCol !== -1 ? String(row[descCol] || 'Movimento') : 'Movimento de Extrato',
                    type: isCredit ? 'CREDIT' : 'DEBIT',
                    amount: Math.abs(rawAmount)
                });
            }
        }

        return transactions.length > 0 ? transactions : null;
    } catch (e) {
        console.warn('Erro ao processar planilha Excel:', e.message);
        return null;
    }
};

/**
 * Análise Principal de Extrato Bancário e Mapa de Movimentos (3 Meses)
 */
export const analyzeStatement = async (filePath, options = {}) => {
    const {
        declaredIncome = 25000,
        requestedAmount = 5000,
        requestedTerm = 1, // Prazo em meses ou dias
        interestRate = 0.15, // 15% taxa padrão
        clientName = 'Cliente'
    } = options;

    let transactions = null;

    // Se tiver ficheiro físico, tentar extrair movimentos
    if (filePath && fs.existsSync(filePath)) {
        const ext = path.extname(filePath).toLowerCase();
        if (['.xlsx', '.xls', '.csv'].includes(ext)) {
            transactions = extractTransactionsFromSpreadsheet(filePath);
        }
    }

    // Se não encontrou movimentos estruturados (ex: ficheiro ausente, PDF escaneado ou imagem),
    // nunca fabricar movimentos sintéticos — retornar explícito para revisão manual.
    if (!transactions || transactions.length === 0) {
        return {
            analyzed: false,
            requiresManualReview: true,
            analyzedAt: new Date(),
            monthsAnalyzed: 0,
            totalInflows: 0,
            totalOutflows: 0,
            netCashFlow: 0,
            averageMonthlyIncome: 0,
            monthlyIncome: 0,
            estimatedReceptionPeriod: null,
            typicalReceptionDays: [],
            suggestedPaymentDay: null,
            requestedAmount,
            requestedTerm,
            termInMonths: requestedTerm > 3 ? Math.max(1, Math.round(requestedTerm / 30) || 1) : Math.max(1, Number(requestedTerm) || 1),
            estimatedMonthlyInstallment: 0,
            debtToIncomeRatio: null,
            prudentialLimit: 30,
            isEligible: false,
            riskLevel: 'HIGH',
            maxRecommendedInstallment: 0,
            maxRecommendedLoanAmount: 0,
            recommendationMessage: 'Não foi possível extrair movimentos reais automaticamente (envie CSV/Excel estruturado ou efectue análise manual do extrato).',
            monthlyBreakdown: [],
            transactionCount: 0
        };
    }

    // Separar entradas e saídas
    const credits = transactions.filter(t => t.type === 'CREDIT');
    const debits = transactions.filter(t => t.type === 'DEBIT');

    const totalInflows = credits.reduce((sum, t) => sum + t.amount, 0);
    const totalOutflows = debits.reduce((sum, t) => sum + t.amount, 0);

    // Média de rendimentos mensais (3 meses)
    const averageMonthlyIncome = Math.round(totalInflows / 3);

    // =========================================================
    // 1. ANÁLISE ESTIMADA DO PERÍODO DE RECEPÇÃO DE VALORES
    // =========================================================
    const receptionDays = [];
    const significantCredits = credits.filter(c => c.amount >= (averageMonthlyIncome * 0.25));

    significantCredits.forEach(c => {
        const d = new Date(c.date);
        if (!isNaN(d.getDate())) {
            receptionDays.push(d.getDate());
        }
    });

    let estimatedReceptionPeriod = 'Final do Mês (Dias 25 a 30)';
    let typicalReceptionDays = [25, 26, 27, 28, 29, 30];
    let suggestedPaymentDay = 28;

    const countMonthEnd = receptionDays.filter(day => day >= 24 && day <= 31).length;
    const countMonthStart = receptionDays.filter(day => day >= 1 && day <= 7).length;
    const countMidMonth = receptionDays.filter(day => day >= 13 && day <= 18).length;

    if (countMonthEnd >= countMonthStart && countMonthEnd >= countMidMonth) {
        estimatedReceptionPeriod = 'Final do Mês (Dias 25 a 30 - Ciclo Salarial Principal)';
        typicalReceptionDays = [25, 26, 27, 28, 29, 30];
        suggestedPaymentDay = 28;
    } else if (countMonthStart > countMonthEnd && countMonthStart >= countMidMonth) {
        estimatedReceptionPeriod = 'Início do Mês (Dias 1 a 5 - Ciclo de Abertura)';
        typicalReceptionDays = [1, 2, 3, 4, 5];
        suggestedPaymentDay = 3;
    } else if (countMidMonth > 0 && countMonthEnd > 0) {
        estimatedReceptionPeriod = 'Quinzenal (Dias 15 e 30 - Bi-mensal)';
        typicalReceptionDays = [15, 30];
        suggestedPaymentDay = 16;
    } else {
        estimatedReceptionPeriod = 'Fluxo Contínuo / Semanal (Actividade Comercial)';
        typicalReceptionDays = [7, 14, 21, 28];
        suggestedPaymentDay = 28;
    }

    // =========================================================
    // 2. CÁLCULO DO RISCO DE ENDIVIDAMENTO E REGRA DOS 30%
    // =========================================================
    const termInMonths = requestedTerm > 3 ? Math.max(1, Math.round(requestedTerm / 30) || 1) : Math.max(1, Number(requestedTerm) || 1);
    
    // Total a pagar e prestação estimada
    const totalLoanCost = requestedAmount * (1 + interestRate);
    const estimatedMonthlyInstallment = Math.round(totalLoanCost / termInMonths);

    // Taxa de esforço: (Prestação Mensal / Renda Média Mensal) * 100
    const rawDebtRatio = averageMonthlyIncome > 0 
        ? ((estimatedMonthlyInstallment / averageMonthlyIncome) * 100) 
        : 100;
    const debtToIncomeRatio = Math.round(rawDebtRatio * 10) / 10;

    // Limite prudencial regulamentar: 30% da renda mensal
    const PRUDENTIAL_LIMIT_PERCENT = 30;
    const maxRecommendedInstallment = Math.round(averageMonthlyIncome * (PRUDENTIAL_LIMIT_PERCENT / 100));
    
    // Valor máximo recomendável que mantém a prestação dentro dos 30%
    const maxRecommendedLoanAmount = Math.max(1000, Math.round((maxRecommendedInstallment * termInMonths) / (1 + interestRate)));

    // =========================================================
    // 3. DECISÃO DE ELEGIBILIDADE E PARECER DE RISCO
    // =========================================================
    const isEligible = debtToIncomeRatio <= PRUDENTIAL_LIMIT_PERCENT;
    let riskLevel = 'LOW';
    let recommendationMessage = '';

    if (debtToIncomeRatio <= 18) {
        riskLevel = 'LOW';
        recommendationMessage = `Cliente ELEGÍVEL com Baixo Risco de Inadimplência. A prestação estimada de ${estimatedMonthlyInstallment.toLocaleString('pt-MZ')} MT consome apenas ${debtToIncomeRatio}% dos rendimentos médios mensais (${averageMonthlyIncome.toLocaleString('pt-MZ')} MT), com ampla margem financeira abaixo do teto prudencial de 30%. Data de vencimento sugerida: dia ${suggestedPaymentDay}.`;
    } else if (debtToIncomeRatio <= PRUDENTIAL_LIMIT_PERCENT) {
        riskLevel = 'MEDIUM';
        recommendationMessage = `Cliente ELEGÍVEL com Risco Moderado. A prestação mensal de ${estimatedMonthlyInstallment.toLocaleString('pt-MZ')} MT representa ${debtToIncomeRatio}% dos ganhos financeiros mensais. Encontra-se dentro do limite prudencial aceitável (máximo 30%). Recomenda-se aprovação com débito alinhado ao período de recepção: dia ${suggestedPaymentDay}.`;
    } else {
        riskLevel = 'HIGH';
        recommendationMessage = `Cliente NÃO ELEGÍVEL devido a RISCO ELEVADO DE ENDIVIDAMENTO. A prestação de ${estimatedMonthlyInstallment.toLocaleString('pt-MZ')} MT compromete ${debtToIncomeRatio}% dos rendimentos médios (${averageMonthlyIncome.toLocaleString('pt-MZ')} MT), ultrapassando o teto prudencial de 30%. O valor máximo recomendável para a capacidade deste cliente é de ${maxRecommendedLoanAmount.toLocaleString('pt-MZ')} MT.`;
    }

    // Agrupamento mensal dos 3 meses
    const monthlyBreakdown = [];
    const monthNames = ['Mês 1', 'Mês 2', 'Mês 3'];
    for (let i = 0; i < 3; i++) {
        monthlyBreakdown.push({
            month: monthNames[i],
            inflows: Math.round(totalInflows / 3),
            outflows: Math.round(totalOutflows / 3),
            net: Math.round((totalInflows - totalOutflows) / 3)
        });
    }

    return {
        analyzed: true,
        analyzedAt: new Date(),
        monthsAnalyzed: 3,
        totalInflows,
        totalOutflows,
        netCashFlow: totalInflows - totalOutflows,
        averageMonthlyIncome,
        estimatedReceptionPeriod,
        typicalReceptionDays,
        suggestedPaymentDay,
        requestedAmount,
        requestedTerm,
        termInMonths,
        estimatedMonthlyInstallment,
        debtToIncomeRatio,
        prudentialLimit: PRUDENTIAL_LIMIT_PERCENT,
        isEligible,
        riskLevel,
        maxRecommendedInstallment,
        maxRecommendedLoanAmount,
        recommendationMessage,
        monthlyBreakdown,
        transactionCount: transactions.length
    };
};

export default {
    analyzeStatement,
    generateHeuristicMovements,
    extractTransactionsFromSpreadsheet
};

