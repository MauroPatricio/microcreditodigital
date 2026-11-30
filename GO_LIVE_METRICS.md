# MÉTRICAS E INDICADORES DE QUALIDADE GO-LIVE (`GO_LIVE_METRICS.md`)

**Sistema:** Plataforma de Gestão de Microcrédito Digital (`Nhiquela / TaquiMola / CrediSmart+`)  
**Data de Referência:** 26 de Novembro de 2026  

---

## 1. Inventário Arquitectural Auditado

| Componente | Quantidade | Observações |
|---|---:|---|
| Ficheiros de Modelos Mongoose (`backend/src/models/`) | 28 | Múltiplos modelos sem índices `institution` (ver `DEF-CRIT-22`) |
| Ficheiros de Rotas API (`backend/src/routes/`) | 26 | Rotas com lacunas graves de RBAC e isolamento multi-tenant |
| Serviços de Negócio & Integrações (`backend/src/services/`) | 17 | SMS simulado; e-Mola e M-Pesa C2B órfãos; WhatsApp via Puppeteer global |
| Middlewares (`backend/src/middleware/`) | 8 | `upload*Middleware` com falha XSS; `auditMiddleware` só regista `2xx` |
| Jobs Agendados (`backend/src/jobs/`) | 5 | 4 inactivos (`scheduled: false`), 1 (`messageWorker.js`) duplicando crons |
| Páginas / Folhas CSS `admin-web` (`admin-web/src/pages/`) | 49 | 0 páginas com `React.lazy`; bundle JS monolítico |
| Ecrãs Mobile (`mobile-app/src/screens/`) | 22+ | Inclui fluxo órfão `Auth/KYC/` não ligado ao `AppNavigator` |
| Suítes de Teste Jest (`backend/tests/`) | 13 | 7 offline/mocked executáveis isoladamente + 6 ligadas a `localhost:4000` |

---

## 2. Cobertura e Resultados de Execução de Testes

| Métrica | Valor Observado |
|---|---:|
| **Suítes Jest Backend Offline Executadas** | 7 / 13 (53,8%) |
| **Casos Jest Individuais Aprovados** | 37 / 38 (97,4%) |
| **Casos Jest Individuais Reprovados** | 1 / 38 (`tests/auth.test.js` login -> `500`) |
| **Suítes Jest E2E contra `localhost:4000` (Não Executadas)** | 6 / 13 (46,2%) — bloqueadas por política anti-alteração de BD real |
| **Verificações Unitárias Isoladas (`run_go_live_unit_audit.mjs`)** | 14 executadas: **3 aprovadas (21,4%)**, **11 reprovadas (78,6%)** |
| **Testes Unitários/E2E na Aplicação Móvel (`mobile-app`)** | **0 ficheiros / 0% cobertura** (`No tests found`) |
| **Testes E2E Cypress (`admin-web`)** | **1 ficheiro** (`login.cy.js`, quebrado por rota `/` vs `/login`, 0% cobertura de fluxos) |
| **Testes de Carga Artillery Executados** | **0** (scripts desactualizados: porta `5000`, endpoint `/api/credits` inválido) |
| **Qualidade Estática `admin-web` (`npm run lint`)** | **103 problemas** (`84 errors`, `19 warnings`) |

---

## 3. Distribuição de Defeitos Identificados por Severidade e Domínio

| Severidade | Quantidade | Bloqueia Go-Live? |
|---|---:|---|
| **CRÍTICO** | 22 grupos (`DEF-CRIT-01..22`) | **SIM (Bloqueio Absoluto)** |
| **ALTO** | 14 grupos (`DEF-HIGH-01..14`) | **SIM (Compromete Operação/Segurança)** |
| **MÉDIO** | 11 grupos (`DEF-MED-01..11`) | Recomendável corrigir pré-Go-Live |
| **BAIXO** | 1 grupo (`DEF-LOW-01`) | Pós-Go-Live / Higiene técnica |
| **Total de Registos Documentados** | **48** | — |

### Concentração por Domínio
* **Segurança, Isolamento & Segredos:** `DEF-CRIT-01..09`, `DEF-HIGH-08..09`, `DEF-MED-06`, `DEF-MED-09`
* **Financeiro, Caixa, Contabilidade & Relatórios:** `DEF-CRIT-10..17`, `DEF-HIGH-06..07`, `DEF-MED-05`, `DEF-MED-08`
* **Workflow, Contratos & Cobranças:** `DEF-CRIT-17`, `DEF-CRIT-19..20`, `DEF-HIGH-01..05`, `DEF-HIGH-10`, `DEF-MED-01..04`, `DEF-MED-07`
* **Base de Dados, Performance & Infra:** `DEF-CRIT-13`, `DEF-CRIT-18`, `DEF-CRIT-22`, `DEF-HIGH-11..12`, `DEF-MED-10`
* **Mobile App & Regulatório/Legal:** `DEF-CRIT-21`, `DEF-HIGH-13..14`, `DEF-MED-11`, `DEF-LOW-01`

---

## 4. Scorecard de Precisão Financeira (Evidência Empírica)

| Métrica Financeira Testada | Resultado Esperado | Resultado Obtido | Exactidão |
|---|---|---|---|
| Microcrédito `2.000 MT / 30d / 20%` (`simulationService` `price`) | `2.400,00 MT` (1 parcela) | `12.050,70 MT` (30 parcelas) | **Falhou (+402%)** |
| Microcrédito `2.000 MT / 30d / 20%` (`simulationService` `flat`) | `2.400,00 MT` (1 parcela) | `14.000,10 MT` (30 parcelas) | **Falhou (+483%)** |
| Amortização `declining_balance` (`10.000 MT / 3m / 10%`) | 3 parcelas com juros | `[0, 0, 10000]`, Juros `0 MT` | **Falhou (100% erro de juros)** |
| Arredondamento `1.000 MT / 3m / 0%` | `1.000,00 MT` | `999,99 MT` | **Falhou (-0,01 MT)** |
| Liquidação antecipada (`cashflowService.registerTransaction`) | Liquidação proporcional + caixa | `false` (`TypeError`) + `0 MT` por nomes errados | **Falhou (Crash / 0 MT)** |
| Análise de extrato (`nonexistent.pdf`, renda `0`) | Rejeição por falta de dados | `29.480 MT/mês`, `isEligible: true` | **Falhou (Dados fabricados)** |
| Score de Confiança (`confidenceService`, novo & atraso) | Nível `3` (`500`) e Nível `<= 2` | Nível `3` (`500`) e Nível `1` (`0`) | **Aprovado (unitário)** |

---

## 5. Indicadores de Desempenho Web, Mobile & API

| Indicador | Medição Observada | Meta Recomendada Go-Live | Estado |
|---|---|---|---|
| **Bundle Principal `admin-web` (`index-*.js`)** | **`2.558,45 KB`** (Total assets: **`2.789,93 KB`**) | `<= 500 KB` inicial (com `React.lazy`) | **REPROVADO** |
| **Outros Assets `admin-web/dist/assets`** | `index.es.js` (`146,98 KB`), `css` (`62,39 KB`), `purify.es.js` (`22,11 KB`) | — | Informativo |
| **Polling HTTP por Aba Aberta (`admin-web`)** | **~381 req / 15 min** (`WhatsAppConnect` 3s + `NotificationBell` 20s + `Sidebar` 25s) | `< 30 req / 15 min` (ou WebSockets/SSE) | **REPROVADO** |
| **Compressão HTTP (`compression` em `backend/index.js`)** | **Desactivada** (instalada, não montada) | Activa (`gzip`/`brotli`) | **REPROVADO** |
| **Latência API sob Carga (`p50`/`p95` com BD real)** | **Não medida** (Artillery sem resultados; `MongoMemoryServer` incompatível com Node `ia32`) | `p95 < 500 ms` (leitura) / `< 1.500 ms` (escrita) | **NÃO VALIDADO** |
| **Dependências Mortas `mobile-app`** | **~25+ pacotes não importados** | `0` pacotes não utilizados | **REPROVADO** |

---

## 6. Matriz de Critérios para Aprovação Go-Live (Secção 14)

| Critério Obrigatório (Secção 14) | Estado Actual | Evidência Determinante |
|---|---|---|
| Todos os fluxos críticos funcionais | **FALHOU** | Mobile upload mockado, OTP ausente, extratos falsos, `e-Mola`/SMS simulados |
| Zero defeitos CRÍTICOS ou ALTOS por resolver | **FALHOU** | **22 grupos CRÍTICOS** e **14 grupos ALTOS** em aberto |
| Cálculos financeiros correctos | **FALHOU** | Divergência 15/21/30d, `declining_balance` a `0`, liquidação a `0`, arredondamento |
| Sem falhas conhecidas de integridade financeira | **FALHOU** | Zero transacções atómicas MongoDB, caixa na aprovação sem estorno, `PUT`/`DELETE` aberto em `cashflow` |
| Desembolso e pagamentos devidamente controlados | **FALHOU** | Sem idempotência/lock (risco duplo desembolso/pagamento), SoD quebrado na criação |
| Autenticação e permissões validadas | **FALHOU** | 25+ IDORs, `twoFactorSecret`/`resetToken` vazados, `mustChangePassword` só no frontend |
| Protecção de dados assegurada | **FALHOU** | `/uploads` público, Stored XSS, JWT mobile em texto plano, `smtpPassword` exposto |
| Backup e recuperação testados | **FALHOU** | Nenhum mecanismo de backup/restore ou teste PITR encontrado |
| Integrações necessárias validadas | **FALHOU** | SMS 100% simulado, FCM quebrado (`ExpoPushToken`), M-Pesa/e-Mola em sandbox/sem assinatura |
| Procedimentos operacionais definidos | **PARCIAL / FALHOU** | Sem módulo de reclamações/contactos de cobrança, sem SOPs nem acessos de auditor |
| Requisitos legais/regulatórios documentalmente confirmados | **NÃO COMPROVADO** | Registo BdM, AML/GIFiM, DPA, revisão TAEG/mora e conformidade Play Store pendentes |

**Resultado Final dos Gates:** **0 / 11 aprovados → `NO-GO`**

