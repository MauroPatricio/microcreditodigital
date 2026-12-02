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
