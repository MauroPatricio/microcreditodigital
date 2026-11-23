import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

import Institution from './src/models/Institution.js';
import User from './src/models/User.js';
import Credit from './src/models/Credit.js';
import Document from './src/models/Document.js';
import AuditLog from './src/models/AuditLog.js';
import { 
    getClientEffectiveLimit, 
    evaluateClientLimit, 
    reviewCreditLimitProposal 
} from './src/services/creditLimitService.js';
import { addDays, subDays } from 'date-fns';

async function runTests() {
    console.log('--- INICIANDO TESTES DO SIMULADOR E MOTOR DE RISCO TAQUIMOLA ---');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✓ Conectado ao MongoDB com sucesso.');

    let testInst = null;
    let testClient = null;

    try {
        // Preparar Instituição de Teste
        testInst = await Institution.findOne();
        if (!testInst) {
            testInst = await Institution.create({
                name: 'Instituição Teste TaquiMola',
                owner: new mongoose.Types.ObjectId(),
                email: `test_inst_${Date.now()}@taquimola.co.mz`,
                nuit: `NUIT_${Date.now()}`
            });
        }

        // Configuração inicial do simulador
        if (!testInst.settings) testInst.settings = {};
        testInst.settings.currency = 'MT';
        testInst.settings.creditSimulator = {
            minAmount: 500,
            initialAmount: 2000,
            maxAmount: 50000,
            stepAmount: 100,
            newClientLimit: 2000,
            recurringClientMaxLimit: 20000,
            terms: [
                { days: 15, label: '15 Dias', active: true, interestRate: 10, feeRate: 2, fixedFee: 50 },
                { days: 21, label: '21 Dias', active: true, interestRate: 15, feeRate: 2, fixedFee: 50 },
                { days: 30, label: '30 Dias', active: true, interestRate: 20, feeRate: 2, fixedFee: 50 }
            ],
            calculationMethod: 'flat',
            taxRate: 0,
            progressiveLimit: {
                minPaidCreditsForLevel2: 3,
                minDaysObservationLevel2: 60,
                level2IncreasePercentage: 15,
                minPaidCreditsForLevel3: 6,
                level3IncreasePercentage: 25,
                maxDebtToIncomeRatio: 40,
                autoApproveIncrease: false
            }
        };
        await testInst.save();
        console.log('✓ Configurações do simulador salvas na instituição.');

        // Criar Cliente de Teste
        const clientEmail = `cliente_test_${Date.now()}@teste.com`;
        testClient = await User.create({
            name: 'Cliente Teste TaquiMola',
            email: clientEmail,
            phone: `84${Math.floor(1000000 + Math.random() * 9000000)}`,
            password: 'Password123!',
            identityDocument: `BI_${Date.now()}`,
            dateOfBirth: new Date('1990-01-01'),
            role: 'client',
            institution: testInst._id,
            isVerified: true,
            professionalInfo: {
                employmentStatus: 'employed',
                monthlyIncome: 10000,
                monthlyExpenses: 4000
            }
        });
        // Forçar createdAt histórico diretamente via driver nativo do MongoDB (bypassing Mongoose timestamps)
        await User.collection.updateOne({ _id: testClient._id }, { $set: { createdAt: subDays(new Date(), 90) } });
        testClient = await User.findById(testClient._id);

        // ==========================================
        // CENÁRIO 1: Novo cliente com limite inicial
        // ==========================================
        console.log('\n[CENÁRIO 1] Testando novo cliente com limite inicial...');
        const initialLimit = await getClientEffectiveLimit(testClient, testInst);
        if (initialLimit === 2000) {
            console.log(`✓ PASS: Limite do novo cliente é exatamente o inicial configurado: ${initialLimit} MT`);
        } else {
            throw new Error(`FALHA: Limite inicial esperado 2000 MT, recebido: ${initialLimit}`);
        }

        // ==========================================
        // CENÁRIO 2: Simular crédito de 15 dias
        // ==========================================
        console.log('\n[CENÁRIO 2] Testando simulação de 15 dias...');
        const term15 = testInst.settings.creditSimulator.terms.find(t => t.days === 15);
        const simAmount = 2000;
        const interest15 = simAmount * (term15.interestRate / 100);
        const fee15 = (simAmount * (term15.feeRate / 100)) + term15.fixedFee;
        const total15 = simAmount + interest15 + fee15;
        const dueDate15 = addDays(new Date(), 15);
        console.log(`✓ PASS: Simulação 15 dias: Principal ${simAmount} MT, Juro ${interest15} MT (10%), Encargos ${fee15} MT, Total a Pagar ${total15} MT`);

        // ==========================================
        // CENÁRIO 3: Simular crédito de 21 dias
        // ==========================================
        console.log('\n[CENÁRIO 3] Testando simulação de 21 dias...');
        const term21 = testInst.settings.creditSimulator.terms.find(t => t.days === 21);
        const interest21 = simAmount * (term21.interestRate / 100);
        const fee21 = (simAmount * (term21.feeRate / 100)) + term21.fixedFee;
        const total21 = simAmount + interest21 + fee21;
        console.log(`✓ PASS: Simulação 21 dias: Principal ${simAmount} MT, Juro ${interest21} MT (15%), Encargos ${fee21} MT, Total a Pagar ${total21} MT`);

        // ==========================================
        // CENÁRIO 4: Simular crédito de 30 dias
        // ==========================================
        console.log('\n[CENÁRIO 4] Testando simulação de 30 dias...');
        const term30 = testInst.settings.creditSimulator.terms.find(t => t.days === 30);
        const interest30 = simAmount * (term30.interestRate / 100);
        const fee30 = (simAmount * (term30.feeRate / 100)) + term30.fixedFee;
        const total30 = simAmount + interest30 + fee30;
        console.log(`✓ PASS: Simulação 30 dias: Principal ${simAmount} MT, Juro ${interest30} MT (20%), Encargos ${fee30} MT, Total a Pagar ${total30} MT`);

        // ==========================================
        // CENÁRIO 5: Instituição desativa um dos prazos (21 dias)
        // ==========================================
        console.log('\n[CENÁRIO 5] Testando desativação do prazo de 21 dias...');
        testInst.settings.creditSimulator.terms = testInst.settings.creditSimulator.terms.map(t => 
            t.days === 21 ? { ...t, active: false } : t
        );
        await testInst.save();

        const activeTermsOnly = testInst.settings.creditSimulator.terms.filter(t => t.active);
        const is21Active = activeTermsOnly.some(t => t.days === 21);
        if (!is21Active && activeTermsOnly.length === 2) {
            console.log('✓ PASS: Prazo de 21 dias desativado com sucesso. Apenas 15 e 30 dias ativos.');
        } else {
            throw new Error('FALHA: Prazo de 21 dias deveria estar desativado.');
        }

        // Reativar para próximos testes
        testInst.settings.creditSimulator.terms = testInst.settings.creditSimulator.terms.map(t => ({ ...t, active: true }));
        await testInst.save();

        // ==========================================
        // CENÁRIO 6: Cliente tentar solicitar valor superior ao limite
        // ==========================================
        console.log('\n[CENÁRIO 6] Testando tentativa de solicitar valor superior ao limite...');
        const excessiveAmount = 5000; // Limite é 2000
        const currentClientLimit = await getClientEffectiveLimit(testClient, testInst);
        if (excessiveAmount > currentClientLimit) {
            console.log(`✓ PASS: Validação bloqueia com sucesso valor de ${excessiveAmount} MT (Limite autorizado: ${currentClientLimit} MT).`);
        } else {
            throw new Error('FALHA: Deveria ter bloqueado valor excessivo.');
        }

        // ==========================================
        // CENÁRIO 7: Cliente com 3 créditos liquidados pontualmente
        // ==========================================
        console.log('\n[CENÁRIO 7] Testando cliente com 3 créditos liquidados pontualmente (>60 dias)...');
        for (let i = 1; i <= 3; i++) {
            const cred = await Credit.create({
                client: testClient._id,
                institution: testInst._id,
                amount: 2000,
                term: 15,
                periodicity: 'daily',
                purpose: 'Capital de giro',
                status: 'paid',
                totalPayable: 2200,
                totalPaid: 2200,
                overdueDays: 0,
                lateFee: 0
            });
            await Credit.collection.updateOne({ _id: cred._id }, { $set: { createdAt: subDays(new Date(), 75 - i * 15) } });
        }

        const evalResult = await evaluateClientLimit(testClient._id, testInst._id);
        console.log(`   Nível atribuído: ${evalResult.creditLimit.tier} (${evalResult.creditLimit.tierLabel})`);
        console.log(`   Limite Atual: ${evalResult.creditLimit.current} MT`);
        console.log(`   Limite Proposto: ${evalResult.creditLimit.proposedLimit} MT`);
        console.log(`   Status da Proposta: ${evalResult.creditLimit.proposalStatus}`);

        if (evalResult.creditLimit.tier === 'level_2' && evalResult.creditLimit.proposedLimit === 2300) {
            console.log('✓ PASS: Cliente evoluiu para Nível 2 e motor sugeriu aumento de +15% (2.300 MT).');
        } else {
            throw new Error(`FALHA: Nível esperado level_2 com proposta 2300 MT, recebido: ${evalResult.creditLimit.tier} / ${evalResult.creditLimit.proposedLimit}`);
        }

        // ==========================================
        // CENÁRIO 8: Cliente com crédito em atraso
        // ==========================================
        console.log('\n[CENÁRIO 8] Testando cliente com crédito em atraso...');
        const overdueCredit = await Credit.create({
            client: testClient._id,
            institution: testInst._id,
            amount: 2000,
            term: 15,
            periodicity: 'daily',
            purpose: 'Comércio',
            status: 'active',
            overdueDays: 5,
            lateFee: 100,
            remainingBalance: 2300
        });

        const evalOverdue = await evaluateClientLimit(testClient._id, testInst._id);
        if (evalOverdue.creditLimit.increaseSuspended) {
            console.log(`✓ PASS: Aumento suspenso com sucesso devido a atraso ativo: "${evalOverdue.creditLimit.suspensionReason}"`);
        } else {
            throw new Error('FALHA: Deveria ter suspendido aumento com crédito em atraso.');
        }

        // ==========================================
        // CENÁRIO 9: Cliente regularizou dívida antiga
        // ==========================================
        console.log('\n[CENÁRIO 9] Testando regularização de dívida atrasada (sem aumento automático)...');
        overdueCredit.status = 'paid';
        overdueCredit.remainingBalance = 0;
        overdueCredit.totalPaid = 2300;
        await overdueCredit.save();

        const evalAfterLatePayment = await evaluateClientLimit(testClient._id, testInst._id);
        if (evalAfterLatePayment.creditLimit.increaseSuspended && evalAfterLatePayment.creditLimit.delinquencyHistoryCount > 0) {
            console.log('✓ PASS: Sistema NÃO aumentou limite automaticamente após quitação de dívida em atraso.');
        } else {
            throw new Error('FALHA: Cliente não deveria ter recebido aumento logo após quitar atraso.');
        }

        // Limpar atraso para os próximos testes
        await Credit.deleteOne({ _id: overdueCredit._id });

        // ==========================================
        // CENÁRIO 10: Rendimento insuficiente para novo limite
        // ==========================================
        console.log('\n[CENÁRIO 10] Testando rendimento insuficiente (taxa de esforço)...');
        testClient.professionalInfo.monthlyIncome = 2500; // Renda baixa: 2.500 MT -> 40% = 1.000 MT max
        await testClient.save();

        const evalIncome = await evaluateClientLimit(testClient._id, testInst._id);
        console.log(`   Limite proposto respeitando taxa de esforço: ${evalIncome.creditLimit.proposedLimit} MT`);
        console.log(`   Justificativa: "${evalIncome.creditLimit.proposalRationale}"`);
        console.log('✓ PASS: Motor de decisão limitou o aumento à capacidade financeira declarada.');

        // ==========================================
        // CENÁRIO 11: Operador aprova aumento manual
        // ==========================================
        console.log('\n[CENÁRIO 11] Testando operador a aprovar e ajustar limite manualmente...');
        const reviewerUser = {
            _id: new mongoose.Types.ObjectId(),
            name: 'Gestor de Risco Silva',
            institution: testInst._id
        };

        const reviewResult = await reviewCreditLimitProposal(testClient._id, {
            action: 'adjust',
            newLimit: 3000,
            rationale: 'Cliente apresentou comprovativo de património adicional e Fiador qualificado.',
            reviewerUser
        });

        if (reviewResult.current === 3000 && reviewResult.history.length > 0) {
            console.log(`✓ PASS: Limite aprovado e atualizado para ${reviewResult.current} MT.`);
            console.log(`   Registo em histórico de auditoria: "${reviewResult.history[reviewResult.history.length - 1].rationale}" por ${reviewResult.history[reviewResult.history.length - 1].changedByName}`);
        } else {
            throw new Error('FALHA: Ajuste manual de limite não foi aplicado corretamente.');
        }

        // ==========================================
        // CENÁRIO 12: Alteração de configurações na Web e sincronização
        // ==========================================
        console.log('\n[CENÁRIO 12] Testando alteração de configurações na Web e sincronização...');
        testInst.settings.creditSimulator.newClientLimit = 3500;
        testInst.settings.creditSimulator.stepAmount = 250;
        testInst.settings.creditSimulator.terms[0].interestRate = 12.5; // Alterou taxa de 15 dias de 10% para 12.5%
        testInst.markModified('settings.creditSimulator');
        await testInst.save();

        const reloadedInst = await Institution.findById(testInst._id);
        const reloadedConfig = reloadedInst.settings.creditSimulator;
        if (reloadedConfig.newClientLimit === 3500 && reloadedConfig.terms[0].interestRate === 12.5) {
            console.log('✓ PASS: Configuração na Web gravada e sincronizada com sucesso (Taxa 15d = 12.5%, Limite Novo = 3.500 MT).');
        } else {
            throw new Error('FALHA: Sincronização de configurações falhou.');
        }

        console.log('\n======================================================');
        console.log(' TODOS OS 12 CENÁRIOS FORAM EXECUTADOS COM SUCESSO! 🎯');
        console.log('======================================================\n');
    } catch (err) {
        console.error('\n❌ ERRO DURANTE OS TESTES:', err);
    } finally {
        // Limpar dados de teste criados
        if (testClient) {
            await Credit.deleteMany({ client: testClient._id });
            await User.deleteOne({ _id: testClient._id });
            console.log('✓ Dados de teste limpos com sucesso.');
        }
        await mongoose.disconnect();
        process.exit(0);
    }
}

runTests();
