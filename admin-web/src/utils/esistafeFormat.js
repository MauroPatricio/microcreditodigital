export function formatCurrency(value) {
    const num = Number(value || 0);
    return `${new Intl.NumberFormat('pt-MZ', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(num)} MT`;
}

export function formatDate(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString('pt-MZ');
}

export function formatDateTime(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleString('pt-MZ', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export function computeAgeFromISO(value) {
    if (!value) return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - d.getFullYear();
    const m = today.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < d.getDate())) age--;
    return age;
}

export function normalizeFixationStatus(row) {
    if (!row) return 'PENDENTE';
    if (row.operatingType === 'D' || row.fixationStatus === 'CANCELADO') return 'CANCELADO';
    if (row.fixationStatus === '100') return '100';
    if (!row.fixationStatus || row.fixationStatus === 'PENDENTE') return 'PENDENTE';
    return row.fixationStatus;
}

export function formatFixationStatus(status) {
    if (!status || status === 'PENDENTE') return 'Pendente';
    if (status === '100') return 'Fixado (Sucesso)';
    if (status === 'CANCELADO') return 'Cancelado';
    if (status === 'REJEITADO') return 'Rejeitado';
    return `Erro (${status})`;
}

export function formatGrantMethod(method) {
    const map = {
        bank_transfer: 'Transferência Bancária',
        cheque: 'Cheque',
        cash: 'Numerário',
        mpesa: 'M-Pesa',
        emola: 'e-Mola',
    };
    return map[method] || method || '—';
}

export function downloadCSV(filename, content) {
    const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

export function getApiError(err, fallback = 'Ocorreu um erro ao processar o pedido.') {
    return err?.response?.data?.message || err?.message || fallback;
}

/**
 * Calcula o período de fixação e-SISTAFE sempre a iniciar em N+1 (mês seguinte ao actual),
 * contando `installments` meses consecutivos com viragem automática de ano (12 meses/ano).
 * Ex.: em 12/2026 com 6 meses => startDate: "012027" ("2027-01"), endDate: "062027" ("2027-06").
 */
export function computeFixationPeriod(installments = 1, refDate = new Date()) {
    const base = refDate instanceof Date && !Number.isNaN(refDate.getTime()) ? refDate : new Date();
    const count = Math.max(1, parseInt(installments, 10) || 1);
    const startTotalMonths = base.getFullYear() * 12 + base.getMonth() + 1;
    const endTotalMonths = startTotalMonths + count - 1;

    const toMMYYYY = (total) => {
        const year = Math.floor(total / 12);
        const month = (total % 12) + 1;
        return `${String(month).padStart(2, '0')}${year}`;
    };
    const toYYYYMM = (total) => {
        const year = Math.floor(total / 12);
        const month = (total % 12) + 1;
        return `${year}-${String(month).padStart(2, '0')}`;
    };

    return {
        startDate: toMMYYYY(startTotalMonths),
        endDate: toMMYYYY(endTotalMonths),
        startMonthInput: toYYYYMM(startTotalMonths),
        endMonthInput: toYYYYMM(endTotalMonths),
    };
}

/**
 * A partir de um mês inicial (YYYY-MM) e quantidade de meses, calcula o mês final (YYYY-MM)
 * contabilizando 12 meses por ano de forma inclusiva (ex.: 2027-01 + 6 meses => 2027-06).
 */
export function computeEndMonthFromStart(startMonthInput, installments = 1) {
    const match = String(startMonthInput || '').trim().match(/^(\d{4})-(0[1-9]|1[0-2])$/);
    if (!match) {
        return computeFixationPeriod(installments).endMonthInput;
    }
    const year = parseInt(match[1], 10);
    const monthIndex = parseInt(match[2], 10) - 1;
    const count = Math.max(1, parseInt(installments, 10) || 1);
    const endTotalMonths = year * 12 + monthIndex + count - 1;
    const endYear = Math.floor(endTotalMonths / 12);
    const endMonth = (endTotalMonths % 12) + 1;
    return `${endYear}-${String(endMonth).padStart(2, '0')}`;
}
