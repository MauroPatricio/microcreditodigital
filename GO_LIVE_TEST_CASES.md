# CASOS DE TESTE E RESULTADOS — AUDITORIA GO-LIVE (`GO_LIVE_TEST_CASES.md`)

**Sistema:** Plataforma de Gestão de Microcrédito Digital (`Nhiquela / TaquiMola / CrediSmart+`)  
**Data de Execução:** 26 de Novembro de 2026  
**Regra de Integridade:** Todos os resultados abaixo distinguem explicitamente entre **(A) Execução Dinâmica Real** (Jest offline/mocked, Script Unitário Isolado, ESLint, Mobile Jest, Build Metrics) e **(B) Não Executado** com a respectiva justificação técnica.

---

## 1. Resumo de Execução

| Categoria | Executados | Aprovados | Reprovados | Não Executados | Justificação de Não-Execução |
|---|---:|---:|---:|---:|---|
| Suítes Jest Backend Offline/Mocked (38 casos) | 38 | 37 | 1 | — | Isoladas via `tests/setup.js` (sem tocar BD real) |
| Suíte Unitária Isolada (`run_go_live_unit_audit.mjs`) | 14 | 3 | 11 | — | Execução directa dos serviços/modelos em memória (`NODE_ENV=test`) |
| Análise Estática / Build Web / Mobile Jest | 3 | 1 | 2 | — | `admin-web` build (`0`), `admin-web` lint (falhou), `mobile-app` (`0 testes`) |
| Suítes Jest E2E contra `localhost:4000` (6 ficheiros) | 0 | 0 | 0 | 6 suítes | Ligam-se ao `.env` (MongoDB Atlas remoto) e alteram dados reais |
| Ciclo E2E Integral 20 Passos (`MongoMemoryServer`) | 0 | 0 | 0 | 20 passos | `MongoMemoryServer` incompatível com Node local `ia32 v18.16.0` |
| Testes de Carga Artillery & Cypress Web & Dispositivo Mobile | 0 | 0 | 0 | 3 grupos | Dependem de staging vivo/correcção de scripts/emulador EAS & UAT real |

---

## 2. Casos de Teste Executados — Backend Jest Suites (Mocked / Unit)

| ID | Ficheiro / Caso | Resultado Esperado | Resultado Observado | Estado |
|---|---|---|---|---|
| `TC-JEST-01..05` | `tests/subscription_user_limits_e2e.test.js` (5 testes) | Trial 7 dias, pacotes, bloqueio pós-trial, limites 1/3/5/Ilimitado e gestão Super Admin funcionam | 5/5 aprovados (53,40 s) | **APROVADO** |
| `TC-JEST-06..08` | `tests/notifications_and_email_config.test.js` (3 testes) | Notificações de pagamento, badge `pendingPayments`, config SMTP mascarada nesta rota e alerta | 3/3 aprovados (2,07 s + 59 ms + 62 ms) | **APROVADO** |
| `TC-JEST-09..13` | `tests/subscription_packages.test.js` (5 testes) | Criação/edição de pacotes, bloqueio por expiração de trial e cota de utilizadores | 5/5 aprovados | **APROVADO** |
| `TC-JEST-14..29` | `tests/rbac_workflow_e2e.test.js` (16 testes) | Permissões para 10+ roles, SoD unitário (com `createdBy` fornecido) e limites de aprovação | 16/16 aprovados | **APROVADO** |
| `TC-JEST-30..33` | `tests/auth_integration.test.js` (4 testes) | Acesso protegido com token válido, negação sem token, inválido e expirado | 4/4 aprovados | **APROVADO** |
| `TC-JEST-34..35` | `tests/mpesa.test.js` (2 testes) | Simulador local M-Pesa retorna sucesso para prefixo 84 e falha para prefixo 82 | 2/2 aprovados | **APROVADO** |
| `TC-JEST-36..37` | `tests/auth.test.js` — `POST /api/auth/register` (2 testes) | Regista utilizador e rejeita email duplicado | 2/2 aprovados | **APROVADO** |
| `TC-JEST-38` | `tests/auth.test.js` — `POST /api/auth/login` (1 teste) | Login com credenciais válidas retorna HTTP `200` com `token` | Retornou HTTP **`500`** (`Expected: 200, Received: 500`) | **REPROVADO** |

---

## 3. Casos de Teste Executados — Verificação Unitária Financeira, Segurança, Schemas & Config (`run_go_live_unit_audit.mjs`)

| ID | Módulo | Cenário & Dados de Entrada | Resultado Esperado | Resultado Observado Real | Estado |
|---|---|---|---|---|---|
| `TC-UNIT-01` | Financeiro (`simulationService`) | Microcrédito `2.000 MT`, `30 dias`, `20%`, `price` (confrontado com regra 30d do simulador `/simulate`) | `1` parcela de `2.400,00 MT` (`400 MT` juros) | Gerou **`30` parcelas** de `401,69 MT` = **`12.050,70 MT`** (juros `10.050,77 MT`) | **REPROVADO** |
| `TC-UNIT-02` | Financeiro (`simulationService`) | Mesmo crédito `2.000 MT`, `30 dias`, `20%` em `flat` e `composto` | Consistência com simulador (`2.400,00 MT`) | `flat`: **`14.000,10 MT`** (`30 × 466,67`); `composto`: **`474.752,70 MT`** | **REPROVADO** |
| `TC-UNIT-03` | Financeiro (`simulationService`) | `10.000 MT`, `3 meses`, `10%`, `declining_balance` (configurável em `InstitutionSettings`) | 3 parcelas decrescentes com juros sobre saldo devedor | Parcelas **`[0, 0, 10000]`**, **`totalInterest: 0`**, **`totalPayable: 10000`** | **REPROVADO** |
| `TC-UNIT-04` | Financeiro (Arredondamento) | `1.000 MT`, `3 meses`, `0%`, `flat` | Soma do principal nas 3 parcelas = `1.000,00 MT` | `[333.33, 333.33, 333.33]` → soma **`999,99 MT`** (`0,01 MT` perdidos) | **REPROVADO** |
| `TC-UNIT-05` | Financeiro (Arredondamento Price) | `10.000 MT`, `6 meses`, `10%`, `price` | `totalPayable === Capital + totalInterest` | `totalPayable = 13.776,42` vs `10.000 + 3.776,44 = 13.776,44` (desvio `0,02 MT`) | **REPROVADO** |
| `TC-UNIT-06` | Análise Risco / Extratos (`statementAnalysisService`) | `analyzeStatement('uploads/documents/nonexistent_statement.pdf', { declaredIncome: 0, requestedAmount: 5000, requestedTerm: 1 })` | Erro / recusa de análise por ausência de movimentos reais | `analyzed: true`, `averageMonthlyIncome: 29480`, `transactionCount: 12`, `isEligible: true`, `debtToIncomeRatio: 19.5` | **REPROVADO** |
| `TC-UNIT-07` | Motor Confiança (`confidenceService`) | Cliente sem histórico `([], [])` | Score `500`, Nível `3` (`Moderado`) | Score `500`, `confidenceLevel: 3`, `label: "Moderado"`, `onTimePaymentRate: null` | **APROVADO** |
| `TC-UNIT-08` | Motor Confiança (`confidenceService`) | Cliente com 1 crédito `overdue` (`20 dias`, sem parcelas) | Redução para risco alto (Nível `<= 2`) | `score: 0`, `confidenceLevel: 1`, `label: "Muito Arriscado"`, `defaultRate: 100` | **APROVADO** |
| `TC-UNIT-09` | Segurança (`User.toJSON`) | Serialização de `User` com `password`, `twoFactorSecret` e `resetPasswordToken` definidos | Todos os 3 segredos omitidos no JSON | `hasPassword: false`, **`hasTwoFactorSecret: true`**, **`hasResetPasswordToken: true`** | **REPROVADO** |
| `TC-UNIT-10` | Fluxo Caixa / Liquidação (`cashflowService`) | Verificar existência do método `cashflowService.registerTransaction` invocado por `PUT /credits/:id/liquidate` | Função exportada e funcional | `cashflowServiceHasRegisterTransaction: false` (apenas exporta `getCurrentBalance`) | **REPROVADO** |
| `TC-UNIT-11` | Contratos (`contractService.parseTemplate`) | Crédito diário `30d`, cliente com BI e sem NUIT; depois tags default da instituição (`{{client_bi}}`, `{{loan_amount}}`, `{{current_date}}`) | `"30 dias"`, NUIT distinto do BI, e tags substituídas | Imprimiu **`"Prazo: 30 meses \| BI: 110100001A \| NUIT: 110100001A"`** e manteve **`{{client_bi}} \| {{loan_amount}} \| {{current_date}}`** literais | **REPROVADO** |
| `TC-UNIT-12` | Schemas / Crons (`MessageSchedule.validateSync`) | Validar documento com valores gerados por `cronService.js` (`channel: 'email'`, `type: 'overdue_notice'`, `priority: 'critical'`) | Documento válido para agendamento | Falhou validação nos 3 campos: **`["channel", "type", "priority"]`** | **REPROVADO** |
| `TC-UNIT-13` | Configuração (`.env` vs `.env.example`) | Validar ausência de placeholders/dev flags e ficheiros chave em `backend/` | `NODE_ENV=production`, segredos únicos, sem JSON Firebase na raiz | `nodeEnv: "development"`, `jwtSecretIsPlaceholder: true`, `jwtRefreshIsPlaceholder: true`, `mpesa/emola/twilio: placeholder`, `hasClientUrl: false`, `hasEmailUser/Pass: false`, `firebaseJsonInBackendRoot: true` | **REPROVADO** |
| `TC-UNIT-14` | Segurança (`User.toJSON` password) | Campo `password` omitido em `toJSON()` | `hasPassword: false` | `hasPassword: false` | **APROVADO** |

---

## 4. Casos de Teste Executados — Frontend Web & Mobile Tooling

| ID | Alvo | Comando | Resultado Esperado | Resultado Observado | Estado |
|---|---|---|---|---|---|
| `TC-WEB-01` | `admin-web` Build Produção | `npm run build` (último build após edições) | Exit code `0`, chunks otimizados (`< 500 KB`) | Exit code `0` (`1286` módulos em `19,25 s`), mas chunk principal `index-CGYIsD_8.js` = **`2.558,45 KB`** (sem code splitting) | **APROVADO (com alerta de tamanho)** |
| `TC-WEB-02` | `admin-web` Lint | `npm run lint` (`eslint .`) | Zero erros de lint | Exit code `1`: **`103 problemas (84 errors, 19 warnings)`** | **REPROVADO** |
| `TC-MOB-01` | `mobile-app` Testes Unitários | `npx jest --passWithNoTests` | Existência e aprovação de suíte mínima para fluxos críticos | Exit code `0`, porém **`No tests found`** (**0 testes existentes** apesar de Jest instalado) | **REPROVADO (0% cobertura)** |

---

## 5. Casos de Teste Não Executados & Justificação Formal

| ID | Cenário / Bateria Planeada | Estado | Justificação Exacta |
|---|---|---|---|
| `TC-E2E-01..20` | Ciclo Integral de Microcrédito (20 passos: registo → pedido → análise → aprovação → contrato/aceite → desembolso → carteira/amortização → pagamento total/parcial → atraso → notificações → liquidação → relatórios) + Concorrência (`Promise.all` pagamento/desembolso) + Benchmark p50/p95 | **NÃO EXECUTADO** | O ambiente local corre Node.js `v18.16.0` em arquitectura `ia32` (não suportada pelo binário do `mongodb-memory-server`), não existe `mongod.exe` local e o `.env` aponta para MongoDB Atlas remoto — proibido gravar dados de teste em ambiente partilhado/real. Os defeitos nesses fluxos foram comprovados por inspecção directa de código e testes unitários. |
| `TC-LIVE-01..06` | 6 suítes Jest de integração contra `http://localhost:4000/api` (`full_workflow_mobile_to_web.test.js`, `mobile_e2e_flow.test.js`, `mobile_loan_and_payment_history.test.js`, `new_features_e2e.test.js`, `superadmin_roles_management.test.js`, `users_batch_delete.test.js`) | **NÃO EXECUTADO** | Executam mutações HTTP contra servidor ligado à base MongoDB Atlas remota e não realizam rollback completo em `afterAll`. |
| `TC-LOAD-01..03` | Testes de carga Artillery (`auth-load.yml`, `credits-load.yml`, `mixed-load.yml`) | **NÃO EXECUTADO** | Scripts não têm relatórios prévios, apontam para porta `5000` e rota inválida `POST /api/credits`, e não há ambiente staging isolado montado. |
| `TC-CYP-01` | Cypress E2E Web (`admin-web/cypress/e2e/login.cy.js`) | **NÃO EXECUTADO** | Requer servidor vivo e contém selector/rota obsoleta (`cy.visit('/')` abre `LandingPage` em vez de `/login`). |
| `TC-MOB-E2E-01..05` | Build EAS Android/iOS e execução real em dispositivo físico + testes UAT reais M-Pesa / e-Mola / Twilio SMS / Push FCM | **NÃO EXECUTADO** | Sem dispositivo/emulador e sem credenciais homologadas UAT/produção configuradas; transacções financeiras reais são proibidas. |

