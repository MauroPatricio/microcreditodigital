import { jest } from '@jest/globals';

process.env.JWT_SECRET = 'test_secret_esistafe_987';
process.env.JWT_REFRESH_SECRET = 'test_refresh_esistafe_987';

const { default: express } = await import('express');
const { default: request } = await import('supertest');
const { default: jwt } = await import('jsonwebtoken');

const { default: User } = await import('../src/models/User.js');
const { default: Institution } = await import('../src/models/Institution.js');
const { default: SubscriptionPackage } = await import('../src/models/SubscriptionPackage.js');
const { default: Credit } = await import('../src/models/Credit.js');
const { default: Installment } = await import('../src/models/Installment.js');
const { default: Payment } = await import('../src/models/Payment.js');
const { default: AuditLog } = await import('../src/models/AuditLog.js');
const { default: DiscountFixationRequest } = await import('../src/models/DiscountFixationRequest.js');
const { default: PayrollDeductionAccomplished } = await import('../src/models/PayrollDeductionAccomplished.js');
const { default: cashflowService } = await import('../src/services/cashflowService.js');
const { DEFAULT_FEATURES_BY_LEGACY_PLAN, ALL_FEATURE_CODES } = await import('../src/config/packageFeatures.js');
const { default: esistafeRoutes } = await import('../src/routes/esistafe.js');

const wrapQuery = (value) => {
  const q = {
    select: () => q,
    populate: () => q,
    sort: () => q,
    skip: () => q,
    limit: () => q,
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  return q;
};

describe('e-SISTAFE Retenção na Fonte (Premium Feature + API Gateway)', () => {
  let trialInst;
  let premiumInst;
  let trialOwner;
  let premiumOwner;
  let clientUser;
  let creditDoc;
  let installmentDoc;
  let fixationsStore;
  let accomplishedStore;
  let paymentsStore;
  let registerTxSpy;
  let gatewayFetchMock;
  let nextGatewayStatus;
  let lastRequestUrl;
  let lastRequestBody;

  const app = express();
  app.use(express.json());
  app.use('/api/esistafe', esistafeRoutes);

  const makeToken = (u) => jwt.sign({ id: u._id, tv: u.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });

  beforeEach(() => {
    jest.restoreAllMocks();
    process.env.ESISTAFE_AUTH_URL = 'http://172.31.4.239:8081/gatewayapi/services/api/v1.0/secure/autenticate';
    process.env.ESISTAFE_REQUEST_URL = 'http://172.31.4.239:8081/gatewayapi/services/api/v1.0/request';
    process.env.ESISTAFE_RESPONSE_URL = 'http://172.31.4.239:8081/gatewayapi/services/api/v1.0/response';
    process.env.ESISTAFE_AUTH_KEY = 'dGVzdF9hdXRoX2tleQ==';
    nextGatewayStatus = { statusCode: '00', status: '100', reason: '' };
    lastRequestUrl = '';
    lastRequestBody = null;

    let businessCounter = 0;
    const submittedByBusinessCode = new Map();

    gatewayFetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
      const target = String(url);
      if (target === process.env.ESISTAFE_AUTH_URL) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ Authorization: 'Bearer real_gw_jwt_token' }),
          text: async () => '',
        };
      }
      if (target === process.env.ESISTAFE_REQUEST_URL) {
        lastRequestUrl = target;
        lastRequestBody = JSON.parse(opts.body);
        businessCounter += 1;
        const businessCode = `94d1eff8-a1ee-4d8b-a2e6-880ee0fd2e0${businessCounter}`;
        submittedByBusinessCode.set(businessCode, lastRequestBody);
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'Content-Type': 'application/json' }),
          text: async () => JSON.stringify({
            success: {
              content: {
                transactionCode: lastRequestBody.transactionCode,
                businessCode,
                statusCode: '200',
                payload: lastRequestBody.payload,
              },
            },
          }),
        };
      }
      if (target === process.env.ESISTAFE_RESPONSE_URL) {
        const reqBody = JSON.parse(opts.body);
        const content = (reqBody.businessCodes || []).map((bc) => {
          const orig = submittedByBusinessCode.get(bc)?.payload?.[0] || {};
          return {
            businessCode: bc,
            transactionCode: reqBody.transactionCode || '001',
            statusCode: nextGatewayStatus.statusCode,
            payload: nextGatewayStatus.statusCode === '00'
              ? [
                  {
                    reason: nextGatewayStatus.reason,
                    deductionCode: orig.deductionCode || '527',
                    bankReference: orig.bankReference || '',
                    endDate: orig.endDate || '012027',
                    employeeNuit: orig.employeeNuit || '112233445',
                    discountValue: orig.discountValue || '2400',
                    organicCode: orig.organicCode || '27A001141',
                    startDate: orig.startDate || '012027',
                    operatingType: orig.operatingType || 'C',
                    status: nextGatewayStatus.status,
                  },
                ]
              : [],
          };
        });
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'Content-Type': 'application/json' }),
          text: async () => JSON.stringify({ success: { content } }),
        };
      }
      throw new Error(`Unexpected fetch URL in test: ${target}`);
    });

    const futureDate = new Date(Date.now() + 20 * 86400000);
    trialInst = {
      _id: 'inst_trial_1',
      name: 'Instituição Trial',
      nuit: '400000001',
      subscription: {
        plan: 'trial',
        packageName: 'Período Experimental (7 Dias)',
        status: 'active',
        expiresAt: futureDate,
        enabledFeatures: DEFAULT_FEATURES_BY_LEGACY_PLAN.trial,
      },
      settings: { esistafeConfig: { mode: 'production', deductionCode: '527', referencePrefix: 'MCR' } },
      save: async function () { return this; },
    };

    premiumInst = {
      _id: 'inst_prem_1',
      name: 'Instituição Premium',
      nuit: '400000002',
      subscription: {
        plan: 'premium',
        packageName: 'Premium',
        status: 'active',
        expiresAt: futureDate,
        enabledFeatures: DEFAULT_FEATURES_BY_LEGACY_PLAN.premium,
      },
      settings: {
        esistafeConfig: {
          enabled: true,
          mode: 'production',
          deductionCode: '527',
          referencePrefix: 'MCR',
          authKey: 'dGVzdF9hdXRoX2tleQ==',
        },
      },
      save: async function () { return this; },
    };

    trialOwner = {
      _id: 'usr_trial_owner',
      name: 'Trial Owner',
      role: 'owner',
      tokenVersion: 0,
      isBlocked: false,
      institution: trialInst,
      activeInstitution: trialInst,
      effectivePermissions: ['*'],
    };

    premiumOwner = {
      _id: 'usr_prem_owner',
      name: 'Premium Owner',
      role: 'owner',
      tokenVersion: 0,
      isBlocked: false,
      institution: premiumInst,
      activeInstitution: premiumInst,
      effectivePermissions: ['*'],
    };

    clientUser = {
      _id: 'usr_client_fae',
      name: 'Funcionário Público FAE',
      role: 'client',
      nuit: '112233445',
      publicEmployee: { isPublicEmployee: true, nuit: '112233445', organicCode: '27A001141' },
    };

    creditDoc = {
      _id: 'cred_fae_1',
      loanNumber: 'CR-2026-001',
      institution: 'inst_prem_1',
      client: clientUser,
      amount: 12000,
      approvedAmount: 12000,
      totalPayable: 14400,
      totalPaid: 0,
      remainingBalance: 14400,
      installmentAmount: 2400,
      term: 6,
      periodicity: 'monthly',
      status: 'active',
      repaymentChannel: 'standard',
      discountFixationRequested: false,
      save: async function () { return this; },
    };

    installmentDoc = {
      _id: 'instm_1',
      credit: 'cred_fae_1',
      institution: 'inst_prem_1',
      installmentNumber: 1,
      amount: 2400,
      lateFee: 0,
      paidAmount: 0,
      status: 'pending',
      payments: [],
      save: async function () { return this; },
    };

    fixationsStore = [];
    accomplishedStore = [];
    paymentsStore = [];

    jest.spyOn(User, 'findById').mockImplementation((id) => {
      const u = id === 'usr_trial_owner' ? trialOwner : (id === 'usr_prem_owner' ? premiumOwner : clientUser);
      return wrapQuery(u);
    });
    jest.spyOn(User, 'updateOne').mockResolvedValue({ modifiedCount: 1 });

    jest.spyOn(Institution, 'findById').mockImplementation((id) => {
      const inst = String(id) === 'inst_trial_1' ? trialInst : premiumInst;
      return wrapQuery(inst);
    });
    jest.spyOn(SubscriptionPackage, 'findById').mockImplementation(() => wrapQuery(null));
    jest.spyOn(SubscriptionPackage, 'findOne').mockImplementation(() => wrapQuery(null));
    jest.spyOn(AuditLog, 'create').mockResolvedValue({});

    jest.spyOn(Credit, 'findOne').mockImplementation((q) => {
      if (String(q?._id) === 'cred_fae_1' && String(q?.institution) === 'inst_prem_1') {
        return wrapQuery(creditDoc);
      }
      return wrapQuery(null);
    });
    jest.spyOn(Installment, 'find').mockImplementation(() => wrapQuery([installmentDoc]));
    jest.spyOn(Installment, 'countDocuments').mockResolvedValue(0);

    jest.spyOn(DiscountFixationRequest, 'find').mockImplementation((filter = {}) => {
      const matched = fixationsStore.filter((f) => {
        if (filter.institution && f.institution !== filter.institution) return false;
        if (filter.fixationStatus === null && f.fixationStatus !== null) return false;
        if (filter.employeeNuit && f.employeeNuit !== filter.employeeNuit) return false;
        return true;
      });
      return wrapQuery(matched);
    });
    jest.spyOn(DiscountFixationRequest, 'countDocuments').mockImplementation(async () => fixationsStore.length);
    jest.spyOn(DiscountFixationRequest, 'findOne').mockImplementation((q = {}) => {
      const found = fixationsStore.slice().reverse().find((f) => {
        if (q._id && f._id !== q._id) return false;
        if (q.institution && f.institution !== q.institution) return false;
        if (q.bankReference && f.bankReference !== q.bankReference) return false;
        return true;
      }) || null;
      return wrapQuery(found);
    });
    jest.spyOn(DiscountFixationRequest, 'create').mockImplementation(async (data) => {
      const doc = {
        ...data,
        _id: `fix_${fixationsStore.length + 1}`,
        createdAt: new Date(),
        save: async function () { return this; },
      };
      fixationsStore.push(doc);
      return doc;
    });

    jest.spyOn(Payment, 'create').mockImplementation(async (data) => {
      const p = { ...data, _id: `pay_esf_${paymentsStore.length + 1}` };
      paymentsStore.push(p);
      return p;
    });

    jest.spyOn(PayrollDeductionAccomplished, 'findOne').mockImplementation((q = {}) => {
      const found = accomplishedStore.find((a) =>
        a.institution === q.institution &&
        a.bankReference === q.bankReference &&
        a.referenceYear === q.referenceYear &&
        a.referenceMonth === q.referenceMonth
      ) || null;
      return wrapQuery(found);
    });
    jest.spyOn(PayrollDeductionAccomplished, 'find').mockImplementation(() => wrapQuery(accomplishedStore));
    jest.spyOn(PayrollDeductionAccomplished, 'create').mockImplementation(async (data) => {
      const doc = { ...data, _id: `acc_${accomplishedStore.length + 1}` };
      accomplishedStore.push(doc);
      return doc;
    });

    registerTxSpy = jest.spyOn(cashflowService, 'registerTransaction').mockResolvedValue({ _id: 'tx_esf_1' });
  });

  test('1. Funcionalidade esclusiva Premium: trial e standard não têm access_retention e recebem 403', async () => {
    expect(ALL_FEATURE_CODES).toContain('esistafe_retention');
    expect(DEFAULT_FEATURES_BY_LEGACY_PLAN.trial).not.toContain('esistafe_retention');
    expect(DEFAULT_FEATURES_BY_LEGACY_PLAN.standard).not.toContain('esistafe_retention');
    expect(DEFAULT_FEATURES_BY_LEGACY_PLAN.premium).toContain('esistafe_retention');

    const res = await request(app)
      .get('/api/esistafe/fixations')
      .set('Authorization', `Bearer ${makeToken(trialOwner)}`);

    expect(res.status).toBe(403);
    expect(res.body.featureBlocked).toBe(true);
    expect(res.body.requiredFeature).toBe('esistafe_retention');
  });

  test('2. Configuração mascarada + Fluxo completo C -> Sync(100) -> U -> D -> Export CSV -> Reconciliação', async () => {
    const token = makeToken(premiumOwner);

    // Configurar e-SISTAFE com authKey e confirmar mascaramento no GET
    const putCfg = await request(app)
      .put('/api/esistafe/config')
      .set('Authorization', `Bearer ${token}`)
      .send({ enabled: true, deductionCode: '527', referencePrefix: 'NHQ', authKey: 'c2VjcmV0X2tleQ==' });
    expect(putCfg.status).toBe(200);
    expect(putCfg.body.data.hasAuthKey).toBe(true);
    expect(putCfg.body.data.authKey).toBeUndefined();

    const getCfg = await request(app)
      .get('/api/esistafe/config')
      .set('Authorization', `Bearer ${token}`);
    expect(getCfg.status).toBe(200);
    expect(getCfg.body.data.referencePrefix).toBe('NHQ');
    expect(getCfg.body.data.authKey).toBeUndefined();

    // Criar Fixação (C) associada ao crédito — envia HTTP POST real para ESISTAFE_REQUEST_URL
    const createFix = await request(app)
      .post('/api/esistafe/fixations')
      .set('Authorization', `Bearer ${token}`)
      .send({
        creditId: 'cred_fae_1',
        employeeNuit: '112233445',
        organicCode: '27A001141',
        discountValue: 2400,
        startDate: '2026-12',
        endDate: '2027-05',
      });
    expect(createFix.status).toBe(201);
    const created = createFix.body.data;
    expect(lastRequestUrl).toBe(process.env.ESISTAFE_REQUEST_URL);
    expect(created.operatingType).toBe('C');
    expect(created.fixationStatus).toBeNull();
    expect(created.bankReference).toMatch(/^NHQ112233445CR\d{6}001$/);
    expect(created.deductionCode).toBe('527');
    expect(lastRequestBody).toEqual({
      transactionCode: '001',
      payload: [
        {
          bankReference: created.bankReference,
          deductionCode: '527',
          discountValue: '2400',
          employeeNuit: '112233445',
          organicCode: '27A001141',
          endDate: '052027',
          operatingType: 'C',
          startDate: '122026',
        },
      ],
    });
    expect(creditDoc.repaymentChannel).toBe('esistafe_payroll');
    expect(creditDoc.discountFixationRequested).toBe(true);

    // Tentativa de confirmar manualmente '100' sem passar pelo Gateway deve ser bloqueada
    const manual100 = await request(app)
      .put(`/api/esistafe/fixations/${created._id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ fixationStatus: '100' });
    expect(manual100.status).toBe(400);
    expect(fixationsStore[0].fixationStatus).toBeNull();

    // Sincronizar API Gateway via ESISTAFE_RESPONSE_URL (statusCode '00' + payload[0].status '100')
    const syncRes = await request(app)
      .post('/api/esistafe/fixations/sync')
      .set('Authorization', `Bearer ${token}`);
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.data.updatedCount).toBe(1);
    expect(syncRes.body.data.fixedCount).toBe(1);
    expect(fixationsStore[0].statusCode).toBe('00');
    expect(fixationsStore[0].fixationStatus).toBe('100');

    // Alterar (U)
    const updRes = await request(app)
      .put(`/api/esistafe/fixations/${created._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ discountValue: 2600 });
    expect(updRes.status).toBe(200);
    expect(updRes.body.data.operatingType).toBe('U');
    expect(updRes.body.data.discountValue).toBe(2600);

    // Exportar CSV Oficial PEDIDORT527...
    const csvRes = await request(app)
      .get('/api/esistafe/fixations/export-csv')
      .set('Authorization', `Bearer ${token}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('"527",');
    expect(csvRes.text).toContain('NUIT,ORGANICO,REFERENCIA,VALOR,DATA_INICIO,DATA_FIM,OPERACAO,ESTADO,MOTIVO');
    expect(csvRes.text).toContain(created.bankReference);

    // Reconciliar Realizado Mensal + proteção anti-duplicação
    const recRes = await request(app)
      .post('/api/esistafe/accomplished/reconcile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        bankReference: created.bankReference,
        employeeNuit: '112233445',
        amount: 2400,
        referenceMonth: 12,
        referenceYear: 2026,
      });
    expect(recRes.status).toBe(201);
    expect(recRes.body.data.matchedCount).toBe(1);
    expect(installmentDoc.status).toBe('paid');
    expect(creditDoc.totalPaid).toBe(2400);
    expect(creditDoc.remainingBalance).toBe(12000);
    expect(registerTxSpy).toHaveBeenCalledTimes(1);

    const dupRec = await request(app)
      .post('/api/esistafe/accomplished/reconcile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        bankReference: created.bankReference,
        amount: 2400,
        referenceMonth: 12,
        referenceYear: 2026,
      });
    expect(dupRec.status).toBe(201);
    expect(dupRec.body.data.duplicateCount).toBe(1);

    // Cancelar (D)
    const cancelRes = await request(app)
      .post(`/api/esistafe/fixations/${created._id}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ remarks: 'Liquidação antecipada' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.operatingType).toBe('D');
  });

  test('3. Fluxo de erro devolvido pelo Gateway (status != 100) e reprocessamento de fixação', async () => {
    const token = makeToken(premiumOwner);
    nextGatewayStatus = {
      statusCode: '00',
      status: '402',
      reason: 'Margem salarial insuficiente',
    };

    const errFix = await request(app)
      .post('/api/esistafe/fixations')
      .set('Authorization', `Bearer ${token}`)
      .send({
        employeeNuit: '998877665',
        organicCode: '27A001141',
        discountValue: 1500,
        startDate: '2026-12',
        endDate: '2027-06',
        remarks: 'Criação do pedido de fixação',
      });
    expect(errFix.status).toBe(201);

    await request(app)
      .post('/api/esistafe/fixations/sync')
      .set('Authorization', `Bearer ${token}`);
    expect(fixationsStore[0].statusCode).toBe('00');
    expect(fixationsStore[0].fixationStatus).toBe('402');
    expect(fixationsStore[0].reason).toBe('Margem salarial insuficiente');

    const repRes = await request(app)
      .post(`/api/esistafe/fixations/${errFix.body.data._id}/reprocess`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(repRes.status).toBe(201);
    expect(fixationsStore[0].reprocessed).toBe(true);
    expect(repRes.body.data.parentRequest).toBe(errFix.body.data._id);
  });

  test('4. Fluxo Kuyakana completo: bank-reference -> credit-discount-fixation-request -> new -> response -> update -> cancel', async () => {
    const token = makeToken(premiumOwner);

    // 1. Verificar geração de referência sequencial Kuyakana
    const refRes = await request(app)
      .get('/api/esistafe/credit-requests/credit-bank-reference/MCR112233445CR041226001')
      .set('Authorization', `Bearer ${token}`);
    expect(refRes.status).toBe(200);
    expect(refRes.body).toEqual({ bankReference: 'MCR112233445CR041226001' });

    // 2. Enviar ApiGatewayRequestPayload (NUIT) exactamente como no Kuyakana
    const gwPayload = {
      transactionCode: '001',
      payload: [
        {
          bankReference: refRes.body.bankReference,
          startDate: '012027',
          endDate: '062027',
          employeeNuit: '112233445',
          organicCode: '27A001141',
          discountValue: '2400',
          operatingType: 'C',
          deductionCode: '527',
        },
      ],
    };

    const gwRes = await request(app)
      .post('/api/esistafe/credit-requests/credit-discount-fixation-request')
      .set('Authorization', `Bearer ${token}`)
      .send(gwPayload);
    expect(gwRes.status).toBe(200);
    expect(gwRes.body.success.content.transactionCode).toBe('001');
    expect(gwRes.body.success.content.businessCode).toBeTruthy();
    expect(gwRes.body.success.content.payload[0]).toEqual(gwPayload.payload[0]);

    // 3. Persistir RequestEntity via endpoint Kuyakana
    const regRes = await request(app)
      .post('/api/esistafe/credit-requests/new-credit-discount-fixation-request')
      .set('Authorization', `Bearer ${token}`)
      .send({
        creditRequestId: 'cred_fae_1',
        businessCode: gwRes.body.success.content.businessCode,
        transactionCode: gwRes.body.success.content.transactionCode,
        startDate: gwRes.body.success.content.payload[0].startDate,
        endDate: gwRes.body.success.content.payload[0].endDate,
        bankReference: gwRes.body.success.content.payload[0].bankReference,
        discountValue: gwRes.body.success.content.payload[0].discountValue,
        operatingType: gwRes.body.success.content.payload[0].operatingType,
        statusCode: gwRes.body.success.content.statusCode,
        deductionCode: gwRes.body.success.content.payload[0].deductionCode,
        remarks: 'Criacao do pedido de fixacao',
      });
    expect(regRes.status).toBe(200);
    expect(regRes.body.bankReference).toBe('MCR112233445CR041226001');
    expect(regRes.body.creditRequestId).toBe('cred_fae_1');

    // 4. Segunda consulta à mesma referência deve incrementar para 002
    const nextRefRes = await request(app)
      .get('/api/esistafe/credit-requests/credit-bank-reference/MCR112233445CR041226001')
      .set('Authorization', `Bearer ${token}`);
    expect(nextRefRes.status).toBe(200);
    expect(nextRefRes.body).toEqual({ bankReference: 'MCR112233445CR041226002' });

    // 5. Consultar resposta no Gateway (formato CEDSIF content[] com statusCode '00')
    const respRes = await request(app)
      .post('/api/esistafe/gateway/response')
      .set('Authorization', `Bearer ${token}`)
      .send({
        transactionCode: '001',
        businessCodes: [gwRes.body.success.content.businessCode],
      });
    expect(respRes.status).toBe(200);
    expect(Array.isArray(respRes.body.success.content)).toBe(true);
    expect(respRes.body.success.content[0].statusCode).toBe('00');
    expect(respRes.body.success.content[0].payload[0].status).toBe('100');

    // 6. Actualizar e cancelar via endpoints Kuyakana
    const updDb = await request(app)
      .post('/api/esistafe/credit-requests/update-credit-discount-fixation')
      .set('Authorization', `Bearer ${token}`)
      .send({
        bankReference: 'MCR112233445CR041226001',
        businessCode: 'ESF_UPD_1',
        startDate: '022027',
        endDate: '072027',
        discountValue: '2500',
        operatingType: 'U',
        remarks: 'Ajuste de prestação',
      });
    expect(updDb.status).toBe(200);
    expect(updDb.body.operatingType).toBe('U');
    expect(updDb.body.discountValue).toBe('2500');

    const cancelDb = await request(app)
      .post('/api/esistafe/credit-requests/cancel-credit-discount-fixation')
      .set('Authorization', `Bearer ${token}`)
      .send({
        bankReference: 'MCR112233445CR041226001',
        operatingType: 'D',
        remarks: 'Liquidação total',
      });
    expect(cancelDb.status).toBe(200);
    expect(cancelDb.body.operatingType).toBe('D');
  });

  test('5. Payload por TOKEN Kuyakana omite estritamente employeeNuit e organicCode', async () => {
    const token = makeToken(premiumOwner);

    const tokenRes = await request(app)
      .post('/api/esistafe/credit-requests/token-discount-fixation-request')
      .set('Authorization', `Bearer ${token}`)
      .send({
        transactionCode: '001',
        payload: [
          {
            deductionCode: '527',
            token: 'TOK-FAE-998877',
            startDate: '082026',
            endDate: '122026',
            bankReference: 'MCR112233445122026527',
            operatingType: 'C',
            discountValue: '1800',
          },
        ],
      });

    expect(tokenRes.status).toBe(200);
    const sentItem = tokenRes.body.success.content.payload[0];
    expect(Object.keys(sentItem).sort()).toEqual([
      'bankReference',
      'deductionCode',
      'discountValue',
      'endDate',
      'operatingType',
      'startDate',
      'token',
    ]);
    expect(sentItem.employeeNuit).toBeUndefined();
    expect(sentItem.organicCode).toBeUndefined();
  });

  test('6. deductionCode parametrizado via variável de ambiente ESISTAFE_DEDUCTION_CODE + execução da task apiGatewayResponse', async () => {
    const token = makeToken(premiumOwner);
    const prevEnv = process.env.ESISTAFE_DEDUCTION_CODE;
    process.env.ESISTAFE_DEDUCTION_CODE = '612';
    premiumInst.settings.esistafeConfig.deductionCode = '';
    premiumInst.settings.esistafeConfig.enabled = true;

    try {
      const buildRes = await request(app)
        .post('/api/esistafe/fixations/build-payload')
        .set('Authorization', `Bearer ${token}`)
        .send({
          employeeNuit: '112233445',
          organicCode: '27A001141',
          discountValue: 2000,
          startDate: '2027-01',
          endDate: '2027-06',
        });
      expect(buildRes.status).toBe(200);
      expect(buildRes.body.data.payload[0].deductionCode).toBe('612');

      const createFix = await request(app)
        .post('/api/esistafe/fixations')
        .set('Authorization', `Bearer ${token}`)
        .send({
          employeeNuit: '112233445',
          organicCode: '27A001141',
          discountValue: 2000,
          startDate: '2027-01',
          endDate: '2027-06',
        });
      expect(createFix.status).toBe(201);
      expect(createFix.body.data.deductionCode).toBe('612');

      const jobRes = await request(app)
        .post('/api/esistafe/gateway/api-gateway-response')
        .set('Authorization', `Bearer ${token}`);
      expect(jobRes.status).toBe(200);
      expect(jobRes.body.data.processed).toBe(1);
      expect(jobRes.body.data.updatedCount).toBe(1);
      expect(fixationsStore[0].statusCode).toBe('00');
      expect(fixationsStore[0].fixationStatus).toBe('100');
    } finally {
      if (prevEnv === undefined) {
        delete process.env.ESISTAFE_DEDUCTION_CODE;
      } else {
        process.env.ESISTAFE_DEDUCTION_CODE = prevEnv;
      }
    }
  });
});
