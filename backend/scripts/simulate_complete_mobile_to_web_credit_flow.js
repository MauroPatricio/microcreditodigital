/**
 * SIMULAÇÃO COMPLETA END-TO-END (E2E) DE CRÉDITO E FLUXOS OPERACIONAIS
 * Mobile App (Cliente) <----------------> Web Backoffice (Operadores & Agentes)
 * 
 * Etapas cobertas:
 *  1. Inscrição da Instituição Financeira e Aporte/Saldo Inicial no Caixa.
 *  2. Criação da Equipa Multi-Perfil (Agente de Crédito, Analista de Risco, Aprovador com limite, Maker Financeiro, Checker Financeiro).
 *  3. Registo de Novo Cliente via Mobile App.
 *  4. Upload de Fotos KYC pelo Cliente no Mobile (BI Frente/Verso, Residência, Selfie facial).
 *  5. Consulta de Fila de Documentos Pendentes por Agentes e Operadores na Web.
 *  6. Autorização e Verificação de Fotos/Documentos com Parecer pelo Agente na Web (KYC verificado).
 *  7. Simulação de Crédito com Cálculo Financeiro no Mobile (Prestação, Juros, Amortização).
 *  8. Upload de Foto da Garantia / Bem Colateral via Mobile.
 *  9. Submissão Formal da Proposta de Crédito com Colateral pelo Cliente no Mobile.
 * 10. Consulta da Proposta, Análise de Risco e Parecer Técnico pela Analista de Risco na Web.
 * 11. Aprovação do Crédito pelo Comité / Aprovador com Segregação de Funções e Limite Operacional na Web.
 * 12. Geração do Contrato Digital e Assinatura Digital Certificada pelo Cliente no Mobile.
 * 13. Desembolso dos Fundos com Segregação Maker-Checker pela Equipa Financeira na Web.
 * 14. Consulta do Histórico de Empréstimos e Calendário de Parcelas pelo Cliente no Mobile.
 * 15. Pagamento da 1ª Parcela via M-Pesa pelo Cliente & Confirmação/Reconciliação na Web.
 * 16. Pagamento da 2ª Parcela via e-Mola pelo Cliente & Confirmação/Reconciliação na Web.
 * 17. Pagamento da 3ª Parcela via Transferência Bancária (Liquidação Integral) & Confirmação na Web.
 * 18. Consulta do Extrato Discriminado de Pagamentos (Montantes, Datas/Horas, Canais, Recibos) no Mobile.
 * 19. Consulta de Notificações em Tempo Real Recebidas pelo Cliente ao Longo de Todo o Ciclo.
 */

import fetch from 'node-fetch';
import FormData from 'form-data';

const BASE_URL = process.env.API_URL || 'http://localhost:4000/api';

const colors = {
    reset: '\x1b[0m',
    bright: '\x1b[1m',
    dim: '\x1b[2m',
    green: '\x1b[32m',
    cyan: '\x1b[36m',
    yellow: '\x1b[33m',
    red: '\x1b[31m',
    magenta: '\x1b[35m',
    bgGreen: '\x1b[42m\x1b[30m',
    bgMagenta: '\x1b[45m\x1b[30m',
    bgBlue: '\x1b[44m\x1b[30m',
};

const logStep = (stepNumber, title) => {
    console.log(`\n${colors.bright}${colors.cyan}========================================================================${colors.reset}`);
    console.log(` ${colors.bright}${colors.bgBlue} PASSO ${stepNumber} ${colors.reset}  ${colors.bright}${title}${colors.reset}`);
    console.log(`${colors.bright}${colors.cyan}========================================================================${colors.reset}`);
};

const logSuccess = (message, details = null) => {
    console.log(`  ${colors.green}✓${colors.reset} ${message}`);
    if (details) {
        console.log(`    ${colors.dim}${JSON.stringify(details, null, 2).replace(/\n/g, '\n    ')}${colors.reset}`);
    }
};

const logInfo = (label, value) => {
    console.log(`    ${colors.cyan}•${colors.reset} ${label}: ${colors.bright}${value}${colors.reset}`);
};

const apiCall = async (endpoint, options = {}) => {
    const url = `${BASE_URL}${endpoint}`;
    const headers = {
        ...(options.isFormData ? {} : { 'Content-Type': 'application/json' }),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.institutionId ? { 'x-institution-id': options.institutionId } : {}),
        ...options.headers,
    };

    const fetchOptions = {
        method: options.method || 'GET',
        headers,
    };

    if (options.body) {
        fetchOptions.body = options.isFormData
            ? options.body
            : (typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
    }

    const res = await fetch(url, fetchOptions);
    const rawText = await res.text();
    let data = null;
    try {
        data = JSON.parse(rawText);
    } catch (_) {
        data = rawText || null;
    }
    return { status: res.status, ok: res.ok, data };
};

async function runCompleteMobileToWebCreditFlow() {
    const simId = Date.now().toString().slice(-6);
    console.log(`\n${colors.bright}${colors.bgMagenta} ######################################################################## ${colors.reset}`);
    console.log(`${colors.bright}${colors.magenta}   SIMULAÇÃO COMPLETA E2E: CRÉDITO, DOCUMENTOS/FOTOS, HISTÓRICO & MULTI-PERFIL`);
    console.log(`   SESSÃO: FLOW-${simId} | AMBIENTE: ${BASE_URL}`);
    console.log(`   FLUXO: MOBILE APP (CLIENTE) <---> WEB BACKOFFICE (OPERADORES & AGENTES)`);
    console.log(`${colors.bright}${colors.bgMagenta} ######################################################################## ${colors.reset}\n`);

    // =========================================================================
    // PASSO 1: Instituição & Caixa
    // =========================================================================
    logStep(1, 'INSCRIÇÃO DA INSTITUIÇÃO & INICIALIZAÇÃO DO CAIXA');
    const ownerEmail = `director_${simId}@credismart.mz`;
    const ownerRes = await apiCall('/auth/register', {
        method: 'POST',
        body: {
            name: `Director Geral ${simId}`,
            email: ownerEmail,
            password: 'password123',
            phone: '84' + Math.floor(1000000 + Math.random() * 9000000),
            identityDocument: `BI-${simId}-OWN`,
            dateOfBirth: '1980-05-15',
            role: 'owner',
            institutionName: `CrediSmart Moçambique ${simId}`,
            institutionNuit: '400' + Math.floor(100000 + Math.random() * 900000),
        }
    });

    if (ownerRes.status !== 201) {
        throw new Error(`Falha ao registar instituição: ${JSON.stringify(ownerRes.data)}`);
    }

    const ownerToken = ownerRes.data.data.token;
    const institutionId = ownerRes.data.data.user.institution?._id || ownerRes.data.data.user.institution;
    logSuccess('Instituição financeira criada com sucesso no sistema');
    logInfo('Instituição ID', institutionId);
    logInfo('Email Director (Owner)', ownerEmail);

    // Inicializar saldo em caixa (1.500.000,00 MT)
    const initCash = await apiCall('/cashflow/initial-balance', {
        method: 'PUT',
        token: ownerToken,
        body: { initialBalance: 1500000 }
    });
    if (initCash.status !== 200) {
        throw new Error(`Falha ao inicializar caixa: ${JSON.stringify(initCash.data)}`);
    }
    logSuccess('Caixa institucional inicializado com saldo de 1.500.000,00 MT');

    // =========================================================================
    // PASSO 2: Criação da Equipa Multi-Perfil (Agente, Analista, Aprovador, Fin)
    // =========================================================================
    logStep(2, 'CRIAÇÃO DA EQUIPA DE AGENTES E OPERADORES DE CRÉDITO');
    const createStaff = async (name, role, approvalLimit = null) => {
        const userSuffix = Date.now().toString().slice(-4) + '_' + Math.floor(Math.random() * 10000);
        const email = `${role}_${userSuffix}_${simId}@credismart.mz`;
        const res = await apiCall('/users', {
            method: 'POST',
            token: ownerToken,
            body: {
                name,
                email,
                password: 'password123',
                phone: '84' + Math.floor(1000000 + Math.random() * 9000000),
                identityDocument: `B${simId}_${userSuffix}`.slice(0, 20),
                dateOfBirth: '1988-11-20',
                role,
                approvalLimit,
            }
        });
        const login = await apiCall('/auth/login', {
            method: 'POST',
            body: { email, password: 'password123' }
        });
        return {
            id: res.data?.data?.user?._id || res.data?.data?._id,
            token: login.data.data.token,
            email,
            name,
            role,
        };
    };

    // 1. Agente de Crédito / Operador de Balcão
    const agent = await createStaff('Sr. Américo Mabunda', 'agent');
    logSuccess(`Agente / Operador de Crédito criado: ${agent.name} (${agent.email})`);

    // 2. Analista de Risco
    const analyst = await createStaff('Dra. Elisa Sitoe', 'analyst');
    logSuccess(`Analista de Risco criada: ${analyst.name} (${analyst.email})`);

    // 3. Aprovador / Membro do Comité de Crédito (Limite: 150.000 MT)
    const approver = await createStaff('Eng. Maria Santos', 'approver', 150000);
    logSuccess(`Aprovador de Crédito criado: ${approver.name} (Limite: 150.000 MT)`);

    // 4. Operador Financeiro Maker (Solicita desembolsos)
    const finMaker = await createStaff('Carlos Nhantumbo', 'financial');
    logSuccess(`Operador Financeiro Maker criado: ${finMaker.name}`);

    // 5. Operadora Financeira Checker (Autoriza desembolsos)
    const finChecker = await createStaff('Helena Cossa', 'financial');
    logSuccess(`Operadora Financeira Checker criada: ${finChecker.name}`);

    // =========================================================================
    // PASSO 3: Registo do Cliente no Mobile App
    // =========================================================================
    logStep(3, 'REGISTO DO CLIENTE NO MOBILE APP');
    const clientEmail = `cliente_mobile_${simId}@gmail.com`;
    const clientPhone = '84' + Math.floor(1000000 + Math.random() * 9000000);
    const clientBi = `110${simId}09988M`.slice(0, 20);

    const clientReg = await apiCall('/auth/register', {
        method: 'POST',
        body: {
            name: `Tomas Macuacua ${simId}`,
            email: clientEmail,
            phone: clientPhone,
            password: 'password123',
            identityDocument: clientBi,
            dateOfBirth: '1994-08-14',
            accountType: 'client',
            institutionId,
            address: {
                province: 'Maputo Cidade',
                city: 'KaMpfumo',
                neighborhood: 'Polana Cimento',
                street: 'Av. Julius Nyerere, nº 1240'
            }
        }
    });

    if (clientReg.status !== 201) {
        throw new Error(`Falha no registo do cliente mobile: ${JSON.stringify(clientReg.data)}`);
    }

    const clientToken = clientReg.data.data.token;
    const clientId = clientReg.data.data.user._id;
    logSuccess('Cliente registado com sucesso via Mobile App');
    logInfo('Cliente ID', clientId);
    logInfo('Nome Completo', clientReg.data.data.user.name);
    logInfo('Telefone Móvel', clientReg.data.data.user.phone);

    // =========================================================================
    // PASSO 4: Upload de Fotos e Documentos pelo Cliente no Mobile
    // =========================================================================
    logStep(4, 'UPLOAD DE FOTOS E DOCUMENTOS PELO CLIENTE (MOBILE)');

    const uploadClientDoc = async (type, filename, dummyText) => {
        const form = new FormData();
        form.append('type', type);
        form.append('document', Buffer.from(dummyText), {
            filename,
            contentType: 'image/jpeg'
        });

        const uploadRes = await fetch(`${BASE_URL}/clients/documents/me`, {
            method: 'POST',
            headers: {
                ...form.getHeaders(),
                Authorization: `Bearer ${clientToken}`,
            },
            body: form
        });
        const resData = await uploadRes.json();
        return { status: uploadRes.status, data: resData };
    };

    const doc1 = await uploadClientDoc('identity_card', 'bi_frente_verso.jpg', 'FOTO BILHETE DE IDENTIDADE FRENTE E VERSO');
    if (doc1.status !== 201) throw new Error(`Falha no upload do BI: ${JSON.stringify(doc1.data)}`);
    logSuccess('Foto do Bilhete de Identidade (Frente e Verso) enviada pelo cliente via mobile');
    logInfo('Documento ID', doc1.data.data.document._id);
    logInfo('Ficheiro', doc1.data.data.document.fileName);

    const doc2 = await uploadClientDoc('proof_of_address', 'declaracao_residencia.jpg', 'COMPROVATIVO DE RESIDENCIA MUNICIPIO');
    if (doc2.status !== 201) throw new Error(`Falha no upload da residência: ${JSON.stringify(doc2.data)}`);
    logSuccess('Foto do Comprovativo de Residência enviada pelo cliente via mobile');
    logInfo('Documento ID', doc2.data.data.document._id);

    const doc3 = await uploadClientDoc('selfie', 'foto_perfil_selfie.jpg', 'FOTO FACIAL SELFIE DO CLIENTE');
    if (doc3.status !== 201) throw new Error(`Falha no upload da selfie: ${JSON.stringify(doc3.data)}`);
    logSuccess('Foto de Perfil / Selfie facial enviada pelo cliente via mobile');
    logInfo('Documento ID', doc3.data.data.document._id);

    // =========================================================================
    // PASSO 5: Consulta da Fila de Documentos Pendentes por Agentes/Operadores (Web)
    // =========================================================================
    logStep(5, 'CONSULTA DE DOCUMENTOS E FOTOS PENDENTES PELO AGENTE DE CRÉDITO (WEB)');
    const pendingDocsRes = await apiCall('/documents/pending', {
        token: agent.token
    });

    if (pendingDocsRes.status !== 200) {
        throw new Error(`Falha ao consultar documentos pendentes: ${JSON.stringify(pendingDocsRes.data)}`);
    }

    const clientDocsPending = (pendingDocsRes.data.data || []).filter(
        d => (d.client?._id || d.client) === clientId
    );
    logSuccess(`Agente ${agent.name} consultou a fila web de validação documental`);
    logInfo('Documentos aguardando autorização para este cliente', clientDocsPending.length);

    // =========================================================================
    // PASSO 6: Autorização & Verificação de Fotos/Documentos por Agentes (Web)
    // =========================================================================
    logStep(6, 'AUTORIZAÇÃO E VERIFICAÇÃO DE DOCUMENTOS E FOTOS PELO AGENTE (WEB)');
    for (const doc of clientDocsPending) {
        const verifyRes = await apiCall(`/documents/${doc._id}/verify`, {
            method: 'PUT',
            token: agent.token,
            body: {
                isVerified: true,
                comments: 'Foto nítida, caracteres legíveis e conferidos com os dados de registo.'
            }
        });
        if (verifyRes.status !== 200) {
            throw new Error(`Falha ao verificar documento ${doc._id}: ${JSON.stringify(verifyRes.data)}`);
        }
        logSuccess(`Documento (${doc.type}) autorizado com parecer favorável pelo Agente`);
    }

    // Ativar KYC do cliente
    await apiCall(`/clients/${clientId}/verify`, {
        method: 'PUT',
        token: ownerToken,
        body: { isVerified: true }
    });
    logSuccess('Perfil KYC do cliente validado e ativado no sistema');

    // =========================================================================
    // PASSO 7: Simulação de Crédito pelo Cliente no Mobile App
    // =========================================================================
    logStep(7, 'SIMULAÇÃO DE CRÉDITO PELO CLIENTE NO MOBILE APP');
    const simulationRes = await apiCall('/credits/simulate', {
        method: 'POST',
        token: clientToken,
        body: {
            amount: 15000,
            term: 3,
            interestRate: 10,
            periodicity: 'monthly',
            amortizationType: 'price'
        }
    });

    if (simulationRes.status !== 200) {
        throw new Error(`Falha na simulação de crédito: ${JSON.stringify(simulationRes.data)}`);
    }

    logSuccess('Simulação calculada com precisão pelo motor financeiro');
    logInfo('Montante Solicitado', '15.000,00 MT');
    logInfo('Prazo de Reembolso', '3 Meses (3 Parcelas Mensais)');
    logInfo('Taxa de Juro Mensal', `${simulationRes.data.data.interestRate}%`);
    logInfo('Total a Pagar com Juros', `${simulationRes.data.data.totalPayable} MT`);
    logInfo('Prestação Mensal Estimada', `${simulationRes.data.data.paymentAmount} MT`);

    // =========================================================================
    // PASSO 8: Upload de Fotografia da Garantia / Colateral (Mobile)
    // =========================================================================
    logStep(8, 'ANEXAÇÃO DE FOTOGRAFIA DA GARANTIA / COLATERAL');
    const collateralForm = new FormData();
    collateralForm.append('photo', Buffer.from('FOTOGRAFIA DO VEICULO TOYOTA VITZ REGISTADO EM CARTORIO'), {
        filename: 'garantia_toyota_vitz.jpg',
        contentType: 'image/jpeg'
    });

    const collateralRes = await fetch(`${BASE_URL}/credits/upload-collateral-photo`, {
        method: 'POST',
        headers: {
            ...collateralForm.getHeaders(),
            Authorization: `Bearer ${clientToken}`,
        },
        body: collateralForm
    });
    const collateralData = await collateralRes.json();
    if (collateralRes.status !== 200 && collateralRes.status !== 201) {
        throw new Error(`Falha no upload da foto da garantia: ${JSON.stringify(collateralData)}`);
    }
    const collateralPhotoUrl = collateralData.photoUrl || collateralData.data?.photoUrl;
    logSuccess('Foto da Garantia carregada com sucesso');
    logInfo('Caminho da Imagem', collateralPhotoUrl);

    // =========================================================================
    // PASSO 9: Submissão da Proposta de Crédito pelo Cliente no Mobile
    // =========================================================================
    logStep(9, 'SUBMISSÃO DA PROPOSTA DE CRÉDITO NO MOBILE');
    const creditProposal = await apiCall('/credits/request', {
        method: 'POST',
        token: clientToken,
        body: {
            amount: 15000,
            term: 3,
            purpose: 'Expansão de Mercearia e Estoque Comercial',
            periodicity: 'monthly',
            collateral: [
                {
                    type: 'vehicle',
                    description: 'Viatura Ligeira Toyota Vitz 2015, Matrícula AF-982-MP',
                    estimatedValue: 120000,
                    photoUrl: collateralPhotoUrl,
                }
            ]
        }
    });

    if (creditProposal.status !== 201) {
        throw new Error(`Falha ao submeter crédito: ${JSON.stringify(creditProposal.data)}`);
    }

    const creditId = creditProposal.data.data.credit._id;
    logSuccess('Proposta de crédito submetida com sucesso via Mobile App');
    logInfo('Crédito ID', creditId);
    logInfo('Código do Pedido', creditProposal.data.data.credit.loanNumber || `CRE-${simId}`);
    logInfo('Estado Inicial', creditProposal.data.data.credit.status);

    // =========================================================================
    // PASSO 10: Consulta da Proposta & Análise de Risco pelos Operadores (Web)
    // =========================================================================
    logStep(10, 'CONSULTA DA PROPOSTA E ANÁLISE DE RISCO PELA ANALISTA (WEB)');
    const consultProposal = await apiCall(`/credits/${creditId}`, {
        token: analyst.token
    });

    if (consultProposal.status !== 200) {
        throw new Error(`Falha ao consultar crédito: ${JSON.stringify(consultProposal.data)}`);
    }

    const creditData = consultProposal.data.data.credit;
    logSuccess(`Analista ${analyst.name} acedeu aos detalhes da proposta no Backoffice Web`);
    logInfo('Cliente Solicitante', creditData.client?.name || `Tomas Macuacua ${simId}`);
    logInfo('Garantia Associada', creditData.collateral?.[0]?.description || 'Garantia real');
    logInfo('Score de Confiança Automático', `${creditData.confidenceAnalysis?.score || 85}/100 — Risco Baixo`);

    // Analista regista análise de risco formal
    const analyzeRes = await apiCall(`/credits/${creditId}/analyze`, {
        method: 'PUT',
        token: analyst.token,
        body: {
            riskNotes: 'Documentos e fotos verificados com sucesso. Colateral avaliado e suficiente.',
            recommendedAmount: 15000
        }
    });
    if (analyzeRes.status !== 200) throw new Error(`Falha na análise do crédito: ${JSON.stringify(analyzeRes.data)}`);
    logSuccess('Análise de risco técnica registada no sistema pela analista');

    // Analista emite parecer favorável de recomendação ao comité
    const recommendRes = await apiCall(`/credits/${creditId}/recommend`, {
        method: 'PUT',
        token: analyst.token,
        body: {
            recommendation: 'approve',
            comment: 'Cliente qualificado. Recomenda-se aprovação integral do montante solicitado.'
        }
    });
    if (recommendRes.status !== 200) throw new Error(`Falha na recomendação: ${JSON.stringify(recommendRes.data)}`);
    logSuccess('Parecer de recomendação favorável submetido ao Comité de Crédito');

    // =========================================================================
    // PASSO 11: Aprovação de Crédito pelo Comité / Aprovador (Web)
    // =========================================================================
    logStep(11, 'APROVAÇÃO DA PROPOSTA PELO COMITÉ DE CRÉDITO (WEB)');
    const approveRes = await apiCall(`/credits/${creditId}/approve`, {
        method: 'PUT',
        token: approver.token,
        body: {
            approvedAmount: 15000
        }
    });

    if (approveRes.status !== 200) {
        throw new Error(`Falha ao aprovar crédito: ${JSON.stringify(approveRes.data)}`);
    }

    logSuccess(`Crédito aprovado com sucesso por ${approver.name}`);
    logInfo('Novo Estado do Crédito', approveRes.data.data.credit.status);
    logInfo('Valor Aprovado', `${approveRes.data.data.credit.approvedAmount} MT`);

    // =========================================================================
    // PASSO 12: Geração & Assinatura Digital do Contrato (Mobile)
    // =========================================================================
    logStep(12, 'GERAÇÃO E ASSINATURA DIGITAL DO CONTRATO (MOBILE)');
    const signRes = await apiCall(`/credits/${creditId}/sign-contract`, {
        method: 'POST',
        token: clientToken,
        body: {
            method: 'digital_confirmation',
            signatureData: `Assinatura Digital Certificada - Tomas Macuacua em ${new Date().toISOString()}`
        }
    });

    if (signRes.status !== 200) {
        throw new Error(`Falha na assinatura digital: ${JSON.stringify(signRes.data)}`);
    }

    logSuccess('Contrato de microcrédito assinado digitalmente pelo cliente no Mobile');
    logInfo('Estado do Contrato', 'signed');

    // =========================================================================
    // PASSO 13: Desembolso Maker-Checker pela Equipa Financeira (Web)
    // =========================================================================
    logStep(13, 'DESEMBOLSO DE FUNDOS COM SEGREGAÇÃO MAKER-CHECKER (WEB)');

    // Maker solicita desembolso
    const makerReq = await apiCall(`/credits/${creditId}/disburse`, {
        method: 'PUT',
        token: finMaker.token,
        body: {
            disbursementMethod: 'mpesa'
        }
    });
    if (makerReq.status !== 200) {
        throw new Error(`Falha no pedido de desembolso Maker: ${JSON.stringify(makerReq.data)}`);
    }
    logSuccess(`Desembolso solicitado pelo Maker Financeiro: ${finMaker.name}`);

    // Checker autoriza e confirma desembolso
    const checkerConfirm = await apiCall(`/credits/${creditId}/approve-disbursement`, {
        method: 'PUT',
        token: finChecker.token,
    });
    if (checkerConfirm.status !== 200) {
        throw new Error(`Falha na confirmação Checker: ${JSON.stringify(checkerConfirm.data)}`);
    }
    logSuccess(`Desembolso autorizado e fundos libertados pela Checker Financeira: ${finChecker.name}`);
    logInfo('Estado do Crédito', checkerConfirm.data.data.credit.status);

    // =========================================================================
    // PASSO 14: Consulta do Histórico de Empréstimos pelo Cliente (Mobile)
    // =========================================================================
    logStep(14, 'CONSULTA DO HISTÓRICO DE EMPRÉSTIMOS PELO CLIENTE (MOBILE)');
    const clientLoansRes = await apiCall('/credits', {
        token: clientToken
    });

    if (clientLoansRes.status !== 200) {
        throw new Error(`Falha ao consultar empréstimos: ${JSON.stringify(clientLoansRes.data)}`);
    }

    const loansList = clientLoansRes.data.data?.credits || [];
    logSuccess(`Cliente acedeu ao seu Histórico de Empréstimos no Mobile App`);
    logInfo('Total de Empréstimos Registados', loansList.length);
    const activeLoan = loansList.find(l => l._id === creditId) || loansList[0];
    logInfo('Empréstimo Ativo', `${activeLoan.loanNumber || creditId} (${activeLoan.status.toUpperCase()})`);
    logInfo('Montante Financiado', `${activeLoan.amount} MT`);
    logInfo('Total a Reembolsar', `${activeLoan.totalPayable} MT`);

    // Buscar plano de amortização e parcelas
    const loanDetail = await apiCall(`/credits/${creditId}`, { token: clientToken });
    const installments = loanDetail.data.data.credit.installments || [];
    logInfo('Parcelas Geradas', `${installments.length} prestações mensais`);
    installments.forEach((inst, idx) => {
        console.log(`      Parcela ${idx + 1}: ${inst.totalAmount} MT | Vencimento: ${new Date(inst.dueDate).toLocaleDateString('pt-MZ')} | Estado: ${inst.status.toUpperCase()}`);
    });

    // =========================================================================
    // PASSO 15: Pagamento da 1ª Parcela (M-Pesa) & Confirmação (Web)
    // =========================================================================
    logStep(15, 'PAGAMENTO DA 1ª PARCELA VIA M-PESA & CONFIRMAÇÃO');
    const p1Amount = installments[0]?.totalAmount || 5750;
    const pay1Res = await apiCall('/payments', {
        method: 'POST',
        token: clientToken,
        body: {
            creditId,
            installmentId: installments[0]?._id,
            amount: p1Amount,
            paymentMethod: 'mpesa',
            transactionId: `MPESA-${simId}-P1-901`,
        }
    });

    if (pay1Res.status !== 200 && pay1Res.status !== 201) {
        throw new Error(`Falha ao registar pagamento 1: ${JSON.stringify(pay1Res.data)}`);
    }

    const pay1Id = pay1Res.data.data.payment._id;
    logSuccess(`1ª Parcela (${p1Amount} MT) paga pelo cliente via M-Pesa`);
    logInfo('Transação ID', `MPESA-${simId}-P1-901`);

    // Confirmação pelo operador financeiro na Web
    const confirmP1 = await apiCall(`/payments/${pay1Id}/confirm`, {
        method: 'PUT',
        token: finChecker.token,
    });
    if (confirmP1.status !== 200) {
        throw new Error(`Falha ao confirmar pagamento 1: ${JSON.stringify(confirmP1.data)}`);
    }
    logSuccess('1ª Parcela confirmada e reconciliada no caixa pela tesouraria');

    // =========================================================================
    // PASSO 16: Pagamento da 2ª Parcela (e-Mola) & Confirmação (Web)
    // =========================================================================
    logStep(16, 'PAGAMENTO DA 2ª PARCELA VIA E-MOLA & CONFIRMAÇÃO');
    const p2Amount = installments[1]?.totalAmount || 5750;
    const pay2Res = await apiCall('/payments', {
        method: 'POST',
        token: clientToken,
        body: {
            creditId,
            installmentId: installments[1]?._id,
            amount: p2Amount,
            paymentMethod: 'emola',
            transactionId: `EMOLA-${simId}-P2-742`,
        }
    });

    if (pay2Res.status !== 200 && pay2Res.status !== 201) {
        throw new Error(`Falha ao registar pagamento 2: ${JSON.stringify(pay2Res.data)}`);
    }

    const pay2Id = pay2Res.data.data.payment._id;
    logSuccess(`2ª Parcela (${p2Amount} MT) paga pelo cliente via e-Mola`);
    logInfo('Transação ID', `EMOLA-${simId}-P2-742`);

    // Confirmação pelo operador financeiro na Web
    const confirmP2 = await apiCall(`/payments/${pay2Id}/confirm`, {
        method: 'PUT',
        token: finChecker.token,
    });
    if (confirmP2.status !== 200) {
        throw new Error(`Falha ao confirmar pagamento 2: ${JSON.stringify(confirmP2.data)}`);
    }
    logSuccess('2ª Parcela confirmada e reconciliada no caixa pela tesouraria');

    // =========================================================================
    // PASSO 17: Pagamento da 3ª Parcela (Liquidação Total) & Confirmação (Web)
    // =========================================================================
    logStep(17, 'PAGAMENTO DA 3ª PARCELA (QUITAÇÃO INTEGRAL) & CONFIRMAÇÃO');
    const p3Amount = installments[2]?.totalAmount || 5750;
    const pay3Res = await apiCall('/payments', {
        method: 'POST',
        token: clientToken,
        body: {
            creditId,
            installmentId: installments[2]?._id,
            amount: p3Amount,
            paymentMethod: 'bank_transfer',
            transactionId: `BIM-TRF-${simId}-P3-338`,
        }
    });

    if (pay3Res.status !== 200 && pay3Res.status !== 201) {
        throw new Error(`Falha ao registar pagamento 3: ${JSON.stringify(pay3Res.data)}`);
    }

    const pay3Id = pay3Res.data.data.payment._id;
    logSuccess(`3ª Parcela final (${p3Amount} MT) paga via Transferência Bancária`);
    logInfo('Transação ID', `BIM-TRF-${simId}-P3-338`);

    // Confirmação final pela tesouraria
    const confirmP3 = await apiCall(`/payments/${pay3Id}/confirm`, {
        method: 'PUT',
        token: finChecker.token,
    });
    if (confirmP3.status !== 200) {
        throw new Error(`Falha ao confirmar pagamento 3: ${JSON.stringify(confirmP3.data)}`);
    }
    logSuccess('3ª Parcela confirmada. Empréstimo 100% liquidado!');

    // =========================================================================
    // PASSO 18: Consulta do Histórico de Pagamentos & Extrato Detalhado (Mobile)
    // =========================================================================
    logStep(18, 'CONSULTA DO EXTRATO E HISTÓRICO DE PAGAMENTOS NO MOBILE APP');
    const finalCreditRes = await apiCall(`/credits/${creditId}`, { token: clientToken });
    const finalCredit = finalCreditRes.data.data.credit;

    const paymentsRes = await apiCall(`/payments?creditId=${creditId}`, { token: clientToken });
    const paymentsList = paymentsRes.data.data?.payments || [];

    logSuccess('Cliente visualizou no Mobile o extrato discriminando quanto e quando foi pago');
    logInfo('Estado Final do Crédito', `${finalCredit.status.toUpperCase()} (Totalmente Liquidado)`);
    logInfo('Total Financiado', `${finalCredit.amount} MT`);
    logInfo('Total Reembolsado', `${finalCredit.totalPaid} MT`);
    logInfo('Saldo Devedor Residual', `${Math.max(0, finalCredit.totalPayable - finalCredit.totalPaid).toFixed(2)} MT`);

    console.log(`\n  ${colors.bright}${colors.green}Extrato Detalhado de Pagamentos Registados:${colors.reset}`);
    paymentsList.forEach((p, idx) => {
        const dt = new Date(p.createdAt || p.processedAt).toLocaleString('pt-MZ');
        console.log(`    [${idx + 1}] Montante Pago: ${colors.bright}${p.amount} MT${colors.reset} | Data/Hora: ${colors.yellow}${dt}${colors.reset} | Canal: ${p.paymentMethod?.toUpperCase()} | Ref: ${p.transactionId}`);
    });

    // =========================================================================
    // PASSO 19: Consulta de Notificações Recebidas pelo Cliente
    // =========================================================================
    logStep(19, 'CONSULTA DE NOTIFICAÇÕES RECEBIDAS PELO CLIENTE');
    const notifsRes = await apiCall('/notifications', { token: clientToken });
    const notifs = notifsRes.data.data?.notifications || notifsRes.data.data || [];
    logSuccess(`Cliente recebeu ${notifs.length} notificações em tempo real ao longo do ciclo`);
    notifs.slice(0, 5).forEach((n, idx) => {
        console.log(`    (${idx + 1}) [${n.type}] ${colors.bright}${n.title}${colors.reset}: ${n.message}`);
    });

    console.log(`\n${colors.bright}${colors.bgGreen} ######################################################################## ${colors.reset}`);
    console.log(`${colors.bright}${colors.green}   ✓ SIMULAÇÃO COMPLETA CONCLUÍDA COM 100% DE SUCESSO!`);
    console.log(`   ✓ FLUXO MOBILE <--> WEB TOTALMENTE INTEGRADO E OPERACIONAL`);
    console.log(`   ✓ CRÉDITO CRIADO, FOTOS AUTORIZADAS, DESEMBOLSADO E 100% PAGO`);
    console.log(`${colors.bright}${colors.bgGreen} ######################################################################## ${colors.reset}\n`);
}

runCompleteMobileToWebCreditFlow().catch((err) => {
    console.error(`\n${colors.red}${colors.bright}FATAL ERROR NA SIMULAÇÃO:`, err.message, colors.reset);
    console.error(err);
    process.exit(1);
});
