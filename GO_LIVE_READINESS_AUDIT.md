# AUDITORIA INTEGRAL DE PRONTIDÃO PARA GO-LIVE (`GO_LIVE_READINESS_AUDIT.md`)

**Sistema:** Plataforma de Gestão de Microcrédito Digital (`Nhiquela / TaquiMola / CrediSmart+`)  
**Workspace Auditado:** `d:\Projectos\microcreditodigital` (`backend/`, `admin-web/`, `mobile-app/`)  
**Data da Auditoria:** 26 de Novembro de 2026  
**Metodologia:** Análise arquitectural e inspecção integral do código-fonte (somente leitura, zero alterações ao código), execução de suítes Jest isoladas em memória (`NODE_ENV=test`), validação unitária automatizada isolada (`simulationService`, `confidenceService`, `statementAnalysisService`, `contractService`, `User.toJSON()`, `MessageSchedule`), `eslint` e análise do build Web. Nenhum dado real ou transferência financeira real foi executado.

---

## 1. Resumo Executivo

**Decisão Final de Go-Live:** **NO-GO (NÃO PREPARADO PARA PRODUÇÃO)**

Embora a plataforma apresente cobertura funcional extensa (painel Web administrativo multi-instituição, app móvel cliente/agente, motor de subscrições, fluxo maker-checker, geração de contratos PDF e relatórios regulatórios), a auditoria técnica, funcional, financeira, de segurança, operacional e legal identificou **múltiplos bloqueadores CRÍTICOS e ALTOS** em todas as camadas críticas do negócio:

1. **Segurança e Isolamento Multi-Tenant:** Todos os ficheiros KYC, contratos PDF e comprovativos em `/uploads` são servidos publicamente sem autenticação (`backend/index.js:87`); existem mais de 25 endpoints com falha de isolamento **IDOR cross-tenant** (e client-to-client); `twoFactorSecret` e `resetPasswordToken` vazam em respostas JSON (`User.js:237-282`); `smtpPassword` é devolvida a clientes autenticados (`subscriptions.js:483`); credenciais SMTP e de contas administrativas estão hardcoded no código; `JWT_SECRET` e `JWT_REFRESH_SECRET` no `.env` ainda usam os valores placeholder do `.env.example`; e existe risco de **Stored XSS** via uploads `.html`/`.svg`.
2. **Integridade Financeira e Contabilística:** Divergência matemática grave entre o simulador de microcrédito (15/21/30 dias) e a gravação/aprovação real (transformando 2.000 MT a 20% por 30 dias — esperado **2.400,00 MT** — em **12.050,70 MT** em `price` ou **14.000,10 MT** em `flat`); método `declining_balance` gera prestações de **0 MT**; liquidação antecipada (`PUT /api/credits/:id/liquidate`) usa nomes de campos inexistentes e liquida dívidas por **0 MT** (além de chamar `cashflowService.registerTransaction`, inexistente); ausência total de **transacções atómicas MongoDB** (`startSession`/`withTransaction`); saída de caixa lançada na aprovação (antes do contrato e desembolso) sem estorno em falha/rejeição; e race conditions de duplo pagamento/duplo desembolso M-Pesa sem idempotência.
3. **Relatórios e Motor de Mora:** Todos os relatórios agregados em `routes/reports.js` sofrem de bug de tipo (`institution: req.user.institution` populado como objecto em vez de `ObjectId` no `$match`) e filtram `Payment.status: 'completed'` quando `payments.js` grava `'confirmed'`, zerando receitas e pagamentos; o **Reporte BdM** (`/api/reports/bom`) usa 6 campos inexistentes e marca PPEs sempre `"Não"`; e `cronService.js` aplica multas a créditos ainda não desembolsados enquanto `messageWorker.js` corre crons em duplicado por side-effect de importação.
4. **Aplicação Móvel (`mobile-app`):** `baseURL` de API força `http://10.0.2.2:4000/api` / `http://localhost:4000/api` (HTTP cleartext) em qualquer build de produção; upload de comprovativo de pagamento está mockado (`mock-image-uri.jpg`); Push Notifications falham 100% por incompatibilidade `ExpoPushToken` vs Firebase FCM (`sendMulticast` removido no `firebase-admin` v12); e `EncryptedStorage` está redireccionado para mock não encriptado em produção.

---

## 2. Arquitectura Identificada

| Camada | Stack & Tecnologia | Ponto de Entrada / Ficheiros-Chave | Comunicação |
|---|---|---|---|
| **Backend API** | Node.js (ESM, v18.16.0 local), Express 4.18, Mongoose 7.0, JWT (`jsonwebtoken`), `bcryptjs`, `pdfkit`, `xlsx`, `node-cron`, `multer`, `helmet`, `express-rate-limit` | `backend/index.js`, `backend/src/routes/` (26 ficheiros), `backend/src/models/` (28 ficheiros), `backend/src/services/` (17 ficheiros), `backend/src/jobs/` (5 ficheiros) | REST JSON (`/api/*`) + static (`/uploads`) |
| **Base de Dados** | MongoDB (local `.env` aponta para cluster remoto Atlas `mongodb+srv://`) | `backend/src/config/database.js` | Mongoose ODM (sem réplica/transacções configuradas no código) |
| **Frontend Admin Web** | React 19.2, Vite 5.4, React Router 7.13, Axios 1.13, `recharts`, `jspdf`, `html2canvas`, `xlsx`, `i18next` | `admin-web/src/App.jsx`, `admin-web/src/api.js`, `admin-web/src/pages/` (49 ecrãs/estilos), `admin-web/src/components/` | REST JSON (`VITE_API_URL` / `:4000/api`) |
| **Aplicação Móvel** | Expo ~54.0.35 / React Native 0.81.5 / React 19.1, React Navigation 7, Axios 1.11, `expo-notifications`, `expo-location` | `mobile-app/App.js`, `mobile-app/app.json`, `mobile-app/eas.json`, `mobile-app/src/services/api.js`, `mobile-app/src/screens/` | REST JSON (hardcoded `:4000/api` em dev) |
| **Serviços Externos** | Vodacom M-Pesa (B2C/C2B), Movitel e-Mola, Twilio (SMS), Gmail SMTP (`nodemailer`), Firebase Admin FCM, WhatsApp Web (`whatsapp-web.js` / Puppeteer) | `mpesaService.js`, `mpesa.js`, `emola.js`, `sms.js`, `emailService.js`, `pushNotification.js`, `whatsappService.js` | HTTP/SMTP/WebSocket Puppeteer (maioria em modo simulado/incompleto) |

---

## 3. Módulos Auditados

1. **Autenticação, Sessões & 2FA** (`auth.js`, `middleware/auth.js`, `Login.jsx`, `ForgotPassword.jsx`, `ResetPassword.jsx`)
2. **Gestão de Clientes & Documentos KYC** (`clients.js`, `documents.js`, `User.js`, `Document.js`, `ClientOnboarding.jsx`, `ClientProfile.jsx`, `ClientList.jsx`, `PendingDocuments.jsx`)
3. **Pedidos, Análise, Aprovação & Contratos de Crédito** (`credits.js`, `contracts.js`, `contractTemplates.js`, `Credit.js`, `Contract.js`, `ContractTemplate.js`, `simulationService.js`, `contractService.js`, `LoanList.jsx`, `LoanDetail.jsx`, `CreditRequestPremium.jsx`, `ContractViewer.jsx`, `ContractTemplates.jsx`)
4. **Risco, Confiança, Limites Progressivos & Extratos** (`risk.js`, `confidence.js`, `confidenceService.js`, `creditLimitService.js`, `statementAnalysisService.js`, `RiskManagement.jsx`, `CreditSimulatorSettings.jsx`)
5. **Desembolso & Gateways** (`credits.js`, `mpesaService.js`, `mpesa.js`, `emola.js`)
6. **Prestações, Pagamentos & Fluxo de Caixa** (`payments.js`, `cashflow.js`, `Installment.js`, `Payment.js`, `CashTransaction.js`, `cashflowService.js`, `PaymentList.jsx`, `CashFlow.jsx`)
7. **Cobranças, Agendamentos, Notificações & Comunicação** (`cronService.js`, `messageWorker.js`, `overdueHandling.js`, `interestCalculation.js`, `paymentReminders.js`, `whatsappJobs.js`, `notifications.js`, `sms.js`, `whatsapp.js`, `communicationRoutes.js`, `pushNotification.js`, `emailService.js`)
8. **Relatórios & Analítica (incl. BdM)** (`reports.js`, `analytics.js`, `Reports.jsx`, `MonthlyReport.jsx`, `QuarterlyReport.jsx`, `BomReport.jsx`, `Dashboard.jsx`, `GlobalDashboard.jsx`)
9. **Multi-Instituição, RBAC, Auditoria, Comissões & Subscrições** (`institutions.js`, `users.js`, `roles.js`, `rbac.js`, `audit.js`, `commissions.js`, `subscriptions.js`, `promotions.js`, `creditPackages.js`)
10. **Aplicação Móvel** (`mobile-app/src/**`, `app.json`, `eas.json`, `metro.config.js`, `babel.config.js`)

---

## 4. Funcionalidades Efectivamente Implementadas

* **Autenticação base:** Registo de clientes e owners, login com `bcrypt` + JWT + refresh token, fluxo TOTP 2FA no `admin-web` e recuperação de senha por token via email.
* **Subscrições e Pacotes SaaS (`admin-web` + `backend`):** Criação de pacotes pelo Super Admin, período experimental de 7 dias, upload/aprovação de comprovativo de subscrição, bloqueio quando expirado/pendente e controlo de cota máxima de utilizadores por pacote (confirmado via suítes Jest).
* **RBAC base por catálogo de permissões:** `checkUserPermission`, `DEFAULT_ROLE_PERMISSIONS` para 14 perfis nativos, papéis customizados por instituição e `approvalLimit` na aprovação de crédito.
* **Workflow administrativo Web de Créditos:** Listagem, ficha detalhada (`LoanDetail.jsx`), fluxo de análise → pedido/aplicação de correcção com evidência e histórico (`workflowHistory`) → aprovação → assinatura em ecrã (`agent-sign`) → visualização de contrato PDF embebido.
* **Pagamentos & Fluxo de Caixa (fluxo base Web):** Submissão de comprovativo (`POST /api/payments`), aprovação/rejeição no painel administrativo, e consulta de saldo/movimentos em `CashFlow.jsx`.
* **Simulador & Análise Heurística:** Simulação `price`, `sac`, `flat`, `simples`, `composto`, exportação PDF/Excel em `Reports.jsx` / `LoanList.jsx` e leitor `.xlsx/.csv` em `statementAnalysisService.js`.

---

## 5. Funcionalidades Incompletas / Simuladas / Mortas

| Funcionalidade | Estado Real Verificado no Código |
|---|---|
| **Envio real de SMS (`sms.js`)** | **100% Simulado** — inicialização e chamada ao SDK Twilio comentadas (`sms.js:26,48-53`); grava `SmsLog` falso com `status: 'sent'`. |
| **Desembolso `e-Mola` e `bank_transfer`** | **Não integrado** — `approve-disbursement` (`credits.js:1710`) ignora e-Mola/transferência bancária e marca o crédito `active` sem transferir; `emola.js` e `mpesa.js` (C2B) são código morto e `validateWebhook` é stub inseguro. |
| **Assinatura digital remota (`sendForSignature`)** | **Simulada (Mock)** — gera URL fictícia `https://sign.microcredito.co.mz/sign/...` (`contractService.js:426-432`) sem integrar provedor nem enviar notificação; webhook em `contracts.js:277` está bloqueado por middleware `protect`. |
| **Assinatura por OTP do cliente (`sign-contract`)** | **Incompleta** — aceita `method: 'otp'` sem gerar nem validar OTP e sem atualizar o documento `Contract`. |
| **Análise automática de extratos PDF/Imagem** | **Simulada** — `statementAnalysisService.js:11-69,149-151` inventa movimentos fictícios quando o ficheiro é PDF, imagem ou inexistente. |
| **Push Notifications (Mobile ↔ Backend)** | **Quebrada** — mobile envia Expo Push Token; backend usa FCM directo (incompatível) e chama método removido `sendMulticast` no `firebase-admin` v12 (`pushNotification.js:98`). |
| **Upload de pagamento e Assinatura no Mobile** | **Mock / Quebrada** — `PaymentScreen.js:14-21` usa `'mock-image-uri.jpg'`; `ContractSigner.js` exibe texto hardcoded e recebe `creditId = undefined` desde `ProfileScreen.js:128`. |
| **Módulo de Cobranças (Contactos & Acordos)** | Permissões `cobrancas.contact` e `cobrancas.negotiate` existem no catálogo (`rbac.js`), mas não há modelo, API ou tela para registar contactos/promessas de pagamento; `overdueHandling.js` e `interestCalculation.js` nunca são iniciados. |
| **Atendimento ao Cliente / Reclamações** | **Inexistente** — sem módulo de tickets/protocolos/SLA ou livro de reclamações digital. |
| **Consentimento LGPD/Privacidade e Bloqueio UI** | Sem persistência de aceite de termos/versão/data no `User`; `ClientOnboarding.jsx:349` tem checkbox estático `checked readOnly`; bloqueio de cliente não tem UI; `EntityHistory.jsx` está órfão. |
| **Backups e Disaster Recovery** | **Inexistente** — sem scripts de backup/restore, verificação de integridade ou política de retenção de BD e `/uploads`. |

---

## 6. Testes Executados

| Categoria | Comando / Método Executado | Escopo |
|---|---|---|
| **Suítes Jest Offline / Mocked (`backend`)** | `npx cross-env NODE_ENV=test NODE_OPTIONS=--experimental-vm-modules jest --runInBand` nas 7 suítes isoladas (`auth.test.js`, `auth_integration.test.js`, `mpesa.test.js`, `rbac_workflow_e2e.test.js`, `notifications_and_email_config.test.js`, `subscription_packages.test.js`, `subscription_user_limits_e2e.test.js`) | Auth, RBAC, M-Pesa simulador, Notificações/SMTP, Pacotes & Limites de Subscrição |
| **Verificação Unitária Isolada em Memória (`run_go_live_unit_audit.mjs`)** | Execução directa ESM contra os módulos reais do backend (`NODE_ENV=test`, zero gravações na BD) | `simulationService`, `confidenceService`, `statementAnalysisService`, `contractService`, `cashflowService`, `User.toJSON()`, `MessageSchedule.validateSync()`, flags booleanas `.env` vs `.env.example` |
| **Análise Estática ESLint (`admin-web`)** | `npm run lint` em `d:\Projectos\microcreditodigital\admin-web` | Qualidade e erros estáticos em JS/JSX/Cypress |
| **Métricas de Build (`admin-web/dist/assets`)** | Medição directa dos artefactos compilados existentes em `admin-web/dist/assets` | Dimensão dos bundles JS/CSS gerados |
| **Verificação de Testes Mobile (`mobile-app`)** | `npx jest --passWithNoTests` em `d:\Projectos\microcreditodigital\mobile-app` | Existência e execução da suíte de testes mobile |

---

## 7. Testes Aprovados

* **6 de 7 suítes Jest executadas (37 de 38 casos individuais aprovados):**
  * `tests/subscription_user_limits_e2e.test.js` — **5/5 aprovados** (trial 7 dias, pacotes, bloqueio pós-trial, cota 1/3/5/ilimitado, gestão Super Admin).
  * `tests/notifications_and_email_config.test.js` — **3/3 aprovados** (badge `pendingPayments`, alerta email mockado, mascaramento SMTP nesse contexto específico de configuração).
  * `tests/subscription_packages.test.js` — **5/5 aprovados** (pacotes e feature gating em mocks).
  * `tests/rbac_workflow_e2e.test.js` — **16/16 aprovados** (catálogo de permissões, SoD unitário quando `createdBy` é explicitamente injectado no objeto mockado, limites de aprovação).
  * `tests/auth_integration.test.js` — **4/4 aprovados** (acesso com/sem/expirado JWT).
  * `tests/mpesa.test.js` — **2/2 aprovados** (simulador local M-Pesa sucesso e rejeição prefixo `82`).
  * `tests/auth.test.js` — **2/3 aprovados** (`POST /register` sucesso e duplicado).
* **Verificações unitárias em `run_go_live_unit_audit.mjs` aprovadas:**
  * `confidenceService.calculateConfidence`: cliente novo devolve Nível `3` (`Moderado`, score `500`); crédito em atraso reduz para Nível `1` (`Muito Arriscado`, score `0`, `defaultRate: 100`).
  * `User.toJSON()` remove efectivamente `password` (`hasPassword: false`).

---

## 8. Testes Reprovados (Comportamento Defeituoso Confirmado)

1. **`tests/auth.test.js` → `POST /api/auth/login` (`1 failed`):** Devolveu HTTP `500` em vez de `200` contra o mock existente.
2. **Simulação vs Crédito Real (`2.000 MT, 30 dias, 20%`):** Regra bullet espera `1` parcela de `2.400,00 MT` (`400 MT` juros). `calculateSimulation(..., 30, 20, 'daily', ..., 'price'/'flat'/'composto')` devolveu **30 parcelas**, total **`12.050,70 MT`** (`price`), **`14.000,10 MT`** (`flat`) e **`474.752,70 MT`** (`composto`).
3. **Método `declining_balance` (`10.000 MT, 3 meses, 10%`):** Devolveu parcelas **`[0, 0, 10000]`**, **`totalInterest: 0`** e **`totalPayable: 10000`**.
4. **Arredondamento (`1.000 MT, 3 meses, 0%`):** Parcelas `[333.33, 333.33, 333.33]`, soma `999.99 MT` — **perda de `0,01 MT` de capital**. Em `10.000 MT, 6 meses, 10% price`, `totalPayable` (`13776.42`) diverge de `capital + totalInterest` (`13776.44`).
5. **Análise de Extrato (`analyzeStatement` com ficheiro PDF inexistente e renda `0`):** Devolveu `analyzed: true`, `averageMonthlyIncome: 29480`, `transactionCount: 12`, `isEligible: true`, `debtToIncomeRatio: 19.5` (fabricou rendimentos fictícios).
6. **Exposição em `User.toJSON()`:** `hasTwoFactorSecret: true` e `hasResetPasswordToken: true` presentes no JSON serializado.
7. **`cashflowService.registerTransaction`:** `false` (`cashflowService` exporta apenas `['getCurrentBalance']`), quebrando `PUT /api/credits/:id/liquidate`.
8. **`contractService.parseTemplate`:** Para crédito de `30 dias` (`periodicity: 'daily'`) e sem NUIT, gerou `"Prazo: 30 meses | BI: 110100001A | NUIT: 110100001A"`; para placeholders do template padrão da instituição (`{{client_bi}}`, `{{loan_amount}}`, `{{current_date}}`), deixou-os sem substituição; além de lançar `TypeError` se `credit._id` for omitido.
9. **`MessageSchedule.validateSync()` com parâmetros reais do `cronService.js`:** Falhou nos 3 campos **`['channel', 'type', 'priority']`**.
10. **Configuração `.env` de ambiente:** `nodeEnv: "development"`, `jwtSecretIsPlaceholder: true`, `jwtRefreshIsPlaceholder: true`, `mpesaKeyIsPlaceholder: true`, `emolaKeyIsPlaceholder: true`, `twilioSidIsPlaceholder: true`, `hasClientUrl: false`, `hasEmailUser: false`, `hasEmailPass: false`, `firebaseJsonInBackendRoot: true`.
11. **`admin-web` ESLint:** Reprovado com **103 problemas (`84 errors`, `19 warnings`)**.
12. **`admin-web` Bundle Web:** `index-CGYIsD_8.js` = **`2.558,45 KB`** (2,56 MB monolítico) — muito acima do limite de 500 KB recomendado para redes móveis em Moçambique.
13. **`mobile-app` Testes:** **`0` ficheiros de teste** (`No tests found, exiting with code 0`).

---

## 9. Testes Não Executados e Respectivas Justificações

| Teste / Suíte Não Executada | Justificação Objectiva |
|---|---|
| **Ciclo E2E Integral (20 passos) em `MongoMemoryServer` HTTP+BD real** | `MongoMemoryServer` falhou no arranque neste ambiente devido à arquitectura Node local (`UnknownArchitectureError: Unsupported Architecture: "ia32"` em Node `v18.16.0`), sem binário `mongod.exe` local instalado. |
| **6 suítes Jest E2E contra `localhost:4000` (`full_workflow_mobile_to_web.test.js`, `mobile_e2e_flow.test.js`, `mobile_loan_and_payment_history.test.js`, `new_features_e2e.test.js`, `superadmin_roles_management.test.js`, `users_batch_delete.test.js`)** | Não executadas propositadamente porque apontam para `http://localhost:4000/api` (ligado no `.env` a MongoDB Atlas remoto) e criam/alteram/apagam utilizadores e transacções, violando a regra de não alterar dados reais. |
| **Testes de Carga Artillery (`auth-load.yml`, `credits-load.yml`, `mixed-load.yml`)** | Não executados porque dependem de servidor + MongoDB vivo e contêm defeitos nos scripts (porta `5000` em vez de `4000`, endpoint inexistente `POST /api/credits`, bloqueio pelo `authLimiter`). |
| **Testes E2E Cypress (`admin-web/cypress/e2e/login.cy.js`)** | Não executados contra servidores vivos; além disso o teste está quebrado na origem (`cy.visit('/')` abre a `LandingPage` em vez de `/login`). |
| **Testes Funcionais em Dispositivo Android/iOS (`mobile-app`) & Gateways Reais (M-Pesa, e-Mola, Twilio, FCM)** | Sem dispositivo físico/emulador EAS nem credenciais/sandbox/UAT homologados de produção configurados no ambiente; transacções reais são expressamente proibidas na auditoria. |

---

## 10. Problemas Críticos (`CRÍTICO` — Impeditivos de Go-Live)

Resumo completo registado com evidência técnica, reprodução e remediação em [`GO_LIVE_DEFECTS.md`](file:///d:/Projectos/microcreditodigital/GO_LIVE_DEFECTS.md):

* **Segurança & Isolamento:**
  * `DEF-CRIT-01`: Exposição pública sem autenticação de todos os documentos/contratos em `/uploads` (`backend/index.js:87`).
  * `DEF-CRIT-02`: IDOR cross-tenant em 12+ rotas de crédito (`credits.js`), documentos (`documents.js`), clientes/verificação/bloqueio (`clients.js`), contratos (`contracts.js`), comissões, risco e confiança.
  * `DEF-CRIT-03`: IDOR client-to-client permitindo a qualquer cliente ler perfis/BI/NUIT de outros clientes (`clients.js:211-240`) e contratos PDF alheios (`contracts.js:141-158`).
  * `DEF-CRIT-04`: Vazamento de `twoFactorSecret` e `resetPasswordToken` em respostas JSON (`User.js:237-282`) e de `smtpPassword` da instituição para clientes (`subscriptions.js:483`).
  * `DEF-CRIT-05`: Credenciais SMTP (`emailService.js:25-26`) e contas administrativas (`seed*.js`) hardcoded + JWT secrets no `.env` ainda em placeholder + chave JSON Firebase na raiz.
  * `DEF-CRIT-06`: Mass Assignment em `PUT /api/institutions/my` (`institutions.js:243-282`) permitindo auto-promoção gratuita de plano SaaS e features `['*']`.
  * `DEF-CRIT-07`: Endpoints `/api/cashflow/*` (incl. `PUT`/`DELETE`) e `/api/reports/*` (incl. BdM Excel) acessíveis por `role: 'client'` e sem auditoria.
  * `DEF-CRIT-08`: Stored XSS via uploads `.html`/`.svg` (`upload*Middleware.js` + `/uploads` estático).
  * `DEF-CRIT-09`: Escalação vertical/horizontal em `/api/users/*` + bypass de `mustChangePassword` no backend + reset previsível `"Password123"`.
* **Financeiro, Pagamentos, Desembolso & BD:**
  * `DEF-CRIT-10`: Divergência matemática grave entre simulador 15/21/30d (`credits.js:183`) e `simulationService.js` + `CreditRequestPremium.jsx` (juro anual enviado como mensal).
  * `DEF-CRIT-11`: Método `declining_balance` gera prestações de `0 MT` (`simulationService.js`).
  * `DEF-CRIT-12`: Liquidação antecipada (`PUT /api/credits/:id/liquidate`) usa campos inexistentes e quita por `0 MT` + crash `cashflowService.registerTransaction`.
  * `DEF-CRIT-13`: Ausência total de transacções atómicas MongoDB (`startSession`/`withTransaction`) + race conditions de duplo pagamento (`payments.js:153`) e duplo desembolso M-Pesa (`credits.js:1670`).
  * `DEF-CRIT-14`: Saída de caixa lançada na aprovação (não no desembolso) sem reserva nem estorno; `remainingBalance` nunca actualizado (`0 MT`).
  * `DEF-CRIT-15`: Alocação de pagamento ignora `lateFee` (contabiliza multa como amortização de capital) e `POST /payments` não aplica validação (`paymentValidation`).
  * `DEF-CRIT-16`: Endpoint `toggle-status` (`credits.js:1952`) permite a agentes marcar/desmarcar parcelas pagas sem pagamento, caixa nem auditoria.
  * `DEF-CRIT-17`: Todos os relatórios (`reports.js`) e BdM (`/bom`) retornam dados zerados/falsos (`req.user.institution` objecto em `$match`, `Payment.status: 'completed'` vs `'confirmed'`, 6 campos inexistentes no BdM, PPE sempre `"Não"`).
  * `DEF-CRIT-18`: Segregação de funções (Maker-Checker) contornada (`createdBy`/`agent` nunca gravados em `POST /request`).
  * `DEF-CRIT-19`: Zero backups/restore automatizados + hard-delete em massa de instituições/utilizadores criando registos órfãos + `connection` failure não encerra API.
* **Integrações, Automação & Mobile:**
  * `DEF-CRIT-20`: SMS 100% simulado (`sms.js:48-53`), assinatura remota mock (`contractService.js:426`), `e-Mola`/transferência ignorados no desembolso, webhook sem assinatura, e análise de extratos PDF/imagem fabrica transações fictícias (`statementAnalysisService.js`).
  * `DEF-CRIT-21`: Crons duplicados por import de `messageWorker.js`, multas cobradas a créditos não desembolsados, e `ValidationError` em `MessageSchedule`.
  * `DEF-CRIT-22`: Mobile `baseURL` hardcoded em `10.0.2.2`/`localhost` HTTP, upload de comprovativo mockado (`PaymentScreen.js`), push notifications quebradas (Expo vs FCM + `sendMulticast`), JWT em texto plano (mock de `EncryptedStorage` activo em produção) e bug `periodicity: 'monthly'` em `AgentRequestCreditScreen.js`.

---

## 11. Problemas de Alta Prioridade (`ALTO`)

* Transições ilegais na máquina de estados (`analyze`, `recommend`, `restructure` sem validar estado actual; estado `'under_review'` ausente do enum).
* Bypass de KYC/documentos/limites quando pedido é criado por agente + `validation.js` bloqueia mínimo de `500 MT` prometido no simulador (`minAmount: 500` vs `min: 1000`).
* Índices multi-tenant (`institution`) ausentes em `Credit`, `Installment`, `Payment`, `Document`, `Notification`, e colisão E11000 multi-tenant em `Simulation.simulationNumber` e `CommunicationTemplate.name`.
* Fórmulas erradas de PAR (>100%), Taxa de Inadimplência, Capital em Carteira (sem descontar amortizações) e gráfico misturando créditos vs parcelas no `Dashboard`.
* Erros de arredondamento IEEE-754 e `totalPayable` dessincronizado de `lateFee`.
* CORS `*`, Helmet `CSP: false`/`frameguard: false`, NoSQL injection/ReDoS em `$regex` e `forgot-password`, `authLimiter` sem `trust proxy` e a 100 req/15min, JWT em `?token=`, refresh token sem revogação nem check de `isBlocked`, SSRF em `test-email`, `rejectUnauthorized: false` no TLS SMTP.
* Puppeteer/Chromium (`whatsapp-web.js`) no processo da API Express; `compression` não montado; N+1 severos e `.find()` sem limite em `analytics.js`, `reports.js`, `risk.js`; hook bloqueante em `Notification.post('save')`; falta de graceful shutdown.
* `admin-web`: bundle monolítico 2,56 MB (zero `React.lazy`), polling de ~381 req/15min/aba (`WhatsAppConnect` a 3s!), interceptor 401 quebra ecrã de login, `LoanList`/`PaymentList` sem paginação UI, `Reports.jsx` `exportToExcel` vazio.
* `mobile-app`: crash iOS em `DocumentCenter` (falta `NSLocationWhenInUseUsageDescription` em `app.json`), `RegisterScreen` falha sempre para agente, `ContractSigner` com texto placeholder e `creditId: undefined`, ordem errada de `babel.config.js`, 2FA quebra login mobile, 0 testes.
* Legal/Regulatório: contradições entre `LegalPrivacy.jsx`/`TermsAndConditions.jsx` (~260% TAEG vs "máx. 60%") e `LegalTerms.jsx` (60 dias, erro aritmético), risco Google Play Personal Loans (`< 60 dias`), declarações técnicas inverídicas na Política de Privacidade.

---

## 12. Problemas Médios e Baixos (`MÉDIO` e `BAIXO`)

* **Médios:** Duplicação de contratos entre `Credit.signedContractUrl` e `Contract`, PDF contratual sem cronograma nem discriminação de encargos/multa real, `{{term}}` sempre em `"meses"`, `client.confidenceAnalysis` inexistente lido em `ClientProfile.jsx`/`ClientList.jsx`, notificações com `type: 'account_verified'` inválido, botão CSV morto em `PaymentList.jsx`, `Login.jsx` `<input type="email">` bloqueia código/telefone de operador, anos `[2023..2026]` hardcoded em filtros de relatórios, `error_log.txt` síncrono sem rotação, 20+ scripts ad-hoc na raiz de `backend/`, `auditor` bloqueado em `/audit-logs`, `AuditLog` só regista `2xx` sem `before/after`, ~25+ dependências mortas no `mobile-app`, sem `NetInfo`/retry e falta debounce no `CreditSimulatorScreen`.
* **Baixos:** Múltiplas inconsistências de idioma nos enums (`PaymentMethod` PT/EN), variáveis de ambiente por preencher em `.env.example`, 84 erros/19 avisos ESLint no `admin-web`, `mobile-app` usando `ImagePicker.MediaTypeOptions` deprecado e 37 `console.*`.

*(Lista detalhada com IDs `DEF-CRIT-*`, `DEF-HIGH-*`, `DEF-MED-*`, `DEF-LOW-*` em [`GO_LIVE_DEFECTS.md`](file:///d:/Projectos/microcreditodigital/GO_LIVE_DEFECTS.md)).*

---

## 13. Análise Financeira

### 13.1 Consistência da Carteira e Caixa
* **Divergência Conceptual e Operacional:** `PUT /:id/approve` debita `CashTransaction` (`saida / emprestimo_concedido`, método hardcoded `'dinheiro'`) antes de haver contrato assinado ou transferência real de fundos. Não existe estado contabilístico de *capital reservado*, e rejeições pós-aprovação não estornam o caixa.
* **Integridade de Caixa Quebrada:** Qualquer `client` ou staff sem permissão financeira pode editar (`PUT /transaction/:id` com Mass Assignment) ou eliminar (`DELETE /transaction/:id`) registos financeiros confirmados sem `AuditLog`.
* **Saldos Não Actualizados:** `Credit.remainingBalance` inicia em `0` e nunca é actualizado na aprovação, desembolso ou pagamento (só na liquidação quebrada); `CashTransaction.balance` é sempre `0`.

### 13.2 Tabela Comparativa de Cálculos Financeiros (Esperado vs Obtido Empiricamente)

| Cenário de Teste | Cálculo Esperado Independente | Resultado Real Obtido no Sistema | Desvio / Veredicto |
|---|---|---|---|
| **Microcrédito 30d:** `2.000 MT`, `20%`, `30d` (Simulador vs BD `price`) | `1` parcela; Juros `400,00 MT`; Total `2.400,00 MT` | Simulador `/simulate`: `2.400,00 MT` (1 parcela). BD via `simulationService` (`price`): **`30` parcelas de `401,69 MT` = `12.050,70 MT`** (juros `10.050,77 MT`) | **+9.650,70 MT (+402%) — CRÍTICO** |
| **Microcrédito 30d** em `flat` vs `composto` (`simulationService`) | `1` parcela de `2.400,00 MT` | `flat`: **`14.000,10 MT`** (30×466,67); `composto`: **`474.752,70 MT`** | **Inaceitável — CRÍTICO** |
| **`declining_balance`:** `10.000 MT`, `3 meses`, `10%` | Amortização decrescente com juros > 0 e 3 parcelas proporcionais | **`[0, 0, 10.000]` MT**, Juros **`0 MT`**, Total **`10.000 MT`** | **Parcelas e juros zerados — CRÍTICO** |
| **Arredondamento:** `1.000 MT`, `3 meses`, `0%`, `flat` | Soma das 3 prestações = **`1.000,00 MT`** (ex.: `333,33 + 333,33 + 333,34`) | `[333.33, 333.33, 333.33]` → soma = **`999,99 MT`** (`0,01 MT` perdidos) | **Perda de capital por arredondamento — ALTO** |
| **Coerência Price:** `10.000 MT`, `6 meses`, `10%`, `price` | `Total a Pagar = Capital + Total Juros` | `totalPayable = 13.776,42 MT`, `Capital + totalInterest = 13.776,44 MT` | **Desvio `0,02 MT` — ALTO** |
| **Liquidação Antecipada (`PUT /liquidate`):** crédito com saldo em aberto | Cobrança de capital + juros proporcionais + multas e lançamento no caixa | Lê `principalAmount`/`interestAmount` (inexistentes → `0`); quita por **`0 MT`** ou lança **`NaN`** / **`TypeError: registerTransaction is not a function`** | **Perda total de receita / crash — CRÍTICO** |
| **Alocação Pagamento com Multa (`lateFee = 200`, pagamento `300`)** | `200 MT` → `multa`, restante → `juros`/`capital` | `0 MT` → `multa`; tudo contabilizado em `principalPaid` (`reembolso_emprestimo`) / `interestPaid` | **Contabilidade errada — CRÍTICO** |

---

## 14. Análise de Segurança

* **Classificação Geral:** Risco **EXTREMO** para dados pessoais (KYC/BI/NUIT/selfies/salários), fundos da instituição (desembolso M-Pesa e caixa) e governação SaaS multi-tenant.
* **Principais vectores exploráveis por inspecção estática e verificação unitária:**
  1. **Exposição não autenticada de ficheiros** (`/uploads/*` público).
  2. **Quebra de isolamento multi-tenant** (ausência de filtro `institution` em `credits.js`, `documents.js`, `clients.js`, `contracts.js`, `risk.js`, `confidence.js`, `commissions.js`) e **client-to-client IDOR** (`GET /clients/:id`, `GET /contracts/credit/:creditId`, `/cashflow/*`, `/reports/*`, `/communication/*`).
  3. **Exposição de segredos:** `User.toJSON()` vaza `twoFactorSecret` e `resetPasswordToken` (`hasTwoFactorSecret: true`, `hasResetPasswordToken: true`); `/subscriptions/current` vaza `smtpPassword`; credenciais SMTP e admin hardcoded; `.env` com `JWT_SECRET` placeholder.
  4. **Execução arbitrária de scripts no navegador (Stored XSS)** via upload de `.html`/`.svg` servidos pela origem da API.
  5. **Escalação de privilégios & Mass Assignment:** `PUT /institutions/my` (altera plano/limites SaaS), `PUT /users/:id` (`manager` promove-se / apaga `owner`), bypass backend de `mustChangePassword`.
  6. **Injections & Infra:** NoSQL injection (`$ne`/`$regex`) em `forgot-password`, `webhook/signature` e filtros query; SSRF em `test-email`; CORS `*`; Helmet `CSP: false`; tokens em URL (`?token=`); mobile JWT em `AsyncStorage` plano.

---

## 15. Análise de Desempenho

* **Backend:**
  * Falta de índices `institution` nas colecções `Credit`, `Installment`, `Payment`, `Document`, `Notification` → todas as listagens e relatórios executam **COLLSCAN**.
  * Loop N+1 em `reports.js` (`/bom` dispara `Payment.aggregate` por cada crédito dentro de `Promise.all`) e `analytics.js` (`/dashboard` com 18+ `await` sequenciais e `.find()` ilimitados em RAM; `/global` em loop N+1).
  * `compression` não montado em `index.js`; `rateLimit` sem `trust proxy` arrisca bloqueio global 429; Puppeteer/Chromium no processo principal da API consome 300–600 MB RAM e bloqueia escalonamento horizontal.
* **Admin-Web:**
  * Bundle principal de **2.558,45 KB** (`2,79 MB` totais em `dist/assets`) sem `React.lazy` nem `manualChunks`.
  * Polling de ~**381 requisições a cada 15 min por aba aberta** (`WhatsAppConnect` 3s + `NotificationBell` 20s + `Sidebar` 25s), aproximando-se sozinho do limite global de 500 req/15min por IP.
  * **Zero resultados de testes de carga** (scripts Artillery existem com rotas/portas erradas e nunca foram executados).

---

## 16. Análise Operacional (Incl. Mobile & Governança)

* **Aplicação Móvel (`mobile-app`):** Inviável para distribuição nas lojas no estado actual — falha na comunicação por URL HTTP local/emulador (`10.0.2.2`/`localhost`), pagamento sem selector real de ficheiro, push notifications incompatíveis, crash nativo iOS por falta de declaração de localização em `app.json`, `agent` cria prazos diários como meses, e **zero testes unitários/E2E**.
* **Operação & Suporte:** Falta janela operacional de atendimento/reclamações com protocolo, histórico de actividade no perfil do cliente (`EntityHistory.jsx` órfão), UI para bloqueio de clientes, UI de paginação em `LoanList`/`PaymentList`, e acesso funcional do `auditor` aos logs de auditoria.
* **Infraestrutura & Resiliência:** Sem monitorização/APM, sem logging estruturado nem rotação de logs, sem shutdown gracioso (`SIGTERM`), servidor inicia mesmo sem conexão ao MongoDB, e discos efémeros perdem `/uploads` e `.wwebjs_auth`.

---

## 17. Requisitos Externos Ainda por Validar (Fora do Software — Moçambique)

A existência de código ou páginas legais no sistema **não comprova conformidade legal ou autorização regulatória**. Permanecem pendentes de validação institucional/documental externa:

1. **Licenciamento / Registo no Banco de Moçambique (BdM):**
   * Enquadramento formal perante o **Decreto n.º 57/2004** (Regulamento das Microfinanças e suas alterações) e a **Lei n.º 20/2020 (LICSF)**: registo/licença válida de cada Operador de Microcrédito (Categoria D) ou Microbanco.
   * Clarificação jurídica se a **Nhiquela Serviços & Consultoria, SU, LDA** actua apenas como fornecedora tecnológica SaaS ou como concedente de crédito (evitar exercício ilegal de actividade financeira).
   * Validação jurídica do preçário, cálculo e divulgação da **TAEG/APR** e legalidade da multa fixa diária (100 MT/dia) face aos limites legais e Lei de Defesa do Consumidor (**Lei n.º 22/2009**).
2. **Prevenção de Branqueamento de Capitais / AML-CFT (Lei n.º 11/2022 & GIFiM):**
   * Nomeação do Oficial de Compliance/AML por instituição, manuais KYC/CDD/EDD, protocolo de reporte ao **GIFiM** e rastreio real de **PPEs** (actualmente hardcoded `"Não"` no reporte BdM).
3. **Obrigações Fiscais e Comerciais (Autoridade Tributária — AT):**
   * Registo comercial, NUIT, enquadramento fiscal (IRPC, IVA/ISPC, Imposto de Selo sobre contratos de mútuo) e facturação certificada SaaS.
4. **Contratos Formais, Protecção de Dados & Lojas de Apps:**
   * Contratos SaaS + **Acordos de Processamento de Dados (DPA)** entre a Nhiquela e as instituições clientes; revisão jurídica dos contratos de mútuo e cláusulas de assinatura electrónica (**Lei n.º 3/2017**).
   * Homologação comercial e técnica em produção/UAT com **Vodacom M-Pesa**, **Movitel e-Mola**, agregador **SMS (Twilio ou local MOÇAMBIQUE)** e servidor SMTP corporativo.
   * Conformidade com a política **Google Play Personal Loans** (submissão de licença regulatória local e adequação de prazos mínimos caso prazos de 15–30 dias sejam abrangidos pela restrição < 60 dias).
5. **SOPs e Continuidade de Negócio:**
   * Manuais operacionais de Comité de Crédito, reconciliação diária M-Pesa/caixa, gestão de reclamações, plano de resposta a incidentes e teste real de backup/restauro MongoDB Atlas PITR + S3.

---

## 18. Recomendações para Resolução

1. **Segurança Imediata:** Rodar todas as credenciais expostas (Gmail SMTP, `JWT_SECRET`, `JWT_REFRESH_SECRET`, Firebase JSON, senhas dos seeds); remover `/uploads` público; fechar todos os IDORs (`institution: req.institutionId`, ownership por `client`, RBAC estrito em `cashflow`, `reports`, `communication`, `users`); remover `twoFactorSecret`/`resetPasswordToken`/`smtpPassword` das respostas JSON; bloquear `.html`/`.svg` nos uploads; restringir CORS, activar `trust proxy`, `CSP` e rate limits estritos no login/reset.
2. **Reconstrução Financeira:** Unificar toda a lógica de simulação, pedido, aprovação, parcelas e contrato numa única função financeira com aritmética em centavos (inteiros); implementar transacções atómicas MongoDB (`startSession`/`withTransaction`) em aprovação, desembolso, pagamento e liquidação; mover débito de caixa para o desembolso; remover `PUT/DELETE` em `CashTransaction` e `toggle-status`; implementar alocação `lateFee -> interest -> principal`; corrigir `/liquidate`, `remainingBalance`, `reports.js` (`req.institutionId` + `confirmed`), `BomReport` e `cronService.js`.
3. **Mobile & Integrações:** Apontar `mobile-app` para variável HTTPS de produção (`EXPO_PUBLIC_API_URL`), guardar tokens em `expo-secure-store` (sem mock de `EncryptedStorage` em prod), substituir mock de `PaymentScreen.js`, harmonizar Push Notifications (`expo-server-sdk` ou FCM nativo com `sendEachForMulticast`), corrigir `app.json` (iOS localização), `babel.config.js`, `AgentRequestCreditScreen`, `RegisterScreen`, `ContractSigner`, e integrar gateways reais (SMS, M-Pesa, e-Mola) com webhooks assinados e idempotência.
4. **Escalabilidade & Qualidade:** Adicionar índices compostos multi-tenant em todos os modelos, montar `compression()`, separar `whatsapp-web.js` + `cronService` para um worker isolado (ou usar API oficial), eliminar N+1 e aplicar `React.lazy` + paginação no `admin-web`, e criar suíte automatizada de regressão financeira, RBAC e E2E com limpeza em ambiente de staging.

---

## 19. Plano de Acção para Entrada em Produção

| Fase | Janela / Gate | Entregáveis Obrigatórios | Critério de Saída |
|---|---|---|---|
| **Fase 1 — P0 Bloqueadores de Segurança & Segredos** | Semana 1 | Rotação de todos os segredos; fecho de `/uploads` público; correcção de todos os IDORs e Mass Assignments; `select: false` em segredos `User`/`Institution`; remoção de XSS de upload e `mustChangePassword` no backend. | 0 IDORs, 0 vazamentos em testes negativos multi-tenant e `auth` 100% verificado. |
| **Fase 2 — P0 Integridade Financeira, BD & Crons** | Semana 2–3 | Motor financeiro único em centavos; transacções atómicas MongoDB; correcção de `liquidate`, `declining_balance`, caixa no desembolso, alocação de multas, `reports.js` e `BomReport` (incl. `isPEP`); criação de índices multi-tenant; separação de `messageWorker`/`cronService`; política e teste de backup/restore. | 100% de paridade matemática entre simulador, contrato, parcelas, pagamentos, caixa e BdM; restore de backup testado com sucesso. |
| **Fase 3 — P1 Integrações, Mobile & Web** | Semana 4 | Integração real M-Pesa/e-Mola/SMS/FCM/OTP; correcções críticas `mobile-app` + limpeza de deps + testes Jest mobile; `admin-web` code splitting + paginação + correção ESLint/Cypress; isolamento do worker WhatsApp. | Ciclo E2E completo (20 passos) + falhas/concorrência + build Android/iOS validados em staging sem mocks. |
| **Fase 4 — P1/P2 Validação Legal, Carga & Go-Live** | Semana 5 | Testes de carga Artillery (baseline real com metas p95); revisão jurídica de contratos/TAEG/políticas; validação documental de licença BdM/AML/AT/DPA; SOPs assinados pela equipa operacional. | Aprovação formal do Comité de Go-Live com todos os critérios da Secção 14 cumpridos. |

---

## 20. Decisão Final Go-Live e Respostas Objectivas (Secção 15)

**DECISÃO FINAL:** **`NO-GO`** — Existem **22 grupos de problemas CRÍTICOS** que impossibilitam a entrada em produção sem risco imediato de perda financeira, violação de dados de clientes, fraude interna e incumprimento regulatório.

### Respostas Objectivas às 10 Perguntas de Conclusão

1. **O sistema está tecnicamente preparado para produção?** **Não.** Há bloqueadores técnicos graves: ausência de transacções atómicas na BD, índices multi-tenant em falta, crons duplicados com `ValidationError`, Chromium/WhatsApp no processo da API, falta de backups, ESLint do `admin-web` com 84 erros e app mobile incapaz de comunicar com API HTTPS de produção.
2. **O sistema está funcionalmente preparado?** **Não.** O ciclo de ponta a ponta quebra em pontos essenciais: no mobile o upload de comprovativo de pagamento é mockado, a assinatura de contrato é placeholder, agentes criam créditos diários como mensais e o registo mostra erro; no backend, pedidos por agente contornam KYC/limites, OTP contratual não existe, extratos PDF fabricam movimentos falsos e e-Mola/SMS são simulados.
3. **O sistema está financeiramente preparado?** **Não.** Há desvios matemáticos severos entre simulador (2.400 MT) e parcelas gravadas (12.050–14.000 MT), `declining_balance` gera `0 MT`, `/liquidate` quita por `0 MT`, saídas de caixa ocorrem na aprovação sem estorno, `remainingBalance` fica a `0 MT`, multas não entram como receita de multa, e todos os relatórios (inclusive BdM) apresentam totais zerados/falsos.
4. **O sistema está operacionalmente preparado?** **Não.** Faltam backups automatizados com teste de restauro, monitorização/APM, módulo de atendimento/reclamações, workflow de contactos/promessas de cobrança, segregação efectiva de funções (maker-checker contornado na criação), acesso operacional do auditor e eliminação de hard-deletes destrutivos.
5. **Existem riscos de segurança?** **Sim, críticos.** Documentos KYC e contratos acessíveis publicamente em `/uploads`, 25+ endpoints com IDOR cross-tenant/client-to-client, vazamento de `twoFactorSecret`, `resetPasswordToken` e `smtpPassword`, segredos hardcoded e placeholders em `.env`, Mass Assignment de subscrição SaaS, Stored XSS em uploads e tokens JWT mobile em texto plano.
6. **Existem dependências externas pendentes?** **Sim.** Falta configurar e homologar em produção/UAT: Vodacom M-Pesa (produção), Movitel e-Mola, Twilio/agregador SMS real, servidor SMTP dedicado sem credenciais no código, serviço de Push Notifications consistente (Expo/FCM), armazenamento privado encriptado (S3/equivalente) e licenciamento/aprovações institucionais externas (BdM, GIFiM, AT, Google Play).
7. **O que ainda precisa de ser desenvolvido?** Gestão de capital reservado + estornos, alocação completa `multa → juros → capital` e pagamento generalizado distribuído por parcelas, verificação OTP + hash SHA-256 nos contratos, integração real de e-Mola/SMS/FCM, extração real (OCR/parser) de extratos, módulo de contactos/promessas de cobrança e reclamações, testes automatizados mobile/E2E, e pipeline de backups e monitorização.
8. **O que precisa de ser corrigido?** Todos os defeitos `CRÍTICO` e `ALTO` listados em [`GO_LIVE_DEFECTS.md`](file:///d:/Projectos/microcreditodigital/GO_LIVE_DEFECTS.md) — com prioridade máxima aos IDORs, `/uploads` estático, segredos, motor financeiro unificado, `/liquidate`, `reports.js`/`BomReport`, concorrência de desembolso/pagamento, `cronService`/`messageWorker` e configuração de rede/storage/push da `mobile-app`.
9. **O que precisa de ser validado pela equipa operacional?** Conferência independente por amostragem de todas as fórmulas financeiras e mapa BdM após correcção, validação do processo real de reconciliação M-Pesa/e-Mola/caixa, definição de políticas de mora/TAEG/limites conformes à lei moçambicana, validação presencial dos fluxos maker-checker e aprovação jurídica/regulatória externa (BdM Decreto 57/2004, Lei 20/2020, Lei 11/2022 AML/CFT e Lei 3/2017).
10. **É seguro avançar para Go-Live?** **Não — Decisão categórica: NO-GO.** O avanço para produção antes da resolução integral dos bloqueadores P0/P1 e da validação externa expõe a instituição e os clientes a perdas financeiras, fraude e sanções legais/regulatórias.

---

### Documentação Complementar da Auditoria
* Registo detalhado de defeitos: [`GO_LIVE_DEFECTS.md`](file:///d:/Projectos/microcreditodigital/GO_LIVE_DEFECTS.md)
* Catálogo de casos de teste e evidências: [`GO_LIVE_TEST_CASES.md`](file:///d:/Projectos/microcreditodigital/GO_LIVE_TEST_CASES.md)
* Indicadores de qualidade e gate de prontidão: [`GO_LIVE_METRICS.md`](file:///d:/Projectos/microcreditodigital/GO_LIVE_METRICS.md)

