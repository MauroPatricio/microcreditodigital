const MOZAMBIQUE_SPECIAL_DATES = {
    '01-01': { title: 'Feliz Ano Novo!', message: 'Desejamos um ano próspero e cheio de realizações.', emoji: '🎉', bg: '#eff6ff', border: '#bfdbfe', color: '#1d4ed8' },
    '02-03': { title: 'Dia dos Heróis Moçambicanos', message: 'Homenagem aos heróis que lutaram pela liberdade de Moçambique.', emoji: '🇲🇿', bg: '#fef2f2', border: '#fecaca', color: '#b91c1c' },
    '03-08': { title: 'Dia Internacional da Mulher', message: 'Celebramos a força, dedicação e conquistas das mulheres.', emoji: '💐', bg: '#fdf2f8', border: '#fbcfe8', color: '#be185d' },
    '04-07': { title: 'Dia da Mulher Moçambicana', message: 'Um brinde à coragem e contributo das mulheres moçambicanas.', emoji: '🌸', bg: '#fdf2f8', border: '#fbcfe8', color: '#be185d' },
    '05-01': { title: 'Dia Internacional do Trabalhador', message: 'Valorizamos o seu esforço e trabalho diário.', emoji: '💼', bg: '#ecfdf5', border: '#a7f3d0', color: '#047857' },
    '06-01': { title: 'Dia Internacional da Criança', message: 'Celebramos o futuro, a alegria e a esperança das nossas crianças.', emoji: '🎈', bg: '#fffbeb', border: '#fde68a', color: '#b45309' },
    '06-25': { title: 'Dia da Independência Nacional', message: 'Parabéns Moçambique! Celebramos a nossa independência.', emoji: '🇲🇿', bg: '#ecfdf5', border: '#a7f3d0', color: '#047857' },
    '09-07': { title: 'Dia da Vitória (Acordos de Lusaka)', message: 'Data histórica rumo à soberania de Moçambique.', emoji: '🇲🇿', bg: '#eff6ff', border: '#bfdbfe', color: '#1d4ed8' },
    '09-25': { title: 'Dia das Forças Armadas de Moçambique', message: 'Reconhecimento e respeito pela defesa da pátria.', emoji: '🎖️', bg: '#f0fdf4', border: '#bbf7d0', color: '#15803d' },
    '10-04': { title: 'Dia da Paz e Reconciliação', message: 'Celebramos a paz, a união e a harmonia em Moçambique.', emoji: '🕊️', bg: '#eff6ff', border: '#bfdbfe', color: '#1d4ed8' },
    '12-25': { title: 'Feliz Natal e Dia da Família!', message: 'Desejamos paz, saúde e alegria junto da sua família.', emoji: '🎄', bg: '#fef2f2', border: '#fecaca', color: '#b91c1c' },
    '12-31': { title: 'Véspera de Ano Novo!', message: 'Que o novo ano traga prosperidade, saúde e novos projetos.', emoji: '✨', bg: '#f5f3ff', border: '#ddd6fe', color: '#6d28d9' },
};

export function getTodaySpecialDate(user = null, refDate = new Date()) {
    const mm = String(refDate.getMonth() + 1).padStart(2, '0');
    const dd = String(refDate.getDate()).padStart(2, '0');
    const key = `${mm}-${dd}`;

    // 1) Aniversário do utilizador tem prioridade
    if (user?.dateOfBirth) {
        const dob = new Date(user.dateOfBirth);
        if (!isNaN(dob.getTime())) {
            const dobMm = String(dob.getMonth() + 1).padStart(2, '0');
            const dobDd = String(dob.getDate()).padStart(2, '0');
            if (`${dobMm}-${dobDd}` === key) {
                const firstName = (user.name || '').trim().split(' ')[0];
                return {
                    title: firstName ? `Feliz Aniversário, ${firstName}!` : 'Feliz Aniversário!',
                    message: 'A equipa TaquiMola deseja-lhe muita saúde, alegrias e sucesso.',
                    emoji: '🎂',
                    bg: '#fffbeb',
                    border: '#fde68a',
                    color: '#b45309',
                    dateLabel: `${dd}/${mm}`,
                };
            }
        }
    }

    // 2) Datas comemorativas e feriados nacionais
    const special = MOZAMBIQUE_SPECIAL_DATES[key];
    if (special) {
        return {
            ...special,
            dateLabel: `${dd}/${mm}`,
        };
    }

    return null;
}
