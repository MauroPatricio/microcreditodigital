import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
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

function parseSheetRowsToTransactions(rows) {
    if (!rows || rows.length < 2) return null;

    const transactions = [];
    let headerIndex = -1;
    let dateCol = -1, descCol = -1, amountCol = -1, typeCol = -1, debitCol = -1, creditCol = -1;

    for (let i = 0; i < Math.min(rows.length, 15); i++) {
        const row = (rows[i] || []).map(c => String(c || '').toLowerCase().trim());
        const dIdx = row.findIndex(c => c.includes('data') || c.includes('date'));
        const debIdx = row.findIndex(c => c.includes('débito') || c.includes('debito') || c.includes('saída') || c.includes('saida'));
        const credIdx = row.findIndex(c => c.includes('crédito') || c.includes('credito') || c.includes('entrada'));
        const aIdx = row.findIndex(c => c.includes('valor') || c.includes('montante') || c.includes('amount'));
        if (dIdx !== -1 && (aIdx !== -1 || debIdx !== -1 || credIdx !== -1)) {
            headerIndex = i;
            dateCol = dIdx;
            amountCol = aIdx;
            debitCol = debIdx;
            creditCol = credIdx;
            descCol = row.findIndex(c => c.includes('desc') || c.includes('detalhe') || c.includes('historico') || c.includes('histórico') || c.includes('narrativa') || c.includes('movimento'));
            typeCol = row.findIndex(c => c.includes('tipo') || c.includes('type') || c.includes('c/d'));
            break;
        }
    }

    if (headerIndex !== -1) {
        for (let r = headerIndex + 1; r < rows.length; r++) {
            const row = rows[r];
            if (!row || !row[dateCol]) continue;
            const parsedDate = parseFlexibleDate(row[dateCol]);
            if (!parsedDate) continue;

            const desc = descCol !== -1 ? String(row[descCol] || 'Movimento') : 'Movimento de Extrato';
            if (debitCol !== -1 || creditCol !== -1) {
                const debVal = debitCol !== -1 ? parseLocalizedMoney(row[debitCol]) : 0;
                const credVal = creditCol !== -1 ? parseLocalizedMoney(row[creditCol]) : 0;
                if (credVal && credVal > 0) {
                    transactions.push({
                        date: parsedDate,
                        formattedDate: formatShortDate(parsedDate),
                        description: desc,
                        type: 'CREDIT',
                        amount: Math.abs(credVal)
                    });
                    continue;
                }
                if (debVal && Math.abs(debVal) > 0) {
                    transactions.push({
                        date: parsedDate,
                        formattedDate: formatShortDate(parsedDate),
                        description: desc,
                        type: 'DEBIT',
                        amount: Math.abs(debVal)
                    });
                    continue;
                }
            }

            if (amountCol !== -1) {
                const rawAmount = parseLocalizedMoney(row[amountCol]);
                if (!rawAmount || rawAmount === 0) continue;
                const typeFlag = typeCol !== -1 ? String(row[typeCol] || '').toLowerCase() : '';
                let isCredit = rawAmount > 0;
                if (typeFlag.includes('d') || typeFlag.includes('deb')) isCredit = false;
                else if (typeFlag.includes('c') || typeFlag.includes('cred')) isCredit = true;
                else if (rawAmount < 0) isCredit = false;

                transactions.push({
                    date: parsedDate,
                    formattedDate: formatShortDate(parsedDate),
                    description: desc,
                    type: isCredit ? 'CREDIT' : 'DEBIT',
                    amount: Math.abs(rawAmount)
                });
            }
        }
    }

    return transactions.length > 0 ? transactions : null;
}

/**
 * Extrai movimentos de arquivos Excel (.xlsx, .xls) ou CSV a partir de caminho ou Buffer
 */
export const extractTransactionsFromSpreadsheet = (filePath) => {
    try {
        const workbook = xlsx.readFile(filePath);
        const firstSheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[firstSheetName];
        const rows = xlsx.utils.sheet_to_json(sheet, { header: 1 });
        return parseSheetRowsToTransactions(rows);
    } catch (e) {
        console.warn('Erro ao processar planilha Excel:', e.message);
        return null;
    }
};

export const extractTransactionsFromSpreadsheetBuffer = (buffer) => {
    try {
        const workbook = xlsx.read(buffer, { type: 'buffer' });
        const firstSheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[firstSheetName];
        const rows = xlsx.utils.sheet_to_json(sheet, { header: 1 });
        return parseSheetRowsToTransactions(rows);
    } catch (e) {
        console.warn('Erro ao processar planilha em memória:', e.message);
        return null;
    }
};

function parseLocalizedMoney(raw) {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
    if (raw === null || raw === undefined) return NaN;
    let s = String(raw).trim().replace(/\s+/g, '');
    if (!s) return NaN;

    let negative = false;
    if (s.startsWith('-')) {
        negative = true;
        s = s.slice(1);
    } else if (s.startsWith('+')) {
        s = s.slice(1);
    } else if (s.startsWith('(') && s.endsWith(')')) {
        negative = true;
        s = s.slice(1, -1);
    }

    s = s.replace(/[^0-9.,]/g, '');
    if (!s) return NaN;

    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma > -1 && lastDot > -1) {
        if (lastComma > lastDot) {
            s = s.replace(/\./g, '').replace(',', '.');
        } else {
            s = s.replace(/,/g, '');
        }
    } else if (lastComma > -1) {
        const after = s.slice(lastComma + 1);
        if (after.length <= 2) {
            s = s.replace(',', '.');
        } else {
            s = s.replace(/,/g, '');
        }
    } else if (lastDot > -1) {
        const after = s.slice(lastDot + 1);
        if (after.length === 3 && s.indexOf('.') !== lastDot) {
            s = s.replace(/\./g, '');
        } else if (after.length === 3 && Number(s.replace(/\./g, '')) >= 1000 && !s.endsWith('.00')) {
            // Ex: 12.500 em formato moçambicano sem casas decimais
            const dotParts = s.split('.');
            if (dotParts.every((p, idx) => idx === 0 || p.length === 3)) {
                s = s.replace(/\./g, '');
            }
        }
    }

    const num = parseFloat(s);
    if (!Number.isFinite(num)) return NaN;
    return negative ? -num : num;
}

function parseFlexibleDate(val) {
    if (val instanceof Date && !isNaN(val.getTime())) return val;
    const str = String(val || '').trim();
    if (!str) return null;

    let m = str.match(/^(\d{2})[\/\-.](\d{2})[\/\-.](\d{2,4})$/);
    if (m) {
        let year = Number(m[3]);
        if (year < 100) year += 2000;
        const month = Number(m[2]) - 1;
        const day = Number(m[1]);
        const d = new Date(year, month, day);
        if (!isNaN(d.getTime()) && d.getMonth() === month && d.getDate() === day) return d;
    }

    m = str.match(/^(\d{4})[\/\-](\d{2})[\/\-](\d{2})$/);
    if (m) {
        const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        if (!isNaN(d.getTime())) return d;
    }

    const fallback = new Date(str);
    return !isNaN(fallback.getTime()) ? fallback : null;
}

function formatShortDate(d) {
    const dt = d instanceof Date ? d : new Date(d);
    if (isNaN(dt.getTime())) return '';
    return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
}

function decodePdfLiteralString(raw) {
    let out = '';
    for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        if (ch !== '\\') {
            out += ch;
            continue;
        }
        i += 1;
        if (i >= raw.length) break;
        const esc = raw[i];
        if (esc === 'n') out += '\n';
        else if (esc === 'r') out += '\r';
        else if (esc === 't') out += '\t';
        else if (esc === 'b' || esc === 'f') out += ' ';
        else if (esc >= '0' && esc <= '7') {
            let oct = esc;
            if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
            if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
            out += String.fromCharCode(parseInt(oct, 8));
        } else {
            out += esc;
        }
    }
    return out;
}

function decodePdfHexString(hex) {
    const clean = hex.replace(/[^0-9a-fA-F]/g, '');
    if (!clean) return '';
    const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
    const bytes = [];
    for (let i = 0; i < padded.length; i += 2) {
        bytes.push(parseInt(padded.slice(i, i + 2), 16));
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        let txt = '';
        for (let i = 2; i + 1 < bytes.length; i += 2) {
            const code = (bytes[i] << 8) | bytes[i + 1];
            if (code >= 32) txt += String.fromCharCode(code);
        }
        return txt;
    }
    if (bytes.length >= 4 && bytes[0] === 0x00 && bytes[1] >= 0x20 && bytes[2] === 0x00) {
        let txt = '';
        for (let i = 0; i + 1 < bytes.length; i += 2) {
            const code = (bytes[i] << 8) | bytes[i + 1];
            if (code >= 32) txt += String.fromCharCode(code);
        }
        return txt;
    }
    return bytes.map((b) => (b >= 32 && b <= 255 ? String.fromCharCode(b) : ' ')).join('');
}

function extractTextFromPdfStreamContent(streamText) {
    const lines = [];
    const textBlockRegex = /BT\b([\s\S]*?)ET\b/g;
    let blockMatch;

    const extractFromChunk = (chunk) => {
        const parts = [];
        const tokenRegex = /\(((?:\\.|[^\\()])*)\)|<([0-9a-fA-F\s]+)>|\b(T\*|TD|Td|Tm)\b/g;
        let tok;
        while ((tok = tokenRegex.exec(chunk)) !== null) {
            if (tok[1] !== undefined) {
                parts.push(decodePdfLiteralString(tok[1]));
            } else if (tok[2] !== undefined) {
                parts.push(decodePdfHexString(tok[2]));
            } else if (tok[3]) {
                if (parts.length > 0) {
                    const line = parts.join(' ').replace(/\s+/g, ' ').trim();
                    if (line) lines.push(line);
                    parts.length = 0;
                }
            }
        }
        if (parts.length > 0) {
            const line = parts.join(' ').replace(/\s+/g, ' ').trim();
            if (line) lines.push(line);
        }
    };

    while ((blockMatch = textBlockRegex.exec(streamText)) !== null) {
        extractFromChunk(blockMatch[1]);
    }

    // Fallback se operadores Tj/TJ estiverem fora de BT/ET
    if (lines.length === 0) {
        const directLines = streamText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
        lines.push(...directLines);
    }

    return lines;
}

function classifyTransactionDirection(lineUpper, amountToken, numericValues, prevBalance) {
    if (/\b(CR|CRED|CREDITO|CRÉDITO)\b|\+$/.test(amountToken) || amountToken.startsWith('+')) {
        return 'CREDIT';
    }
    if (/\b(DB|DEB|DEBITO|DÉBITO)\b|-$/.test(amountToken) || amountToken.startsWith('-')) {
        return 'DEBIT';
    }

    const debitKeywords = [
        'PAGAMENTO', 'COMPRA', 'POS', 'ATM', 'LEVANTAMENTO', 'SAQUE', 'TAXA', 'COMISSAO',
        'COMISSÃO', 'IMPOSTO', 'IVA', 'CREDELEC', 'AGUA', 'ÁGUA', 'DEBITO', 'DÉBITO',
        'RECARGA', 'FATURA', 'SERVICO', 'SERVIÇO', 'TRANSF. P/', 'TRANSF ENV', 'SAIDA', 'SAÍDA'
    ];
    const creditKeywords = [
        'SALARIO', 'SALÁRIO', 'VENCIMENTO', 'DEPOSITO', 'DEPÓSITO', 'RECEBIMENTO', 'RECEBIDO',
        'CREDITO', 'CRÉDITO', 'ENTRADA', 'REMUNERACAO', 'REMUNERAÇÃO', 'REEMBOLSO',
        'ESTORNO', 'ABONO', 'SUBSIDIO', 'SUBSÍDIO'
    ];

    if (prevBalance !== null && numericValues.length >= 2) {
        const candidateAmount = Math.abs(numericValues[numericValues.length - 2]);
        const candidateBalance = numericValues[numericValues.length - 1];
        if (Math.abs((prevBalance + candidateAmount) - candidateBalance) <= 2) {
            return 'CREDIT';
        }
        if (Math.abs((prevBalance - candidateAmount) - candidateBalance) <= 2) {
            return 'DEBIT';
        }
    }

    if (creditKeywords.some((kw) => lineUpper.includes(kw))) return 'CREDIT';
    if (debitKeywords.some((kw) => lineUpper.includes(kw))) return 'DEBIT';

    return null;
}

/**
 * Extrai movimentos reais de um Buffer PDF (suporta streams FlateDecode comprimidos e texto puro)
 */
export const extractTransactionsFromPdfBuffer = (buffer) => {
    if (!buffer || !Buffer.isBuffer(buffer)) return null;

    const rawPdf = buffer.toString('latin1');
    const allLines = [];

    const streamRegex = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;
    let match;
    while ((match = streamRegex.exec(rawPdf)) !== null) {
        const rawStreamBytes = Buffer.from(match[1], 'latin1');
        let decodedText = null;

        try {
            decodedText = zlib.inflateSync(rawStreamBytes).toString('latin1');
        } catch (_e1) {
            try {
                decodedText = zlib.inflateRawSync(rawStreamBytes).toString('latin1');
            } catch (_e2) {
                // Pode ser stream de texto não comprimido
                if (rawStreamBytes.includes(Buffer.from('BT')) || rawStreamBytes.includes(Buffer.from('Tj')) || rawStreamBytes.includes(Buffer.from('TJ'))) {
                    decodedText = rawStreamBytes.toString('latin1');
                }
            }
        }

        if (decodedText) {
            allLines.push(...extractTextFromPdfStreamContent(decodedText));
        }
    }

    // Incluir também eventuais linhas legíveis diretamente no corpo
    if (allLines.length === 0) {
        allLines.push(...rawPdf.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
    }

    // Reconstruir linhas que começam com data mas podem ter valores na linha seguinte
    const mergedLines = [];
    const dateStartRegex = /^(\d{2}[\/\-.]\d{2}[\/\-.]\d{2,4}|\d{4}[\/\-]\d{2}[\/\-]\d{2})\b/;
    const anyDateRegex = /\b(\d{2}[\/\-.]\d{2}[\/\-.]\d{2,4}|\d{4}[\/\-]\d{2}[\/\-]\d{2})\b/;
    const moneyTokenRegex = /[+-]?\d{1,3}(?:[.\s]\d{3})*(?:,\d{2})|[+-]?\d{1,3}(?:,\d{3})*(?:\.\d{2})|[+-]?\d+[.,]\d{2}/g;

    for (let i = 0; i < allLines.length; i++) {
        let line = allLines[i].replace(/\s+/g, ' ').trim();
        if (!line) continue;
        if (dateStartRegex.test(line)) {
            const moneyInLine = line.match(moneyTokenRegex);
            if (!moneyInLine && i + 1 < allLines.length && !dateStartRegex.test(allLines[i + 1])) {
                line = `${line} ${allLines[i + 1].trim()}`;
                i += 1;
                if (!line.match(moneyTokenRegex) && i + 1 < allLines.length && !dateStartRegex.test(allLines[i + 1])) {
                    line = `${line} ${allLines[i + 1].trim()}`;
                    i += 1;
                }
            }
        }
        mergedLines.push(line);
    }

    const transactions = [];
    const seen = new Set();
    let prevBalance = null;

    for (const line of mergedLines) {
        const dateMatch = line.match(anyDateRegex);
        if (!dateMatch) continue;
        const parsedDate = parseFlexibleDate(dateMatch[1]);
        if (!parsedDate) continue;

        const year = parsedDate.getFullYear();
        if (year < 2000 || year > 2100) continue;

        const moneyMatches = line.match(moneyTokenRegex);
        if (!moneyMatches || moneyMatches.length === 0) continue;

        const numericValues = moneyMatches
            .map((tok) => parseLocalizedMoney(tok))
            .filter((n) => Number.isFinite(n) && Math.abs(n) > 0 && Math.abs(n) < 1e9);

        if (numericValues.length === 0) continue;

        // Se houver montante + saldo na linha, o penúltimo número costuma ser o movimento e o último o saldo
        const amountToken = numericValues.length >= 2 ? moneyMatches[moneyMatches.length - 2] : moneyMatches[0];
        const rawAmount = numericValues.length >= 2 ? numericValues[numericValues.length - 2] : numericValues[0];
        const amount = Math.round(Math.abs(rawAmount) * 100) / 100;
        if (amount <= 0) continue;

        const lineUpper = line.toUpperCase();
        if (lineUpper.includes('SALDO ANTERIOR') || lineUpper.includes('SALDO INICIAL') || lineUpper.includes('BALANCE BROUGHT')) {
            prevBalance = numericValues[numericValues.length - 1];
            continue;
        }
        if (lineUpper.includes('SALDO FINAL') || lineUpper.includes('SALDO DISPONIVEL') || lineUpper.includes('SALDO ATUAL')) {
            continue;
        }

        let direction = classifyTransactionDirection(lineUpper, amountToken.toUpperCase(), numericValues, prevBalance);
        if (!direction) {
            direction = rawAmount < 0 ? 'DEBIT' : 'DEBIT';
        }

        if (numericValues.length >= 2) {
            prevBalance = numericValues[numericValues.length - 1];
        }

        const cleanedDesc = line
            .replace(dateMatch[1], '')
            .replace(moneyTokenRegex, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 120) || 'Movimento Bancário';

        const dedupeKey = `${formatShortDate(parsedDate)}|${direction}|${amount}|${cleanedDesc.slice(0, 24)}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        transactions.push({
            date: parsedDate,
            formattedDate: formatShortDate(parsedDate),
            description: cleanedDesc,
            type: direction,
            amount
        });
    }

    return transactions.length > 0 ? transactions : null;
};

function computeMonthsCovered(transactions) {
    const validDates = transactions
        .map((t) => new Date(t.date))
        .filter((d) => !isNaN(d.getTime()))
        .sort((a, b) => a - b);

    if (validDates.length < 2) return 1;
    const minDate = validDates[0];
    const maxDate = validDates[validDates.length - 1];
    const monthDiff = ((maxDate.getFullYear() - minDate.getFullYear()) * 12) + (maxDate.getMonth() - minDate.getMonth()) + 1;
    return Math.max(1, Math.min(12, monthDiff));
}

function buildMonthlyBreakdown(transactions) {
    const byMonth = new Map();
    for (const tx of transactions) {
        const d = new Date(tx.date);
        const key = !isNaN(d.getTime())
            ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
            : 'Movimentos';
        if (!byMonth.has(key)) {
            byMonth.set(key, { month: key, inflows: 0, outflows: 0, net: 0 });
        }
        const entry = byMonth.get(key);
        if (tx.type === 'CREDIT') entry.inflows += tx.amount;
        else entry.outflows += tx.amount;
        entry.net = entry.inflows - entry.outflows;
    }

    return Array.from(byMonth.values())
        .sort((a, b) => a.month.localeCompare(b.month))
        .map((m) => ({
            month: m.month,
            inflows: Math.round(m.inflows),
            outflows: Math.round(m.outflows),
            net: Math.round(m.net)
        }));
}

function evaluateTransactionsWithFormula(transactions, options = {}) {
    const {
        requestedAmount = 5000,
        requestedTerm = 1,
        interestRate = 0.15
    } = options;

    if (!transactions || transactions.length === 0) {
        const termInMonths = requestedTerm > 3 ? Math.max(1, Math.round(requestedTerm / 30) || 1) : Math.max(1, Number(requestedTerm) || 1);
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
            termInMonths,
            estimatedMonthlyInstallment: 0,
            debtToIncomeRatio: null,
            prudentialLimit: 30,
            isEligible: false,
            riskLevel: 'HIGH',
            maxRecommendedInstallment: 0,
            maxRecommendedLoanAmount: 0,
            recommendationMessage: 'Não foi possível extrair movimentos estruturados automaticamente do ficheiro enviado (PDF digitalizado ou imagem requer verificação manual).',
            monthlyBreakdown: [],
            transactionCount: 0
        };
    }

    const credits = transactions.filter(t => t.type === 'CREDIT');
    const debits = transactions.filter(t => t.type === 'DEBIT');

    const totalInflows = Math.round(credits.reduce((sum, t) => sum + t.amount, 0));
    const totalOutflows = Math.round(debits.reduce((sum, t) => sum + t.amount, 0));
    const monthsAnalyzed = computeMonthsCovered(transactions);
    const averageMonthlyIncome = Math.round(totalInflows / monthsAnalyzed);

    // 1. Análise do período de recepção de valores
    const receptionDays = [];
    const significantCredits = credits.filter(c => averageMonthlyIncome > 0 && c.amount >= (averageMonthlyIncome * 0.25));
    significantCredits.forEach(c => {
        const d = new Date(c.date);
        if (!isNaN(d.getDate())) receptionDays.push(d.getDate());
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

    // 2. Cálculo do risco de endividamento pela Regra Prudencial dos 30%
    const termInMonths = requestedTerm > 3 ? Math.max(1, Math.round(requestedTerm / 30) || 1) : Math.max(1, Number(requestedTerm) || 1);
    const totalLoanCost = requestedAmount * (1 + interestRate);
    const estimatedMonthlyInstallment = Math.round(totalLoanCost / termInMonths);

    const rawDebtRatio = averageMonthlyIncome > 0
        ? ((estimatedMonthlyInstallment / averageMonthlyIncome) * 100)
        : 100;
    const debtToIncomeRatio = Math.round(rawDebtRatio * 10) / 10;

    const PRUDENTIAL_LIMIT_PERCENT = 30;
    const maxRecommendedInstallment = Math.round(averageMonthlyIncome * (PRUDENTIAL_LIMIT_PERCENT / 100));
    const maxRecommendedLoanAmount = averageMonthlyIncome > 0
        ? Math.max(1000, Math.round((maxRecommendedInstallment * termInMonths) / (1 + interestRate)))
        : 0;

    // 3. Decisão de elegibilidade e risco pelos movimentos reais
    const netCashFlow = totalInflows - totalOutflows;
    const isEligible = averageMonthlyIncome > 0 && debtToIncomeRatio <= PRUDENTIAL_LIMIT_PERCENT && netCashFlow >= -(totalInflows * 0.1);
    let riskLevel = 'HIGH';
    let recommendationMessage = '';

    if (averageMonthlyIncome <= 0 || totalInflows <= 0) {
        riskLevel = 'HIGH';
        recommendationMessage = `Extrato sem entradas de rendimento identificadas nos movimentos (${transactions.length} movimento(s) lido(s)). Cliente requer validação adicional antes da concessão de crédito.`;
    } else if (isEligible && debtToIncomeRatio <= 18 && netCashFlow >= 0) {
        riskLevel = 'LOW';
        recommendationMessage = `Cliente ELEGÍVEL e CONFIÁVEL com Baixo Risco. Os movimentos reais apontam rendimento médio de ${averageMonthlyIncome.toLocaleString('pt-MZ')} MT/mês (${debtToIncomeRatio}% de taxa de esforço vs limite de 30%) e fluxo líquido positivo (${netCashFlow.toLocaleString('pt-MZ')} MT). Dia de pagamento sugerido: dia ${suggestedPaymentDay}.`;
    } else if (debtToIncomeRatio <= PRUDENTIAL_LIMIT_PERCENT) {
        riskLevel = 'MEDIUM';
        recommendationMessage = `Cliente ELEGÍVEL com Risco Moderado. Rendimento médio mensal de ${averageMonthlyIncome.toLocaleString('pt-MZ')} MT e taxa de esforço de ${debtToIncomeRatio}% (dentro do limite prudencial de 30%). Fluxo líquido observado: ${netCashFlow.toLocaleString('pt-MZ')} MT.`;
    } else {
        riskLevel = 'HIGH';
        recommendationMessage = `RISCO ELEVADO pelos movimentos do extrato. A prestação estimada comprometeria ${debtToIncomeRatio}% da média mensal de entradas (${averageMonthlyIncome.toLocaleString('pt-MZ')} MT), acima do limite prudencial de 30%. Máximo recomendável: ${maxRecommendedLoanAmount.toLocaleString('pt-MZ')} MT.`;
    }

    const monthlyBreakdown = buildMonthlyBreakdown(transactions);

    return {
        analyzed: true,
        requiresManualReview: false,
        analyzedAt: new Date(),
        monthsAnalyzed,
        totalInflows,
        totalOutflows,
        netCashFlow,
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
}

/**
 * Analisa um Buffer de extrato bancário (PDF, Excel ou CSV)
 */
export const analyzeStatementBuffer = async (buffer, fileName = '', mimeType = '', options = {}) => {
    let transactions = null;
    const ext = path.extname(fileName || '').toLowerCase();
    const mime = String(mimeType || '').toLowerCase();

    if (buffer && Buffer.isBuffer(buffer)) {
        if (['.xlsx', '.xls', '.csv'].includes(ext) || mime.includes('spreadsheet') || mime.includes('excel') || mime.includes('csv')) {
            transactions = extractTransactionsFromSpreadsheetBuffer(buffer);
        } else if (ext === '.pdf' || mime === 'application/pdf') {
            transactions = extractTransactionsFromPdfBuffer(buffer);
        }
    }

    return evaluateTransactionsWithFormula(transactions, options);
};

/**
 * Análise Principal de Extrato Bancário e Mapa de Movimentos em ficheiro no disco
 */
export const analyzeStatement = async (filePath, options = {}) => {
    if (!filePath || !fs.existsSync(filePath)) {
        return evaluateTransactionsWithFormula(null, options);
    }

    const ext = path.extname(filePath).toLowerCase();
    const buffer = fs.readFileSync(filePath);
    if (['.xlsx', '.xls', '.csv'].includes(ext)) {
        return evaluateTransactionsWithFormula(extractTransactionsFromSpreadsheetBuffer(buffer), options);
    }
    if (ext === '.pdf') {
        return evaluateTransactionsWithFormula(extractTransactionsFromPdfBuffer(buffer), options);
    }

    return evaluateTransactionsWithFormula(null, options);
};

export default {
    analyzeStatement,
    analyzeStatementBuffer,
    generateHeuristicMovements,
    extractTransactionsFromSpreadsheet,
    extractTransactionsFromSpreadsheetBuffer,
    extractTransactionsFromPdfBuffer
};

