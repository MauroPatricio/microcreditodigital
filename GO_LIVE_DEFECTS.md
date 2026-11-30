# REGISTO INTEGRAL DE DEFEITOS — AUDITORIA GO-LIVE (`GO_LIVE_DEFECTS.md`)

**Sistema:** Plataforma de Gestão de Microcrédito Digital (`Nhiquela / TaquiMola / CrediSmart+`)  
**Data:** 26 de Novembro de 2026  
**Nota de Segurança:** Nenhum valor real de credencial, senha, token ou URI de conexão é reproduzido neste documento.

---

## 1. Defeitos Críticos (`CRÍTICO`)

### `DEF-CRIT-01` — Exposição pública sem autenticação de todos os documentos KYC e contratos
* **Módulo:** Segurança / Documentos / Ficheiros Estáticos
* **Descrição:** O servidor Express expõe todo o directório `uploads` publicamente sem autenticação ou verificação de autorização.
* **Evidência Técnica:** `backend/index.js:87` (`app.use('/uploads', express.static(path.join(__dirname, 'uploads')))`).
* **Passos para Reproduzir:** Aceder via HTTP GET a `/uploads/contracts/<ficheiro>.pdf` ou `/uploads/documents/<ficheiro>` sem header `Authorization`. O ficheiro é entregue com HTTP `200`.
* **Impacto no Negócio:** Fuga pública em massa de BIs, NUITs, comprovativos de residência/rendimento, recibos de pagamento e contratos assinados (violação grave de privacidade e sigilo bancário).
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Remover `express.static('/uploads')`, servir ficheiros exclusivamente via endpoints autenticados com validação de `institution` + ownership/role + `Content-Disposition: attachment` e `X-Content-Type-Options: nosniff`, e migrar armazenamento para Object Storage privado encriptado.
* **Ficheiros Afectados:** `backend/index.js`, `backend/src/routes/documents.js`, `admin-web/src/components/ContractViewer.jsx`, `admin-web/src/pages/ClientProfile.jsx`, `admin-web/src/pages/LoanDetail.jsx`.

### `DEF-CRIT-02` — IDOR Cross-Tenant em Créditos, Documentos, Clientes, Contratos, Risco e Comissões
* **Módulo:** Autorização Multi-Tenant (Backend)
* **Descrição:** Mais de 25 endpoints administrativos consultam/alteram registos apenas por `:id`, sem filtrar por `institution: req.institutionId`.
* **Evidência Técnica:** `backend/src/routes/credits.js:914,1342,1367,1421,1610,1670,1800,1890,1921,1952,1998,2034`; `clients.js:425-468,525-670`; `documents.js:43-162`; `contracts.js:84,219`; `risk.js:116,137`; `confidence.js:17,76`; `commissions.js:257,298`; `simulations.js:46-124`.
* **Passos para Reproduzir:** Autenticar como operador da Instituição B e enviar `PUT /api/clients/<clientInstA>/block` ou `PUT /api/credits/<creditInstA>/approve-disbursement`. O servidor executa a operação na Instituição A.
* **Impacto no Negócio:** Comprometimento total entre instituições concorrentes no SaaS (roubo de dados, manipulação de aprovações e desembolsos M-Pesa inter-instituições).
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Criar middleware obrigatório de scoping por tenant e incluir `institution: req.institutionId` em todas as queries `findOne`/`findOneAndUpdate` (salvo `super_admin` explícito).
* **Ficheiros Afectados:** Todas as rotas listadas em `backend/src/routes/`.

### `DEF-CRIT-03` — IDOR Client-to-Client em Perfis, Contratos, Caixa, Relatórios e Comunicação
* **Módulo:** Autorização / Privacidade do Cliente
* **Descrição:** Clientes finais conseguem consultar dados pessoais de outros clientes da mesma instituição e endpoints financeiros/comunicação exclusivos de staff.
* **Evidência Técnica:** `clients.js:211-240` (`isSameInstitution` permite a um cliente ler qualquer `User` da sua instituição); `contracts.js:141-158` (sem check `credit.client === req.user._id`); `cashflow.js:9-263` (sem `authorize`); `reports.js:13-1120` (sem `authorize`); `communicationRoutes.js:10-18` (sem `authorize`); `credits.js:769,1767`.
* **Passos para Reproduzir:** Autenticar com `role: 'client'` e chamar `GET /api/clients/<outroClienteId>`, `GET /api/contracts/credit/<outroCreditoId>`, `GET /api/cashflow/balance`, `GET /api/reports/bom` ou `POST /api/communication/send`.
* **Impacto no Negócio:** Exposição total de PII de todos os mutuários, contratos, tesouraria da instituição e disparo não autorizado de mensagens a terceiros.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Restringir `role === 'client'` estritamente aos seus próprios registos (`client: req.user._id`) e exigir `authorize(...)`/`requirePermission(...)` em `cashflow`, `reports`, `communication`, `commissions`, `audit` e `credits/cash-balance`.
* **Ficheiros Afectados:** `clients.js`, `contracts.js`, `cashflow.js`, `reports.js`, `communicationRoutes.js`, `credits.js`, `audit.js`, `commissions.js`.

### `DEF-CRIT-04` — Fuga de `twoFactorSecret`, `resetPasswordToken` e `smtpPassword` nas Respostas JSON
* **Módulo:** Segurança / Autenticação e Configurações
* **Descrição:** Campos secretos são serializados nas respostas da API. Confirmado empiricamente por `User.toJSON()`: `hasTwoFactorSecret: true` e `hasResetPasswordToken: true`.
* **Evidência Técnica:** `backend/src/models/User.js:237-248,278-282`; `backend/src/routes/auth.js:465,497-503`; `backend/src/routes/subscriptions.js:483`; `backend/src/routes/institutions.js:155`.
* **Passos para Reproduzir:** Instanciar `new User({ twoFactorSecret: 'X', resetPasswordToken: 'Y' }).toJSON()` (ou chamar `GET /api/auth/me` / `GET /api/clients/:id`); ou chamar `GET /api/subscriptions/current` como cliente quando a instituição tem SMTP próprio.
* **Impacto no Negócio:** Bypass completo de 2FA, sequestro de contas via token de reset em claro, e roubo da senha SMTP da instituição.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Definir `select: false` e eliminar `twoFactorSecret`, `resetPasswordToken` e `smtpPassword` em `toJSON()` e projecções; guardar apenas hash SHA-256 do `resetPasswordToken`; remover `console.log` do link de reset.
* **Ficheiros Afectados:** `User.js`, `Institution.js`, `auth.js`, `subscriptions.js`, `institutions.js`.

### `DEF-CRIT-05` — Credenciais Hardcoded no Código + `.env` com Segredos Placeholder e Ficheiro Firebase em Disco
* **Módulo:** Configuração de Produção & Gestão de Segredos
* **Descrição:** Credencial real SMTP Gmail e senhas administrativas de seed estão hardcoded no código; o `.env` local tem `NODE_ENV=development`, `jwtSecretIsPlaceholder: true`, `jwtRefreshIsPlaceholder: true`, `mpesaKeyIsPlaceholder: true`, `emolaKeyIsPlaceholder: true`, `twilioSidIsPlaceholder: true`, aponta para Atlas SRV e mantém JSON privado Firebase na raiz do backend.
* **Evidência Técnica:** `emailService.js:25-26`; `seedSuperAdmin.js:21-26`; `seedAllAdmins.js`; `seedSuperUser.js`; `scripts/seed_credentials.js`; validação booleana de `backend/.env` vs `.env.example` e `credismart-notifications-firebase-adminsdk-*.json`.
* **Passos para Reproduzir:** Inspeccionar `emailService.js:25-26` ou comparar `.env` com `.env.example`.
* **Impacto no Negócio:** Qualquer pessoa com acesso ao código ou `.env.example` pode forjar JWTs `super_admin`, aceder ao email corporativo e comprometer contas seed.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Revogar/rotacionar todas as credenciais e chaves expostas, limpar histórico git, eliminar fallbacks/senhas hardcoded, remover ficheiro JSON Firebase do disco e configurar segredos criptográficos fortes via gestor de segredos em produção (`NODE_ENV=production`).
* **Ficheiros Afectados:** `emailService.js`, `backend/src/seed*.js`, `backend/scripts/seed_credentials.js`, `backend/.env`, `backend/.gitignore`.

### `DEF-CRIT-06` — Mass Assignment em `PUT /api/institutions/my` (Bypass Total de Subscrição SaaS)
* **Módulo:** Subscrições / Multi-Instituição
* **Descrição:** O payload completo de `req.body` é passado directamente ao `findByIdAndUpdate` da instituição.
* **Evidência Técnica:** `backend/src/routes/institutions.js:243-282`.
* **Passos para Reproduzir:** Enviar `PUT /api/institutions/my` como `owner`/`admin` com `{ "subscription": { "plan": "enterprise", "status": "active", "maxUsers": 9999, "enabledFeatures": ["*"] } }`.
* **Impacto no Negócio:** Perda total de receita SaaS e bypass de limites de utilizadores e expiração de plano.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Aplicar allowlist estrita de campos editáveis (`name`, `phone`, `address`, `settings.appearance`, etc.) e bloquear alteração de `subscription`, `owner` e `isActive` fora do fluxo Super Admin.
* **Ficheiros Afectados:** `backend/src/routes/institutions.js`.

### `DEF-CRIT-07` — Mutação Destrutiva Não Autorizada em `CashTransaction` (`PUT`/`DELETE`) e `toggle-status` de Parcelas
* **Módulo:** Fluxo de Caixa & Prestações
* **Descrição:** Qualquer utilizador autenticado (incluindo `client`) pode criar, editar (com Mass Assignment) e apagar lançamentos no caixa sem auditoria; e qualquer `agent` pode marcar/desmarcar parcelas como pagas via `/toggle-status` sem pagamento nem caixa.
* **Evidência Técnica:** `backend/src/routes/cashflow.js:174-226`; `backend/src/routes/credits.js:1952-1993`; `admin-web/src/pages/CashFlow.jsx:241-242`.
* **Passos para Reproduzir:** Chamar `DELETE /api/cashflow/transaction/<id>` com token de cliente, ou `PUT /api/credits/<id>/installments/<iid>/toggle-status` com token de agente.
* **Impacto no Negócio:** Adulteração e fraude contabilística sem rasto, apagamento de provas financeiras e dessincronização completa entre parcelas, pagamentos e tesouraria.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Eliminar `PUT`/`DELETE` de `cashflow.js` (substituir por lançamentos de estorno auditados restritos a `financial`/`owner` com `requirePermission`); remover/desactivar `toggle-status`.
* **Ficheiros Afectados:** `cashflow.js`, `credits.js`, `CashFlow.jsx`.

### `DEF-CRIT-08` — Stored XSS via Upload de `.html` e `.svg` Servidos Estaticamente
* **Módulo:** Segurança / Upload de Ficheiros
* **Descrição:** Middlewares de upload de pagamento/garantias/evidências validam apenas o header `file.mimetype` mantendo a extensão original, e `uploadMiddleware` aceita `.svg` explicitamente inclusive no registo público.
* **Evidência Técnica:** `uploadPaymentMiddleware.js:25-31`; `uploadCollateralMiddleware.js:25-31`; `uploadCorrectionEvidenceMiddleware.js:29`; `uploadMiddleware.js:26-30`; `backend/index.js:87`.
* **Passos para Reproduzir:** Enviar ficheiro `exploit.html` com MIME `image/png` para endpoint de upload e abrir a URL `/uploads/.../exploit.html` no browser.
* **Impacto no Negócio:** Execução de JavaScript arbitrário no domínio da API/sistema, roubo de JWTs e controlo de sessões administrativas.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Validar extensão whitelist estrita (`.pdf`, `.jpg`, `.jpeg`, `.png`) + inspecção de magic bytes no servidor; remover `.svg`; desactivar `/uploads` estático.
* **Ficheiros Afectados:** Todos os `upload*Middleware.js` e `backend/index.js`.

### `DEF-CRIT-09` — Escalação de Privilégios em `/api/users/*` e Bypass de `mustChangePassword` no Backend
* **Módulo:** Utilizadores & Autenticação
* **Descrição:** (1) Um `manager` pode alterar o próprio `role` ou `approvalLimit`, atribuir `customRole` de outra instituição, ou alterar/apagar o `owner` da instituição. (2) O bloqueio de `mustChangePassword: true` (usado após reset para `"Password123"`) é validado apenas no frontend React, nunca no middleware `protect`.
* **Evidência Técnica:** `routes/users.js:10`; `controllers/userController.js:96-351`; `middleware/auth.js:6-87`; `routes/institutions.js:914,962`; `routes/clients.js:101`.
* **Passos para Reproduzir:** (1) Fazer login com conta com `mustChangePassword: true` e chamar directamente `GET /api/credits` com o token devolvido. (2) Como `manager`, chamar `PUT /api/users/<meuId>` com `{ role: 'admin', approvalLimit: 9999999 }`.
* **Impacto no Negócio:** Tomada de controlo administrativo por contas recém-resetadas ou gestores de nível médio, e eliminação acidental/maliciosa do `owner`.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Enforçar `mustChangePassword` no `protect`; eliminar senhas fixas `"Password123"`/`"123456"`; impedir auto-promoção/edição do `owner` e validar `institution` do `customRole` em `userController.js`.
* **Ficheiros Afectados:** `auth.js` (middleware), `userController.js`, `users.js`, `institutions.js`, `clients.js`.

### `DEF-CRIT-10` — Divergência Matemática Catastrófica entre Simulador (15/21/30 dias) e Crédito/Parcelas Reais
* **Módulo:** Motor Financeiro / Simulação & Aprovação
* **Descrição:** O simulador trata prazos `15/21/30` como empréstimo de parcela única com juros flat + encargos + impostos (ex.: `2.000 MT` a `20%` por `30d` = **`2.400,00 MT`**), mas `POST /request`, `Credit.pre('save')` e `PUT /approve` chamam `simulationService.calculateSimulation` com `term=30`, gerando 30 prestações diárias a 20% por dia (**`12.050,70 MT`** em `price`, **`14.000,10 MT`** em `flat` ou **`474.752,70 MT`** em `composto`). Em paralelo, `CreditRequestPremium.jsx` envia taxa anual sem `rateBase`/`termUnit`, cobrando até 15× mais juros na BD.
* **Evidência Técnica:** `credits.js:183-244,537-561,1492-1518`; `Credit.js:332-359`; `simulationService.js`; `CreditRequestPremium.jsx:167-180,528-543`; comprovado em `run_go_live_unit_audit.mjs`.
* **Passos para Reproduzir:** Simular `2000 MT / 30d / 20%` em `/api/credits/simulate` vs `calculateSimulation(2000, 30, 20, 'daily', ..., 'price')`.
* **Impacto no Negócio:** Cobrança ilegal/absurda aos clientes (~400%+ acima do contratado), reclamações em massa, contratos inválidos e perda de confiança.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Unificar num único motor financeiro determinístico com suporte explícito a unidade de prazo (`days`/`months`), taxa por período vs anual e modo bullet (`15/21/30d`), partilhado entre simulador, criação, aprovação, PDF e contrato.
* **Ficheiros Afectados:** `simulationService.js`, `Credit.js`, `credits.js`, `simulations.js`, `CreditRequestPremium.jsx`.

### `DEF-CRIT-11` — Método `declining_balance` Gera Parcelas de `0 MT` e Juros `0 MT`
* **Módulo:** Motor Financeiro (`simulationService.js`)
* **Descrição:** `InstitutionSettings` oferece `calculationMethod: 'declining_balance'`, mas `simulationService.js` só reconhece `['price', 'sac', 'simples', 'composto', 'flat']`, caindo no ramo vazio.
* **Evidência Técnica:** `Institution.js:68`; `Credit.js:52`; `simulationService.js:32-50,90-95`; comprovado em `run_go_live_unit_audit.mjs` (`installmentAmounts: [0, 0, 10000]`, `totalInterest: 0`).
* **Passos para Reproduzir:** Executar `calculateSimulation(10000, 3, 10, 'monthly', new Date(), 'declining_balance')`.
* **Impacto no Negócio:** Instituições configuradas com amortização decrescente concedem crédito a 0% de juros e com prestações iniciais nulas.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Implementar explicitamente `'declining_balance'` (ou mapear para SAC/Price com juro sobre saldo devedor) e alinhar enums de `Institution`, `CreditPackage` e `Credit`.
* **Ficheiros Afectados:** `simulationService.js`, `Credit.js`, `Institution.js`.

### `DEF-CRIT-12` — Liquidação Antecipada (`PUT /api/credits/:id/liquidate`) Quita Dívida por `0 MT` e Crasha no Caixa
* **Módulo:** Pagamentos / Liquidação Antecipada
* **Descrição:** Lê campos inexistentes em `Installment` (`principalAmount`, `paidPrincipal`, `interestAmount`, `paidInterest`), resultando em `totalToPay = 0` ou `NaN`, e chama `cashflowService.registerTransaction` (inexistente — comprovado `cashflowServiceHasRegisterTransaction: false`).
* **Evidência Técnica:** `credits.js:2034-2137`; `Installment.js:26-53`; `cashflowService.js:46-48`.
* **Passos para Reproduzir:** Chamar `PUT /api/credits/:id/liquidate` num crédito activo com parcelas vencidas/pagáveis.
* **Impacto no Negócio:** Perda directa de 100% do capital + juros na liquidação antecipada ou erro HTTP 500 deixando dados parciais.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Reescrever usando os campos reais de `Installment` (`principal`, `interest`, `lateFee`, `paidAmount`, `paidAt`), calcular alocação correcta, criar `Payment` + `CashTransaction` via função existente dentro de transacção MongoDB, e adicionar `auditAction` + verificação de tenant.
* **Ficheiros Afectados:** `credits.js`, `cashflowService.js`.

### `DEF-CRIT-13` — Ausência de Transacções Atómicas MongoDB e Race Conditions de Duplo Desembolso / Duplo Pagamento
* **Módulo:** Base de Dados & Integridade Transaccional
* **Descrição:** Zero uso de `startSession`/`withTransaction` em todo o projecto; `PUT /payments/:id/confirm`, `PUT /credits/:id/approve` e `PUT /credits/:id/approve-disbursement` lêem o estado em memória antes de alterar e não possuem lock condicional nem chave de idempotência (`referenceId.substring(0,12)` em `mpesaService.js:45,48` também colide!).
* **Evidência Técnica:** Pesquisa global em `backend/src/` (0 ocorrências de transações); `payments.js:153-269`; `credits.js:1466-1571,1670-1762`; `mpesaService.js:45-52`.
* **Passos para Reproduzir:** Enviar dois `PUT /api/credits/:id/approve-disbursement` ou `PUT /api/payments/:id/confirm` em simultâneo (`Promise.all`), ou simular falha de BD após `executeMpesaPayout`.
* **Impacto no Negócio:** Desembolso M-Pesa B2C duplicado (perda financeira directa irremediável), saldo devedor contabilizado em dobro e base de dados corrompida em falhas parciais.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Implementar transacções MongoDB (`withTransaction`) + transição atómica (`findOneAndUpdate` com estado anterior esperado) + `Idempotency-Key` + registo prévio de intenção de desembolso e consulta de estado pós-timeout no M-Pesa.
* **Ficheiros Afectados:** `credits.js`, `payments.js`, `mpesaService.js`, `database.js`.

### `DEF-CRIT-14` — Contabilidade de Caixa na Aprovação (em vez do Desembolso) e `remainingBalance` Sempre `0`
* **Módulo:** Carteira Financeira / Fluxo de Caixa
* **Descrição:** A saída de caixa (`emprestimo_concedido`, método `'dinheiro'`) ocorre em `PUT /:id/approve` em vez de `approve-disbursement`, sem estorno se o contrato/desembolso falhar; e `Credit.remainingBalance` inicia em `0` e nunca é actualizado na aprovação, desembolso ou pagamento.
* **Evidência Técnica:** `credits.js:1528-1538,1670-1762`; `Credit.js:95-98`; `payments.js:179-189`.
* **Passos para Reproduzir:** Aprovar crédito sem desembolsar → saldo de caixa cai; confirmar pagamento parcial → `credit.remainingBalance` mantém `0`.
* **Impacto no Negócio:** Tesouraria falsa, capital fantasma indisponível, e UI (`LoanList.jsx`) / risco (`risk.js:189`) com saldos errados.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Reservar capital na aprovação e lançar saída real em `CashTransaction` apenas após confirmação do desembolso (com estorno automático em cancelamento); manter `remainingBalance` actualizado atomicamente.
* **Ficheiros Afectados:** `credits.js`, `payments.js`, `Credit.js`, `LoanList.jsx`.

### `DEF-CRIT-15` — Alocação de Pagamento Ignora `lateFee` e `POST /api/payments` Ignora Validações
* **Módulo:** Pagamentos
* **Descrição:** `payments.js:220-263` não desconta `installment.lateFee` nem regista `CashTransaction { category: 'multa' }` (classifica multa como capital recuperado); não abate parcelas quando `installmentId` é omitido; e `POST /api/payments` importa `paymentValidation` (L14) sem aplicá-lo, aceitando montantes negativos/NaN e créditos rejeitados/pagos.
* **Evidência Técnica:** `payments.js:14,24-77,220-263`; `LoanDetail.jsx:683`.
* **Passos para Reproduzir:** Submeter `POST /api/payments` com `amount: -500` para crédito `rejected`, ou confirmar pagamento numa parcela com `lateFee: 200`.
* **Impacto no Negócio:** Receita de multas zerada, capital recuperado artificialmente inflacionado e corrupção de estado de parcelas já pagas (`in_analysis`).
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Aplicar `paymentValidation` + validação de estado do crédito/parcela, implementar cascata contabilística `multa → juros → capital` e distribuição automática em múltiplas parcelas.
* **Ficheiros Afectados:** `payments.js`, `validation.js`.

### `DEF-CRIT-16` — Todos os Relatórios (`reports.js`) e Mapa BdM (`/bom`) Retornam Zeros / Dados Falsos
* **Módulo:** Relatórios Financeiros & Conformidade BdM
* **Descrição:** (1) `reports.js` passa `req.user.institution` (documento populado por `auth.js:29`, não `ObjectId`) em 18 agregações; (2) todos os relatórios e `analytics.js` filtram `Payment.status: 'completed'` quando `payments.js:187` grava `'confirmed'`; (3) `/api/reports/bom` e `/bom/excel` usam 6 campos inexistentes, incluem créditos rejeitados, não populam `installments` (atraso sempre `0`) e devolvem `PPE = 'Não'` sempre.
* **Evidência Técnica:** `reports.js:22..1119`; `analytics.js:71,256,327`; `payments.js:187`; `auth.js:29-31`; `institutions.js:549,569`.
* **Passos para Reproduzir:** Confirmar pagamentos reais e consultar `/api/reports/monthly`, `/financial-summary` ou `/bom`.
* **Impacto no Negócio:** Inviabilidade contabilística e prestação de declarações regulatórias falsas ao Banco de Moçambique (risco de sanções).
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Usar `new mongoose.Types.ObjectId(req.institutionId)` em `$match`, alinhar enum `Payment.status` (`confirmed`), excluir não-desembolsados do BdM, mapear campos reais (`disbursedAt`, `monthlyPayment`, `term`, `isPEP`), e popular `installments` via `$lookup`/agregação batch.
* **Ficheiros Afectados:** `reports.js`, `analytics.js`, `institutions.js`, `User.js`, `Credit.js`, `BomReport.jsx`.

### `DEF-CRIT-17` — Segregação de Funções (Maker-Checker) Quebrada na Criação de Crédito
* **Módulo:** Governança / RBAC / Aprovação
* **Descrição:** `enforceSegregationOfDuties` (`rbac.js:258`) verifica `credit.createdBy || credit.agent`, mas `POST /api/credits/request` nunca grava nenhum desses campos; além disso `PUT /:id/disburse` apaga `makerChecker.analyzedBy`.
* **Evidência Técnica:** `credits.js:537-561,1638`; `rbac.js:258-264`.
* **Passos para Reproduzir:** Um utilizador `manager`/`owner` submete `POST /api/credits/request` e aprova imediatamente `PUT /api/credits/:id/approve`.
* **Impacto no Negócio:** Fraude interna (auto-aprovação de créditos pelo mesmo operador).
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Gravar `createdBy: req.user._id` e `agent` na criação, impedir `disburse` de sobrescrever `makerChecker`, e aplicar `requirePermission('creditos.disburse')` no desembolso.
* **Ficheiros Afectados:** `credits.js`, `rbac.js`.

### `DEF-CRIT-18` — Zero Backups/Restore, Hard-Delete com Órfãos e Fail-Open na Conexão BD
* **Módulo:** Base de Dados / Continuidade Operacional
* **Descrição:** Inexistência de rotina de backup/restore; remoção de `Institution`, `User` e `Credit` deixa registos financeiros órfãos ou destrói trilha documental legal; falha ao ligar ao MongoDB não encerra o servidor (`database.js:27-29`).
* **Evidência Técnica:** `database.js:5-30`; `institutions.js:841-882`; `userController.js:273-351`; `credits.js:2250-2257`.
* **Passos para Reproduzir:** Eliminar utilizador com créditos activos em `/users/batch-delete` ou arrancar API sem MongoDB.
* **Impacto no Negócio:** Perda irreversível de dados ou corrupção referencial em produção.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Substituir hard-deletes financeiros por soft-delete/arquivamento imutável, configurar Atlas PITR + backups S3 testados, e fazer `process.exit(1)` em falha de conexão BD.
* **Ficheiros Afectados:** `database.js`, `institutions.js`, `userController.js`, `credits.js`.

### `DEF-CRIT-19` — SMS Simulado, Análise de Extrato Fictícia, Assinatura Remota Mock e Webhooks Inseguros
* **Módulo:** Integrações Externas & Contratos
* **Descrição:** (1) `sms.js` comenta todo o código Twilio e grava logs fake `'sent'`. (2) `statementAnalysisService.js` fabrica movimentos salariais fictícios para PDFs/imagens (confirmado: ficheiro inexistente + renda 0 deu `29.480 MT/mês, isEligible: true`). (3) `contractService.sendForSignature` gera link fake e `/webhook/signature` é inacessível e sem assinatura HMAC. (4) `mpesaService` usa sandbox/placeholders por defeito; `e-Mola`/transferência não executam em `approve-disbursement`; `mpesa.js`/`emola.js` têm `validateWebhook` sem validação criptográfica. (5) `sign-contract` aceita OTP sem gerar/validar código.
* **Evidência Técnica:** `sms.js:26,48-53`; `statementAnalysisService.js:11-69,149-151`; `contractService.js:426-432`; `contracts.js:11,277`; `mpesaService.js:6-9`; `mpesa.js:100-114`; `emola.js:95-99`; `credits.js:1710,1853-1885`.
* **Passos para Reproduzir:** Executar `analyzeStatement('nao_existe.pdf', { declaredIncome: 0 })` ou enviar `POST /api/credits/:id/sign-contract` sem OTP.
* **Impacto no Negócio:** Decisões de crédito com dados inventados, contratos sem validade probatória, OTPs não entregues e desembolsos falsos.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Integrar provedores reais homologados, remover fallback heurístico falso de extratos, exigir OTP real + hash SHA-256 nos contratos e validar assinaturas criptográficas nos webhooks.
* **Ficheiros Afectados:** `sms.js`, `statementAnalysisService.js`, `contractService.js`, `contracts.js`, `mpesaService.js`, `mpesa.js`, `emola.js`, `credits.js`.

### `DEF-CRIT-20` — Crons Duplicados em Paralelo, Cobrança a Créditos Não Desembolsados e Erro em `MessageSchedule`
* **Módulo:** Automação / Cobranças / Comunicação
* **Descrição:** `index.js:42` importa `messageWorker.js` cujos `cron.schedule` arrancam sozinhos, executando `processQueue()` 2×/minuto em paralelo sem lock e lembretes em duplicado às 08h e 09h. `cronService.js:47` multa prestações de créditos `approved` ainda não desembolsados, nunca promove `Credit.status` para `overdue`/`defaulted`, e viola os enums de `MessageSchedule` (`['channel','type','priority']` — comprovado em `validateSync()`).
* **Evidência Técnica:** `backend/index.js:42,158`; `messageWorker.js:10,26`; `cronService.js:20-188`; `MessageSchedule.js:24,38,43`; comprovado em `run_go_live_unit_audit.mjs`.
* **Passos para Reproduzir:** Validar instância `MessageSchedule` com `{ channel: 'email', type: 'overdue_notice', priority: 'critical' }`.
* **Impacto no Negócio:** Envio duplicado de mensagens, multas cobradas indevidamente antes do desembolso e falha silenciosa no agendamento de cobranças.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Remover side-effect de `messageWorker.js`, adicionar claim atómico de fila (`findOneAndUpdate`), alinhar enums `MessageSchedule`, filtrar `cronService` por créditos efectivamente desembolsados/activos e integrar transição de estado `overdue`/`defaulted`.
* **Ficheiros Afectados:** `backend/index.js`, `messageWorker.js`, `cronService.js`, `MessageSchedule.js`, `overdueHandling.js`.

### `DEF-CRIT-21` — App Móvel Inoperacional em Produção (`baseURL` local, Pagamento Mock, Push Quebrado, JWT Plano, Agente Bug)
* **Módulo:** Aplicação Móvel (`mobile-app/`)
* **Descrição:** (1) `api.js` força `http://10.0.2.2:4000/api` / `http://localhost:4000/api` em builds sem Expo Go. (2) `PaymentScreen.js:14-21` usa URI mock `'mock-image-uri.jpg'`. (3) `pushNotificationService.js` envia Expo Push Token incompatível com `firebase-admin` FCM (além de `sendMulticast` removido em v12). (4) Tokens em `AsyncStorage` e `metro.config.js` redirecciona `EncryptedStorage` para mock plano sem `__DEV__`. (5) `AgentRequestCreditScreen.js:153` envia `periodicity: 'monthly'` para prazos de 15/21/30 dias. (6) `RegisterScreen.js:184` verifica `result.data?.success` (sempre falso) exibindo sempre erro no registo por agente.
* **Evidência Técnica:** `mobile-app/src/services/api.js:6-16`; `PaymentScreen.js:14-21`; `pushNotificationService.js:53-55`; `backend/src/services/pushNotification.js:53-98`; `metro.config.js:33-44`; `AgentRequestCreditScreen.js:148-154`; `RegisterScreen.js:172-189`.
* **Passos para Reproduzir:** Construir EAS APK/AAB ou inspeccionar `api.js:6-16` / `PaymentScreen.js:14-21`.
* **Impacto no Negócio:** Aplicação móvel totalmente inútil para clientes e agentes em ambiente de produção.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Configurar `EXPO_PUBLIC_API_URL` HTTPS + `eas.json`, integrar `ImagePicker` real, migrar tokens para `expo-secure-store`, alinhar push via `expo-server-sdk` (ou FCM nativo + `sendEachForMulticast`), corrigir `periodicity: 'daily'` e `result.success`.
* **Ficheiros Afectados:** `mobile-app/` (`api.js`, `PaymentScreen.js`, `pushNotificationService.js`, `metro.config.js`, `AuthContext.js`, `AgentRequestCreditScreen.js`, `RegisterScreen.js`), `backend/src/services/pushNotification.js`.

### `DEF-CRIT-22` — Índices Multi-Tenant Ausentes, WhatsApp Puppeteer no Processo Express e `compression`/`trust proxy` Desligados
* **Módulo:** Performance / Escalabilidade / Base de Dados
* **Descrição:** Falta índice `institution` em `Credit`, `Installment`, `Payment`, `Document`; colisão E11000 multi-tenant em `Simulation.simulationNumber` e `CommunicationTemplate.name`; `whatsapp-web.js` (Chromium) executa dentro do processo HTTP Express; `compression` instalado mas não montado; `rateLimit` sem `trust proxy`.
* **Evidência Técnica:** `Credit.js:361-368`; `Installment.js:93-98`; `Payment.js:67-68`; `Document.js`; `Simulation.js:7-8,75-82`; `CommunicationTemplate.js:4-8`; `backend/index.js:52-85,157`.
* **Passos para Reproduzir:** Criar simulação na 2.ª instituição (`E11000`) ou colocar tráfego atrás de proxy reverso (`429` global após 500 req/15min).
* **Impacto no Negócio:** Degradação severa de latência, bloqueio global por rate limit e crashes OOM em produção.
* **Severidade:** **CRÍTICO**
* **Solução Recomendada:** Adicionar índices compostos `{ institution: 1, ... }`, tornar códigos únicos compostos por instituição, montar `compression()` e `trust proxy`, e mover WhatsApp/crons para worker dedicado ou Cloud API.
* **Ficheiros Afectados:** `backend/index.js`, `backend/src/models/*.js`, `whatsappService.js`.

---

## 2. Defeitos de Alta Prioridade (`ALTO`)

| ID | Módulo | Descrição & Evidência | Impacto | Solução Recomendada |
|---|---|---|---|---|
| `DEF-HIGH-01` | Onboarding Clientes | `clients.js:57-109` descarta `professionalInfo`, `businessInfo` e `references` enviados por `ClientOnboarding.jsx:148`; sem validação de telefone/BI/idade; `ClientOnboarding` usa senha `'ChangeMe123!'` sem `mustChangePassword`. | Perda silenciosa de dados KYC no cadastro inicial. | Persistir todos os campos validados e gerar fluxo seguro de definição de senha. |
| `DEF-HIGH-02` | Autorização Clientes | `PUT /api/clients/:id` (`clients.js:265`) não exige `requirePermission('clientes.edit')`, permite edição por `auditor`/`support` e não verifica duplicidade de BI/NUIT/telefone; bloqueia cliente sem instituição. | Alteração não autorizada de PII e corrupção de unicidade. | Aplicar middleware de permissão/ownership e validação de duplicidade. |
| `DEF-HIGH-03` | Pedidos / Elegibilidade | `credits.js:387-453` ignora KYC, documentos e limites quando pedido é criado por agente/gestor; `credits.js:379` atribui crédito ao próprio staff se `admin`/`representative` enviar `clientId`; `validation.js:45` (`min: 1000`) contraria `minAmount: 500` do simulador. | Concessão de crédito sem KYC nem limites e falha de pedidos de 500–999 MT. | Unificar validação KYC/limites por cliente independente de quem submete e alinhar mínimos. |
| `DEF-HIGH-04` | Máquina de Estados | `analyze`, `recommend` e `restructure` (`credits.js:914,1342,1998`) não validam estado actual; `'under_review'` não está no enum `Credit.js:134`; `restructure` não regenera `Installment`; `LoanDetail.jsx:640` chama `/collateral/.../photo` (404 vs `/photos`). | Regressão de créditos pagos para análise, parcelas dessincronizadas e upload de fotos quebrado. | Validar máquina de estados estrita, regenerar parcelas na reestruturação e corrigir rota `/photos`. |
| `DEF-HIGH-05` | Contratos & PDF | `contractService.js` omite cronograma e taxas exactas no PDF, imprime `"30 meses"` em créditos diários, usa BI no lugar do NUIT, falha em placeholders `{{client_bi}}/{{loan_amount}}` (comprovado) e `generate` sobrescreve estado `'signed'`. | Contratos juridicamente deficientes e dados errados no PDF. | Incluir tabela de amortização, corrigir tags/unidades e bloquear regeneração se `'signed'`. |
| `DEF-HIGH-06` | Pagamentos & Fluxo de Caixa | `initialBalance` aceita negativos sem auditoria (`cashflow.js:110`); `commissions/:id/pay` não lança saída no caixa; `analytics/dashboard` calcula PAR/Inadimplência/Capital de forma incorrecta; `cashflowService` usa `$match` sem cast de `ObjectId`. | Balanço contabilístico e KPIs de risco distorcidos. | Impor auditoria/regras em caixa, corrigir fórmulas PAR e converter `ObjectId` no `aggregate`. |
| `DEF-HIGH-07` | Arredondamento & Mora | Perda de `0,01 MT` em `1000/3`; `totalPayable != amount + totalInterest` (`0,02 MT` em `price`); créditos `paid` têm multas contínuas; clientes sem telefone não recebem multa; `gracePeriodDays` ignorado. | Divergência contabilística de cêntimos e multas injustas/omitidas. | Usar aritmética inteira em centavos, corrigir ajuste da última parcela e respeitar políticas de carência/estado. |
| `DEF-HIGH-08` | Segurança Auth & Infra | `POST /auth/refresh` não verifica `isBlocked`/revogação; `logout` é stub; JWT em `?token=` (`ClientProfile.jsx:1095`); `resetPasswordToken` salvo em claro + impresso em log; auto-registo ilimitado de `owner`; `role` `requireFeature` é *fail-open*; 2FA `generate` sobrescreve segredo activo. | Persistência de sessão de utilizadores bloqueados e risco de sequestro. | Persistir versão/hash de refresh token, remover `?token=`, hashear reset token e tornar `requireFeature` *fail-closed*. |
| `DEF-HIGH-09` | Segurança API / App | NoSQL injection (`$ne`/`$regex`) em `forgot-password`, `webhook/signature`, `search`; `CORS()` `*`; `helmet` sem `CSP`/`frameguard`; SSRF em `test-email`; `rejectUnauthorized: false` no TLS SMTP; `authLimiter` a `100/15min`; `/api/health` sempre 200 expondo host Atlas/memória. | Vulnerabilidade a ataques de injeção, bypass, SSRF e MITM. | Instalar sanitização NoSQL, restringir CORS/CSP/rate limit, validar hosts SMTP e corrigir `/api/health`. |
| `DEF-HIGH-10` | Notificações Push/Email | Hook `Notification.post('save')` dispara push novamente ao marcar como lida (`PUT /:id/read`) e bloqueia requests HTTP; `communicationService` envia emails agendados para o simulador de SMS; `WhatsAppService` falha em prefixos `82/83` (Tmcel). | Spam de pushes e falha de entrega de lembretes por email/Tmcel. | Verificar `isNew` no hook ou usar fila assíncrona; implementar envio real de email na fila e suportar `82/83`. |
| `DEF-HIGH-11` | Escalabilidade / N+1 | Queries ilimitadas sem `.limit()`/`.lean()` em `analytics.js`, `risk.js`, `credits.js/overdue`, `payments.js/pending`, `documents.js/pending`; N+1 em `reports.js` (`/bom`, `/agent-performance`); falta graceful shutdown (`SIGTERM`). | Esgotamento de RAM/pool DB e timeouts sob carga moderada. | Reescrever via `$group` agregações, impor tecto máximo de paginação (`limit <= 100`) e adicionar shutdown gracioso. |
| `DEF-HIGH-12` | Admin-Web Performance/UI | Bundle único de **2,56 MB** sem `React.lazy`; polling ~381 req/15min/aba (`WhatsAppConnect` 3s); interceptor 401 recarrega `/login` em senha errada; `LoanList`/`PaymentList` sem paginação; `Reports.jsx` `exportToExcel` gera folha vazia. | Carregamento lento em 3G, bloqueio 429 e exportação quebrada. | Aplicar code-splitting (`React.lazy` + `manualChunks`), paginação UI e corrigir interceptor 401/Excel. |
| `DEF-HIGH-13` | Mobile App Permissões & Bugs | `app.json` omite `NSLocationWhenInUseUsageDescription` e permissões Android usadas por `DocumentCenter.js` (**crash iOS**); `babel.config.js` tem Reanimated antes de `transform-remove-console`; `ContractSigner` placeholder com `creditId: undefined`; 2FA crasha login mobile; `google-services.json` não gitignorado; **0% testes mobile**. | Crash nativo iOS, rejeição nas lojas e fluxos quebrados. | Declarar permissões `app.json`, reordenar Babel, suportar 2FA/assinatura real e criar testes Jest mobile. |
| `DEF-HIGH-14` | Legal & Regulatório | Contradição entre `LegalPrivacy.jsx`/`TermsAndConditions.jsx` (~260% TAEG vs "60%"), `LegalTerms.jsx` (60d + erro aritmético) e política Google Play (`< 60d`); Política de Privacidade faz afirmações técnicas falsas (TLS 1.3, logs contínuos, backups encriptados). | Rejeição na Play Store e passivo jurídico por informação enganosa. | Alinhar documentos legais após revisão jurídica moçambicana e corrigir discrepâncias técnicas. |

---

## 3. Defeitos Médios e Baixos (`MÉDIO` / `BAIXO`)

| ID | Sev. | Módulo | Descrição & Evidência | Solução Recomendada |
|---|---|---|---|---|
| `DEF-MED-01` | MÉDIO | Clientes / UI | `ClientProfile.jsx:985` e `ClientList.jsx:113` lêem `client.confidenceAnalysis` (inexistente) mostrando sempre `50% / Nível 3`; `ClientProfile` aceita `.webp` mas backend só aceita `jpeg/jpg/png/pdf`. | Ler `client.riskProfile` e alinhar extensões permitidas. |
| `DEF-MED-02` | MÉDIO | Clientes / Docs | Tipo `'residence_proof'` (`clients.js:633`) vs `'proof_of_address'` (`validation.js:60`, `ClientProfile.jsx`); notificação `'account_verified'` falha validação do enum `Notification.js`. | Padronizar enum de documentos e notificações. |
| `DEF-MED-03` | MÉDIO | Clientes / UI | Falta persistência de aceite de termos no `User` (checkbox hardcoded `readOnly` em `ClientOnboarding.jsx:349`); falta botão de bloqueio no `ClientProfile`; `EntityHistory.jsx` órfão. | Persistir versão/data/IP do consentimento e ligar UI de histórico/bloqueio. |
| `DEF-MED-04` | MÉDIO | Crédito / Rejeição | `PUT /credits/:id/reject` aceita razão vazia no backend (`'Não especificado'`); `approvedAmount <= 0` não bloqueado; `POST /credits/request/:id/insist` sem rate-limit/ownership. | Exigir justificativa não vazia e `approvedAmount >= min`. |
| `DEF-MED-05` | MÉDIO | LoanList / Pagamentos | `LoanList.jsx` envia `riskCategory` ignorado pelo backend; busca cliente não pesquisa por NUIT; `PaymentList.jsx` tem botão CSV morto, rejeição hardcoded e `<img>` que quebra PDFs; `payments.js:92` identifica staff como cliente na notificação. | Implementar filtros/paginação/CSV e viewer condicional PDF/imagem. |
| `DEF-MED-06` | MÉDIO | Auditoria | `auditor` bloqueado em `/audit-logs` (`audit.js:12`, `App.jsx:127`); `AuditLog` não regista 401/403 nem diffs `before/after` e falha em rotas financeiras (`cashflow`, `liquidate`, `restructure`, `toggle-status`). | Liberar leitura ao `auditor`, registar falhas críticas e gravar `before/after`. |
| `DEF-MED-07` | MÉDIO | Contratos | `contracts.js:250` tenta gravar `agentId` inexistente em `Credit.signatureData` e omite IP/UA; `Contract` e `Credit.signedContractUrl` dessincronizam. | Centralizar modelo de contrato e metadata de assinatura. |
| `DEF-MED-08` | MÉDIO | Relatórios & Login UI | `MonthlyReport`/`QuarterlyReport`/`BomReport`/`CashFlow` têm anos hardcoded `[2023..2026]`; `Reports.jsx:725` rotula mal buckets de score; `Login.jsx:260` usa `type="email"` bloqueando login por código/telefone e expõe `"Password123"` no texto da UI. | Gerar anos dinamicamente, corrigir ranges de score e trocar input para `type="text"`. |
| `DEF-MED-09` | MÉDIO | Infra / Logs / Repo | `credits.js:614` escreve `error_log.txt` síncrono; `userController.js:58` devolve `error.stack`; 20+ scripts ad-hoc na raiz de `backend/`; `@notifee/react-native` e `socket.io` mortos em `backend/package.json`. | Usar logger estruturado (Pino/Winston), sanitizar erros em prod e limpar repo. |
| `DEF-MED-10` | MÉDIO | Testes & Carga | Scripts Artillery apontam porta `5000` e rota inexistente `/api/credits`; `new_features_e2e.test.js` não limpa BD; Cypress `login.cy.js` visita `/` em vez de `/login`. | Corrigir e isolar todas as suítes E2E/carga em staging antes do Go-Live. |
| `DEF-MED-11` | MÉDIO | Mobile App | ~25+ dependências mortas (`react-native-webrtc`, `leaflet`, `maps`, etc.); `NetInfo` não usado; falta debounce no simulador; `CollectionsScreen` pesquisa não filtra; `MyCreditsScreen` mostra `"meses"` em créditos diários; `HomeScreen` mostra sigla `'CS'`. | Limpar dependências mortas e corrigir bugs de UI/rede. |
| `DEF-LOW-01` | BAIXO | Qualidade / Lint | `admin-web` apresenta **103 problemas ESLint** (`84 errors`, `19 warnings`); `mobile-app` usa `ImagePicker.MediaTypeOptions` deprecado e mantém 37 `console.*`; `CashTransaction.paymentMethod` mistura enums PT/EN. | Resolver erros ESLint, padronizar enums e configurar remoção segura de logs em prod. |

