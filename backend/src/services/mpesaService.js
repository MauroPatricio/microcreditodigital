import mpesa from 'mpesa-node-api';
import crypto from 'crypto';

class MpesaService {
  getConfig() {
    const apiHost = String(process.env.MPESA_API_HOST || '').trim();
    const apiKey = String(process.env.MPESA_API_KEY || '').trim();
    const publicKey = String(process.env.MPESA_PUBLIC_KEY || '').trim();
    const origin = String(process.env.MPESA_ORIGIN || 'developer.mpesa.vm.co.mz').trim();
    const serviceProviderCode = String(process.env.MPESA_SERVICE_PROVIDER_CODE || '').trim();

    return { apiHost, apiKey, publicKey, origin, serviceProviderCode };
  }

  isConfigured() {
    const { apiHost, apiKey, publicKey, origin, serviceProviderCode } = this.getConfig();
    if (!apiHost) return false;
    if (!apiKey || apiKey === 'SEU_API_KEY') return false;
    if (!publicKey || publicKey === 'SUA_CHAVE_PUBLICA_RSA_M_PESA_AQUI') return false;
    if (!origin) return false;
    if (!serviceProviderCode) return false;
    return true;
  }

  normalizeMozMsisdn(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    let normalized = digits;
    if (digits.length === 9 && (digits.startsWith('84') || digits.startsWith('85'))) {
      normalized = `258${digits}`;
    } else if (digits.startsWith('00258')) {
      normalized = digits.slice(2);
    }

    if (!/^258(84|85)\d{7}$/.test(normalized)) {
      return {
        valid: false,
        msisdn: normalized,
        error: 'Número M-Pesa inválido. Use 84/85XXXXXXX ou 25884/25885XXXXXXX.',
      };
    }

    return { valid: true, msisdn: normalized };
  }

  generateReference(prefix = 'TM', rawRef = '') {
    const cleanRaw = String(rawRef || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const suffix = (cleanRaw.slice(-6) || crypto.randomBytes(3).toString('hex').toUpperCase());
    return `${prefix}${suffix}`.slice(0, 12);
  }

  initializeApi() {
    const cfg = this.getConfig();
    mpesa.initializeApi({
      baseUrl: cfg.apiHost,
      apiKey: cfg.apiKey,
      publicKey: cfg.publicKey,
      origin: cfg.origin,
      serviceProviderCode: cfg.serviceProviderCode,
      timeout: 60000,
    });
  }

  extractErrorMessage(err, fallback = 'Falha de comunicação com o M-Pesa.') {
    const payload = err?.response?.data || err?.data || err;
    return (
      payload?.output_ResponseDesc ||
      payload?.output?.ResponseDesc ||
      err?.output_ResponseDesc ||
      err?.message ||
      fallback
    );
  }

  async simulateLocalTransaction({ amount, msisdn, refCode, direction }) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const tag = direction === 'C2B' ? 'C2B' : 'B2C';
    return {
      success: true,
      simulated: true,
      responseCode: 'INS-0',
      responseDescription: `Transação M-Pesa ${tag} simulada com sucesso para ${msisdn} (${amount} MT).`,
      transactionId: `TX_MPESA_${tag}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      conversationId: `CONV_${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
      reference: refCode,
    };
  }

  async initiateB2C({ amount, phoneNumber, referenceId, maxAttempts = 2, delayMs = 3000 }) {
    const numericAmount = Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
    if (!numericAmount || Number.isNaN(numericAmount) || numericAmount <= 0) {
      return { success: false, errorMessage: 'O valor de desembolso M-Pesa deve ser maior que zero.' };
    }

    const phoneCheck = this.normalizeMozMsisdn(phoneNumber);
    if (!phoneCheck.valid) {
      return { success: false, errorMessage: phoneCheck.error };
    }

    const refCode = this.generateReference('B2C', referenceId);

    if (!this.isConfigured()) {
      if (process.env.NODE_ENV !== 'production' && process.env.MPESA_FORCE_LIVE !== 'true') {
        return this.simulateLocalTransaction({
          amount: numericAmount,
          msisdn: phoneCheck.msisdn,
          refCode,
          direction: 'B2C',
        });
      }
      return {
        success: false,
        errorMessage: 'Credenciais M-Pesa (MPESA_API_HOST, MPESA_API_KEY, MPESA_PUBLIC_KEY, MPESA_ORIGIN, MPESA_SERVICE_PROVIDER_CODE) não configuradas no servidor.',
      };
    }

    let attempt = 0;
    let lastError = null;

    while (attempt < maxAttempts) {
      attempt += 1;
      try {
        this.initializeApi();
        const response = await mpesa.initiate_b2c(numericAmount, phoneCheck.msisdn, refCode, refCode);
        const payload = response?.data || response || {};

        if (payload.output_ResponseCode === 'INS-0') {
          return {
            success: true,
            simulated: false,
            responseCode: payload.output_ResponseCode,
            responseDescription: payload.output_ResponseDesc || 'Transferência M-Pesa B2C concluída.',
            transactionId: payload.output_TransactionID,
            conversationId: payload.output_ConversationID,
            reference: payload.output_ThirdPartyReference || refCode,
          };
        }

        lastError = payload.output_ResponseDesc || 'Transação rejeitada pelo M-Pesa.';
      } catch (err) {
        lastError = this.extractErrorMessage(err);
      }

      if (attempt < maxAttempts && delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    return {
      success: false,
      errorMessage: lastError || 'Falha ao executar transferência M-Pesa B2C.',
    };
  }

  async executeMpesaPayout(params) {
    return this.initiateB2C(params);
  }

  async initiateC2B({ amount, phoneNumber, referenceId }) {
    const numericAmount = Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
    if (!numericAmount || Number.isNaN(numericAmount) || numericAmount <= 0) {
      return { success: false, errorMessage: 'O valor do pagamento M-Pesa deve ser maior que zero.' };
    }

    const phoneCheck = this.normalizeMozMsisdn(phoneNumber);
    if (!phoneCheck.valid) {
      return { success: false, errorMessage: phoneCheck.error };
    }

    const refCode = this.generateReference('C2B', referenceId);

    if (!this.isConfigured()) {
      if (process.env.NODE_ENV !== 'production' && process.env.MPESA_FORCE_LIVE !== 'true') {
        return this.simulateLocalTransaction({
          amount: numericAmount,
          msisdn: phoneCheck.msisdn,
          refCode,
          direction: 'C2B',
        });
      }
      return {
        success: false,
        errorMessage: 'Credenciais M-Pesa não configuradas no servidor.',
      };
    }

    try {
      this.initializeApi();
      const response = await mpesa.initiate_c2b(numericAmount, phoneCheck.msisdn, refCode, refCode);
      const payload = response?.data || response || {};

      if (payload.output_ResponseCode === 'INS-0') {
        return {
          success: true,
          simulated: false,
          responseCode: payload.output_ResponseCode,
          responseDescription: payload.output_ResponseDesc || 'Pedido M-Pesa C2B enviado para o telemóvel do cliente.',
          transactionId: payload.output_TransactionID,
          conversationId: payload.output_ConversationID,
          reference: payload.output_ThirdPartyReference || refCode,
        };
      }

      return {
        success: false,
        responseCode: payload.output_ResponseCode,
        errorMessage: payload.output_ResponseDesc || 'Transação M-Pesa C2B rejeitada.',
      };
    } catch (err) {
      return {
        success: false,
        errorMessage: this.extractErrorMessage(err, 'Erro ao iniciar cobrança M-Pesa C2B.'),
      };
    }
  }
}

export const mpesaService = new MpesaService();
export default mpesaService;
