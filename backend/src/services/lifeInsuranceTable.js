// Tabela de Seguro de Vida e Cálculo de Crédito com Retenção na Fonte (padrão TQM)

export const LIFE_INSURANCE_TABLE = [
    // 20 - 25
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 6000, maxRangeRequestedAmount: 14999.99, insuranceValue: 180.0 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 15000, maxRangeRequestedAmount: 30000, insuranceValue: 297.2 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 30001, maxRangeRequestedAmount: 45000, insuranceValue: 332.73 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 45001, maxRangeRequestedAmount: 60000, insuranceValue: 1198.84 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 60001, maxRangeRequestedAmount: 75000, insuranceValue: 1270.59 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 75001, maxRangeRequestedAmount: 90000, insuranceValue: 1342.24 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 90001, maxRangeRequestedAmount: 115000, insuranceValue: 1413.89 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 115001, maxRangeRequestedAmount: 130000, insuranceValue: 1533.3 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 130001, maxRangeRequestedAmount: 145000, insuranceValue: 1604.95 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 145001, maxRangeRequestedAmount: 160000, insuranceValue: 1676.59 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 160001, maxRangeRequestedAmount: 175000, insuranceValue: 1748.24 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 175001, maxRangeRequestedAmount: 190000, insuranceValue: 1819.89 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 190001, maxRangeRequestedAmount: 215000, insuranceValue: 2010.95 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 215001, maxRangeRequestedAmount: 230000, insuranceValue: 2082.6 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 230001, maxRangeRequestedAmount: 250000, insuranceValue: 2178.13 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 250001, maxRangeRequestedAmount: 265000, insuranceValue: 2249.78 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 265001, maxRangeRequestedAmount: 280000, insuranceValue: 2321.43 },
    { minAge: 20, maxAge: 25, minRangeRequestedAmount: 280001, maxRangeRequestedAmount: 300000, insuranceValue: 2416.96 },

    // 26 - 30
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 6000, maxRangeRequestedAmount: 14999.99, insuranceValue: 185.0 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 15000, maxRangeRequestedAmount: 30000, insuranceValue: 299.89 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 30001, maxRangeRequestedAmount: 45000, insuranceValue: 338.4 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 45001, maxRangeRequestedAmount: 60000, insuranceValue: 745.63 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 60001, maxRangeRequestedAmount: 75000, insuranceValue: 830.87 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 75001, maxRangeRequestedAmount: 90000, insuranceValue: 907.89 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 90001, maxRangeRequestedAmount: 115000, insuranceValue: 984.92 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 115001, maxRangeRequestedAmount: 130000, insuranceValue: 1113.3 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 130001, maxRangeRequestedAmount: 145000, insuranceValue: 1190.33 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 145001, maxRangeRequestedAmount: 160000, insuranceValue: 1267.36 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 160001, maxRangeRequestedAmount: 175000, insuranceValue: 1344.39 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 175001, maxRangeRequestedAmount: 190000, insuranceValue: 1421.42 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 190001, maxRangeRequestedAmount: 215000, insuranceValue: 1626.83 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 215001, maxRangeRequestedAmount: 230000, insuranceValue: 1703.86 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 230001, maxRangeRequestedAmount: 250000, insuranceValue: 1806.56 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 250001, maxRangeRequestedAmount: 265000, insuranceValue: 1883.59 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 265001, maxRangeRequestedAmount: 280000, insuranceValue: 1960.62 },
    { minAge: 26, maxAge: 30, minRangeRequestedAmount: 280001, maxRangeRequestedAmount: 300000, insuranceValue: 2063.33 },

    // 31 - 35
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 6000, maxRangeRequestedAmount: 14999.99, insuranceValue: 190.0 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 15000, maxRangeRequestedAmount: 30000, insuranceValue: 303.5 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 30001, maxRangeRequestedAmount: 45000, insuranceValue: 345.63 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 45001, maxRangeRequestedAmount: 60000, insuranceValue: 775.52 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 60001, maxRangeRequestedAmount: 75000, insuranceValue: 859.77 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 75001, maxRangeRequestedAmount: 90000, insuranceValue: 944.03 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 90001, maxRangeRequestedAmount: 115000, insuranceValue: 1028.28 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 115001, maxRangeRequestedAmount: 130000, insuranceValue: 1168.71 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 130001, maxRangeRequestedAmount: 145000, insuranceValue: 1252.96 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 145001, maxRangeRequestedAmount: 160000, insuranceValue: 1337.22 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 160001, maxRangeRequestedAmount: 175000, insuranceValue: 1421.47 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 175001, maxRangeRequestedAmount: 190000, insuranceValue: 1505.73 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 190001, maxRangeRequestedAmount: 215000, insuranceValue: 1730.41 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 215001, maxRangeRequestedAmount: 230000, insuranceValue: 1814.66 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 230001, maxRangeRequestedAmount: 250000, insuranceValue: 1927.0 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 250001, maxRangeRequestedAmount: 265000, insuranceValue: 2011.25 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 265001, maxRangeRequestedAmount: 280000, insuranceValue: 2095.5 },
    { minAge: 31, maxAge: 35, minRangeRequestedAmount: 280001, maxRangeRequestedAmount: 300000, insuranceValue: 2207.83 },

    // 36 - 40
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 6000, maxRangeRequestedAmount: 14999.99, insuranceValue: 195.0 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 15000, maxRangeRequestedAmount: 30000, insuranceValue: 309.42 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 30001, maxRangeRequestedAmount: 45000, insuranceValue: 357.47 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 45001, maxRangeRequestedAmount: 60000, insuranceValue: 811.03 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 60001, maxRangeRequestedAmount: 75000, insuranceValue: 907.13 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 75001, maxRangeRequestedAmount: 90000, insuranceValue: 1003.22 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 90001, maxRangeRequestedAmount: 115000, insuranceValue: 1099.31 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 115001, maxRangeRequestedAmount: 130000, insuranceValue: 1252.47 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 130001, maxRangeRequestedAmount: 145000, insuranceValue: 1355.56 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 145001, maxRangeRequestedAmount: 160000, insuranceValue: 1451.66 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 160001, maxRangeRequestedAmount: 175000, insuranceValue: 1547.75 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 175001, maxRangeRequestedAmount: 190000, insuranceValue: 1643.84 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 190001, maxRangeRequestedAmount: 215000, insuranceValue: 1900.09 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 215001, maxRangeRequestedAmount: 230000, insuranceValue: 2124.31 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 230001, maxRangeRequestedAmount: 250000, insuranceValue: 2124.31 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 250001, maxRangeRequestedAmount: 265000, insuranceValue: 2220.41 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 265001, maxRangeRequestedAmount: 280000, insuranceValue: 2316.51 },
    { minAge: 36, maxAge: 40, minRangeRequestedAmount: 280001, maxRangeRequestedAmount: 300000, insuranceValue: 2444.64 },

    // 41 - 45
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 6000, maxRangeRequestedAmount: 14999.99, insuranceValue: 205.0 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 15000, maxRangeRequestedAmount: 30000, insuranceValue: 318.42 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 30001, maxRangeRequestedAmount: 45000, insuranceValue: 375.46 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 45001, maxRangeRequestedAmount: 60000, insuranceValue: 865.0 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 60001, maxRangeRequestedAmount: 75000, insuranceValue: 979.08 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 75001, maxRangeRequestedAmount: 90000, insuranceValue: 1093.16 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 90001, maxRangeRequestedAmount: 115000, insuranceValue: 1207.25 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 115001, maxRangeRequestedAmount: 130000, insuranceValue: 1391.38 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 130001, maxRangeRequestedAmount: 145000, insuranceValue: 1511.56 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 145001, maxRangeRequestedAmount: 160000, insuranceValue: 1625.55 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 160001, maxRangeRequestedAmount: 175000, insuranceValue: 1739.63 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 175001, maxRangeRequestedAmount: 190000, insuranceValue: 1853.71 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 190001, maxRangeRequestedAmount: 215000, insuranceValue: 2157.93 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 215001, maxRangeRequestedAmount: 230000, insuranceValue: 2424.13 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 230001, maxRangeRequestedAmount: 250000, insuranceValue: 2424.13 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 250001, maxRangeRequestedAmount: 265000, insuranceValue: 2538.22 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 265001, maxRangeRequestedAmount: 280000, insuranceValue: 2652.31 },
    { minAge: 41, maxAge: 45, minRangeRequestedAmount: 280001, maxRangeRequestedAmount: 300000, insuranceValue: 2804.43 },

    // 46 - 50
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 6000, maxRangeRequestedAmount: 14999.99, insuranceValue: 220.0 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 15000, maxRangeRequestedAmount: 30000, insuranceValue: 333.79 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 30001, maxRangeRequestedAmount: 45000, insuranceValue: 406.21 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 45001, maxRangeRequestedAmount: 60000, insuranceValue: 957.25 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 60001, maxRangeRequestedAmount: 75000, insuranceValue: 1102.08 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 75001, maxRangeRequestedAmount: 90000, insuranceValue: 1246.91 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 90001, maxRangeRequestedAmount: 115000, insuranceValue: 1391.75 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 115001, maxRangeRequestedAmount: 130000, insuranceValue: 1633.13 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 130001, maxRangeRequestedAmount: 145000, insuranceValue: 1777.97 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 145001, maxRangeRequestedAmount: 160000, insuranceValue: 1922.8 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 160001, maxRangeRequestedAmount: 175000, insuranceValue: 2067.63 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 175001, maxRangeRequestedAmount: 190000, insuranceValue: 2357.3 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 190001, maxRangeRequestedAmount: 215000, insuranceValue: 2598.68 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 215001, maxRangeRequestedAmount: 230000, insuranceValue: 2936.63 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 230001, maxRangeRequestedAmount: 250000, insuranceValue: 2936.63 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 250001, maxRangeRequestedAmount: 265000, insuranceValue: 3081.46 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 265001, maxRangeRequestedAmount: 280000, insuranceValue: 3226.29 },
    { minAge: 46, maxAge: 50, minRangeRequestedAmount: 280001, maxRangeRequestedAmount: 300000, insuranceValue: 3419.41 },

    // 51 - 55
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 6000, maxRangeRequestedAmount: 14999.99, insuranceValue: 240.0 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 15000, maxRangeRequestedAmount: 30000, insuranceValue: 357.62 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 30001, maxRangeRequestedAmount: 45000, insuranceValue: 453.87 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 45001, maxRangeRequestedAmount: 60000, insuranceValue: 1100.24 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 60001, maxRangeRequestedAmount: 75000, insuranceValue: 1292.73 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 75001, maxRangeRequestedAmount: 90000, insuranceValue: 1485.23 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 90001, maxRangeRequestedAmount: 115000, insuranceValue: 1677.72 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 115001, maxRangeRequestedAmount: 130000, insuranceValue: 1998.55 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 130001, maxRangeRequestedAmount: 145000, insuranceValue: 2191.04 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 145001, maxRangeRequestedAmount: 160000, insuranceValue: 2383.54 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 160001, maxRangeRequestedAmount: 175000, insuranceValue: 2576.06 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 175001, maxRangeRequestedAmount: 190000, insuranceValue: 2768.53 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 190001, maxRangeRequestedAmount: 215000, insuranceValue: 3281.85 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 215001, maxRangeRequestedAmount: 230000, insuranceValue: 3281.85 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 230001, maxRangeRequestedAmount: 250000, insuranceValue: 3731.0 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 250001, maxRangeRequestedAmount: 265000, insuranceValue: 3923.5 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 265001, maxRangeRequestedAmount: 280000, insuranceValue: 4116.0 },
    { minAge: 51, maxAge: 55, minRangeRequestedAmount: 280001, maxRangeRequestedAmount: 300000, insuranceValue: 4372.65 },

    // 56 - 60
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 6000, maxRangeRequestedAmount: 14999.99, insuranceValue: 260.0 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 15000, maxRangeRequestedAmount: 30000, insuranceValue: 359.37 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 30001, maxRangeRequestedAmount: 45000, insuranceValue: 529.36 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 45001, maxRangeRequestedAmount: 60000, insuranceValue: 1326.71 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 60001, maxRangeRequestedAmount: 75000, insuranceValue: 1594.7 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 75001, maxRangeRequestedAmount: 90000, insuranceValue: 1862.68 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 90001, maxRangeRequestedAmount: 115000, insuranceValue: 2130.67 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 115001, maxRangeRequestedAmount: 130000, insuranceValue: 2577.31 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 130001, maxRangeRequestedAmount: 145000, insuranceValue: 2845.3 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 145001, maxRangeRequestedAmount: 160000, insuranceValue: 3113.28 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 160001, maxRangeRequestedAmount: 175000, insuranceValue: 3381.27 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 175001, maxRangeRequestedAmount: 190000, insuranceValue: 3649.26 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 190001, maxRangeRequestedAmount: 215000, insuranceValue: 4363.89 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 215001, maxRangeRequestedAmount: 230000, insuranceValue: 4631.87 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 230001, maxRangeRequestedAmount: 250000, insuranceValue: 4989.19 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 250001, maxRangeRequestedAmount: 265000, insuranceValue: 5257.17 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 265001, maxRangeRequestedAmount: 280000, insuranceValue: 5525.15 },
    { minAge: 56, maxAge: 60, minRangeRequestedAmount: 280001, maxRangeRequestedAmount: 300000, insuranceValue: 5882.46 },
];

export const DEFAULT_PAYROLL_CREDIT_CONFIG = {
    creditMinValue: 6000,
    creditMaxValue: 300000,
    installmentsMinLimit: 6,
    installmentsMaxLimit: 60,
    monthlyInterestRate: 3,
    annualInterestRate: 36,
    administrativeCosts: 150,
};

export function lookupLifeInsurance(age, requestedAmount) {
    const safeAge = Math.min(60, Math.max(20, Number(age) || 30));
    const found = LIFE_INSURANCE_TABLE.find(
        (row) =>
            safeAge >= row.minAge &&
            safeAge <= row.maxAge &&
            requestedAmount >= row.minRangeRequestedAmount &&
            requestedAmount <= row.maxRangeRequestedAmount
    );
    if (found) return found.insuranceValue;
    return Number((requestedAmount * 0.015).toFixed(2));
}

export function calculatePayrollCreditTerms({ requestedAmount, installments, netSalary, age, config = {} }) {
    const cfg = { ...DEFAULT_PAYROLL_CREDIT_CONFIG, ...config };
    const amount = Number(requestedAmount);
    const months = Number(installments);
    const salary = Number(netSalary);
    const empAge = Number(age) || 30;

    if (!amount || amount < cfg.creditMinValue || amount > cfg.creditMaxValue) {
        throw new Error(`O montante solicitado deve estar entre ${cfg.creditMinValue} MT e ${cfg.creditMaxValue} MT.`);
    }
    if (!months || months < cfg.installmentsMinLimit || months > cfg.installmentsMaxLimit) {
        throw new Error(`O número de prestações deve estar entre ${cfg.installmentsMinLimit} e ${cfg.installmentsMaxLimit} meses.`);
    }
    if (!salary || salary <= 0) {
        throw new Error('O salário líquido deve ser maior que zero.');
    }

    const lifeInsurance = lookupLifeInsurance(empAge, amount);
    const r = cfg.monthlyInterestRate / 100;
    const nominalPayment = r > 0
        ? Math.round(amount / ((1 - Math.pow(1 + r, -months)) / r))
        : Math.round(amount / months);
    const totalAdminPerMonth = Math.round((cfg.administrativeCosts * months + lifeInsurance) / months);
    const monthlyPayment = Math.round(nominalPayment + totalAdminPerMonth);
    const updatedValue = monthlyPayment * months;
    const netCredit = Number((amount - lifeInsurance).toFixed(2));
    const maxAllowedMonthlyPayment = Number((salary / 3).toFixed(2));
    const effortRate = Number(((monthlyPayment / salary) * 100).toFixed(2));
    const affordable = monthlyPayment <= salary / 3;

    return {
        requestedAmount: amount,
        installments: months,
        netSalary: salary,
        age: empAge,
        monthlyInterestRate: cfg.monthlyInterestRate,
        annualInterestRate: cfg.annualInterestRate,
        administrativeCosts: cfg.administrativeCosts,
        lifeInsurance,
        nominalPayment,
        monthlyPayment,
        updatedValue,
        netCredit,
        maxAllowedMonthlyPayment,
        effortRate,
        affordable,
        creditMinValue: cfg.creditMinValue,
        creditMaxValue: cfg.creditMaxValue,
        installmentsMinLimit: cfg.installmentsMinLimit,
        installmentsMaxLimit: cfg.installmentsMaxLimit,
    };
}
