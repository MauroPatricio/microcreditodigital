import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowLeft, FiPrinter, FiShield, FiLock, FiCheckCircle, FiInfo, FiFileText, FiPhone, FiMail, FiMapPin } from 'react-icons/fi';
import './LegalPages.css';

export default function LegalPrivacy() {
  useEffect(() => {
    document.title = 'Política de Privacidade | TaquiMola - Microcrédito Digital';
    window.scrollTo(0, 0);
  }, []);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="legal-page-container">
      <div className="legal-card">
        {/* HEADER */}
        <div className="legal-header">
          <div>
            <Link to="/" className="legal-btn-secondary" style={{ marginBottom: '12px' }}>
              <FiArrowLeft /> Voltar à Página Principal
            </Link>
            <h1 className="legal-title">Política de Privacidade</h1>
            <p className="legal-subtitle">
              TaquiMola — Aplicação Móvel & Plataforma de Microcrédito Digital
            </p>
          </div>
          <div className="legal-actions">
            <button className="legal-btn-primary" onClick={handlePrint} title="Imprimir ou Guardar em PDF">
              <FiPrinter /> Imprimir / PDF
            </button>
          </div>
        </div>

        {/* COMPLIANCE BADGE & LAST UPDATED */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '24px' }}>
          <span className="legal-badge">
            <FiCheckCircle style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Conforme Políticas de Serviços Financeiros Google Play & Legislação Moçambicana
          </span>
          <span className="legal-updated">
            Última actualização: 16 de Novembro de 2026
          </span>
        </div>

        {/* GOOGLE PLAY REQUIRED FINANCIAL DISCLOSURE SUMMARY BOX */}
        <div className="legal-highlight-box">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
            <FiShield style={{ color: '#2563eb', fontSize: '20px' }} />
            <strong style={{ color: '#0f172a', fontSize: '16px' }}>
              Resumo Obrigatório para Empréstimos Pessoais (Google Play Financial Services)
            </strong>
          </div>
          <p style={{ margin: '0 0 12px 0', fontSize: '14px', lineHeight: '1.6', color: '#334155' }}>
            A aplicação <strong>TaquiMola</strong> (pacote <code>com.taquimola.app</code>), operada por <strong>NHIQUELA SERVIÇOS &amp; CONSULTORIA, SU, LDA</strong>, fornece aos utilizadores e instituições parceiras soluções de gestão e simulação de microcrédito transparente e responsável em Moçambique.
          </p>
          <ul style={{ margin: '0 0 12px 0', paddingLeft: '20px', fontSize: '13.5px', color: '#334155', lineHeight: '1.7' }}>
            <li><strong>Prazo Mínimo de Pagamento:</strong> 15 dias.</li>
            <li><strong>Prazo Máximo de Pagamento:</strong> 21 dias para microcrédito rotativo móvel pontual e até 365 dias para linhas de crédito parceladas por instituições parceiras devidamente autorizadas.</li>
            <li><strong>Taxa Anual Efectiva Global (TAEG / APR Máxima):</strong> Entre 36% e 60% ao ano, dependendo do perfil de risco e da instituição credenciada.</li>
            <li><strong>Penalização por Atraso:</strong> Caso o cliente não pague na data de vencimento estipulada no contrato, será cobrado o valor fixo de <strong>100,00 MT por dia de atraso</strong> até à regularização total da dívida.</li>
            <li><strong>Permissões Sensíveis e Privacidade:</strong> A aplicação <u>NÃO</u> acede aos contactos telefónicos, <u>NÃO</u> recolhe registos de chamadas e <u>NÃO</u> lê mensagens SMS pessoais.</li>
          </ul>

          <div style={{ background: '#f8fafc', padding: '12px 16px', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
            <strong style={{ fontSize: '13px', color: '#0f172a' }}>Exemplo Representativo do Custo Total do Crédito:</strong>
            <p style={{ margin: '6px 0 0 0', fontSize: '13px', color: '#475569', lineHeight: '1.6' }}>
              • Montante Solicitado: <strong>5.000,00 MT</strong><br />
              • Prazo de Pagamento: <strong>21 dias</strong><br />
              • Taxa de Juros: <strong>10%</strong> (500,00 MT)<br />
              • Encargos e Despesas Administrativas: <strong>250,00 MT</strong><br />
              • Imposto Aplicável: <strong>0,00 MT</strong><br />
              • <strong>Valor Total a Reembolsar: 5.750,00 MT</strong> (sem qualquer custo oculto).
            </p>
          </div>
        </div>

        {/* SECTION 1: ENTIDADE RESPONSAVEL */}
        <div className="legal-section">
          <h2 className="legal-section-title">1. Identificação da Entidade Responsável</h2>
          <p className="legal-paragraph">
            A presente Política de Privacidade regula o tratamento de dados pessoais efectuado no âmbito da aplicação móvel <strong>TaquiMola</strong> e da respectiva plataforma Web de microcrédito digital, pertencentes e administradas por:
          </p>
          <div style={{ background: '#f1f5f9', padding: '16px 20px', borderRadius: '12px', border: '1px solid #e2e8f0', margin: '14px 0' }}>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '14px' }}>
              <li><strong>Denominação Social:</strong> NHIQUELA SERVIÇOS &amp; CONSULTORIA, SU, LDA</li>
              <li><strong>Marca / Serviço:</strong> TaquiMola — Microcrédito Digital</li>
              <li><strong>Endereço da Sede:</strong> Rua de Malhangalene, Bairro de Malhangalene n.º 11, 3.º andar, Kampfumu, Maputo Cidade, República de Moçambique</li>
              <li><strong>Correio Electrónico:</strong> <a href="mailto:nhiquelaservicos@gmail.com" style={{ color: '#2563eb' }}>nhiquelaservicos@gmail.com</a></li>
              <li><strong>Telefone de Suporte / Linha Directa:</strong> +258 85 360 0036</li>
            </ul>
          </div>
        </div>

        {/* SECTION 2: ENQUADRAMENTO LEGAL */}
        <div className="legal-section">
          <h2 className="legal-section-title">2. Enquadramento Legal e Transparência</h2>
          <p className="legal-paragraph">
            O tratamento de dados pessoais e as transacções financeiras geridas pela plataforma regem-se pela legislação vigente na República de Moçambique, nomeadamente:
          </p>
          <ul className="legal-list">
            <li><strong>Constituição da República de Moçambique:</strong> Protecção da intimidade da vida privada e da dignidade da pessoa humana.</li>
            <li><strong>Lei das Transacções Electrónicas (Lei n.º 3/2017 de 9 de Janeiro):</strong> Validade dos dados electrónicos, deveres de integridade, sigilo e protecção de dados em redes electrónicas.</li>
            <li><strong>Lei de Defesa do Consumidor (Lei n.º 22/2009 de 28 de Setembro):</strong> Direito à informação transparente, veraz, sem custos ocultos e com protecção contra práticas abusivas.</li>
            <li><strong>Directrizes e Regulamentos do Banco de Moçambique:</strong> Normas sobre prevenção de branqueamento de capitais, combate ao financiamento do terrorismo (AML/CFT) e regras aplicáveis a operadores de microcrédito e serviços financeiros digitais.</li>
          </ul>
        </div>

        {/* SECTION 3: DADOS RECOLHIDOS */}
        <div className="legal-section">
          <h2 className="legal-section-title">3. Dados Pessoais Colectados</h2>
          <p className="legal-paragraph">
            Para fornecer serviços de microcrédito seguros e em conformidade com as regras bancárias de <em>Know Your Customer</em> (KYC), podemos recolher:
          </p>
          <ul className="legal-list">
            <li><strong>Dados de Identificação Pessoal:</strong> Nome completo, data de nascimento, género, número de Bilhete de Identidade (BI), DIRE ou Passaporte, NUIT e fotografia de documento.</li>
            <li><strong>Dados de Contacto:</strong> Número de telemóvel e endereço de correio electrónico.</li>
            <li><strong>Dados de Residência e Profissionais:</strong> Província, distrito, bairro, ocupação profissional, rendimento mensal declarado e comprovativo de rendimento ou actividade económica.</li>
            <li><strong>Dados Financeiros e da Operação:</strong> Montante solicitado, prazo de pagamento, histórico de créditos liquidados ou em curso, pontualidade de pagamentos e número de conta ou carteira móvel (ex.: M-Pesa, E-Mola) para recepção do desembolso.</li>
            <li><strong>Dados Técnicos do Dispositivo:</strong> Endereço IP, modelo do dispositivo, versão do sistema operativo e identificadores de diagnóstico exclusivos para efeitos de segurança e prevenção de tentativas de fraude.</li>
          </ul>
        </div>

        {/* SECTION 4: PERMISSOES DO DISPOSITIVO */}
        <div className="legal-section">
          <h2 className="legal-section-title">4. Permissões de Dispositivo &amp; Restrições Estritas</h2>
          <p className="legal-paragraph">
            A aplicação móvel TaquiMola solicita apenas as permissões estritamente indispensáveis para o seu funcionamento financeiro:
          </p>
          <ul className="legal-list">
            <li>
              <strong>Câmara (<code>CAMERA</code>):</strong> Utilizada exclusivamente para a captura de imagens do documento de identificação (frente e verso) e de uma fotografia facial (selfie) em tempo real, com o único propósito de verificação de identidade (KYC) e prevenção de fraude de identidade.
            </li>
            <li>
              <strong>Ficheiros e Imagens (<code>READ_MEDIA_IMAGES</code>):</strong> Utilizada caso o utilizador prefira selecionar da sua galeria fotos previamente tiradas do documento de identificação ou comprovativo de rendimento.
            </li>
            <li>
              <strong>Notificações (<code>POST_NOTIFICATIONS</code>):</strong> Utilizada para enviar alertas de alteração de estado da proposta de crédito, confirmação de desembolso e lembretes de proximidade de vencimento da data de liquidação.
            </li>
          </ul>

          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', padding: '16px', borderRadius: '10px', marginTop: '12px' }}>
            <strong style={{ color: '#b91c1c', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FiLock /> Garantia Expressa de Não Intrusão e Política do Google Play:
            </strong>
            <p style={{ margin: '6px 0 0 0', fontSize: '13.5px', color: '#7f1d1d', lineHeight: '1.6' }}>
              Em integral cumprimento com a política de Empréstimos Pessoais do Google Play, a TaquiMola <strong>NÃO solicita, NÃO acede, NÃO armazena e NÃO compartilha</strong>:
              <br />• Contactos da agenda do telefone (Contacts);
              <br />• Registos ou histórico de chamadas telefónicas (Call Logs);
              <br />• Conteúdo de mensagens SMS privadas;
              <br />• Ficheiros multimédia gerais ou dados de localização persistente em segundo plano não autorizados.
            </p>
          </div>
        </div>

        {/* SECTION 5: FINALIDADES E MOTOR DE DECISAO */}
        <div className="legal-section">
          <h2 className="legal-section-title">5. Finalidades do Tratamento e Limite Progressivo</h2>
          <p className="legal-paragraph">
            Os dados pessoais tratados são utilizados estritamente para:
          </p>
          <ul className="legal-list">
            <li>Validar a identidade do utilizador e certificar que a solicitação é legítima;</li>
            <li>Avaliar a capacidade de endividamento e atribuir o limite inicial de crédito (ex.: 2.000,00 MT para novos clientes);</li>
            <li>Alimentar o <strong>Motor de Aumento Progressivo de Limite</strong>, que recompensa o histórico positivo de pagamentos pontuais (ex.: após 3 créditos integralmente liquidados e observação contínua);</li>
            <li>Gerar o contrato de crédito individual com os devidos encargos, taxas de juros, data de vencimento e regras de atraso;</li>
            <li>Efectuar a cobrança e o envio de comunicações de apoio ao cliente e alertas de vencimento;</li>
            <li>Prevenir o sobreendividamento e cumprir determinações legais e regulatórias financeiras.</li>
          </ul>
        </div>

        {/* SECTION 6: PARTILHA DE DADOS */}
        <div className="legal-section">
          <h2 className="legal-section-title">6. Partilha de Informações com Terceiros</h2>
          <p className="legal-paragraph">
            A NHIQUELA SERVIÇOS &amp; CONSULTORIA, SU, LDA <strong>não vende, não aluga e não comercializa</strong> os dados pessoais dos seus utilizadores com terceiros para fins de marketing.
          </p>
          <p className="legal-paragraph">
            A partilha de dados apenas ocorrerá nas seguintes circunstâncias limitadas:
          </p>
          <ul className="legal-list">
            <li>Com a <strong>Instituição de Microcrédito</strong> registada que financiar e gerir o respectivo empréstimo solicitado pelo cliente;</li>
            <li>Com parceiros de pagamentos e agregadores financeiros móveis (ex.: operadores de telecomunicações / M-Pesa / E-Mola) estritamente para efetuar o desembolso e processar as liquidações;</li>
            <li>Com centrais de informação de crédito ou autoridades judiciais e reguladoras competentes, mediante ordem legal legítima ou notificação obrigatória prevista na legislação de Moçambique.</li>
          </ul>
        </div>

        {/* SECTION 7: SEGURANÇA DOS DADOS */}
        <div className="legal-section">
          <h2 className="legal-section-title">7. Medidas de Segurança e Protecção Técnica</h2>
          <p className="legal-paragraph">
            Implementamos salvaguardas rigorosas para proteger as informações confidenciais:
          </p>
          <ul className="legal-list">
            <li>Encriptação de dados em trânsito através de protocolos seguros HTTPS com TLS 1.3;</li>
            <li>Armazenamento de senhas em formato com hash criptográfico irreversível (bcrypt);</li>
            <li>Acesso restrito baseado em perfis e privilégios (RBAC), com registo contínuo de auditoria de cada acesso realizado pelos operadores;</li>
            <li>Servidores em nuvem com monitorização activa de intrusões, firewalls e cópias de segurança (backups) automáticas e encriptadas.</li>
          </ul>
        </div>

        {/* SECTION 8: DIREITO AO ESQUECIMENTO E ELIMINACAO DE CONTA */}
        <div className="legal-section">
          <h2 className="legal-section-title">8. Eliminação de Conta e Direitos do Titular (Right to be Forgotten)</h2>
          <p className="legal-paragraph">
            Qualquer utilizador da aplicação TaquiMola tem o direito inalienável de aceder, retificar, solicitar a portabilidade ou requerer a <strong>eliminação definitiva da sua conta e dos seus dados pessoais</strong>.
          </p>
          <div style={{ background: '#f8fafc', padding: '16px 20px', borderRadius: '12px', border: '1px solid #cbd5e1', margin: '14px 0' }}>
            <h4 style={{ margin: '0 0 8px 0', color: '#0f172a', fontSize: '15px' }}>Como solicitar a eliminação da sua conta:</h4>
            <p style={{ margin: '0 0 10px 0', fontSize: '14px', color: '#475569', lineHeight: '1.6' }}>
              <strong>Opção 1 (Na Aplicação Móvel):</strong> Aceda ao menu <em>Perfil / Definições</em> e seleccione a opção <em>"Eliminar Conta"</em>. Confirme a operação com a sua senha.<br />
              <strong>Opção 2 (Por Correio Electrónico):</strong> Envie um e-mail para <a href="mailto:nhiquelaservicos@gmail.com" style={{ color: '#2563eb' }}>nhiquelaservicos@gmail.com</a> com o assunto <em>"Eliminação de Conta TaquiMola"</em>, informando o número de telemóvel associado à conta.
            </p>
            <p style={{ margin: 0, fontSize: '13px', color: '#64748b', lineHeight: '1.5' }}>
              <em>Nota Legal:</em> A eliminação será executada de imediato, excepto se o cliente possuir créditos pendentes ou dívidas em cobrança, ou quando a retenção de dados cadastrais e transaccionais for expressamente exigida pelas leis fiscais e de combate ao branqueamento de capitais de Moçambique durante o prazo regulamentar.
            </p>
          </div>
        </div>

        {/* SECTION 9: RETENÇÃO DE DADOS */}
        <div className="legal-section">
          <h2 className="legal-section-title">9. Retenção e Conservação de Dados</h2>
          <p className="legal-paragraph">
            Os dados pessoais serão conservados apenas durante o período em que a conta do utilizador permanecer activa e durante a vigência dos contratos de crédito. Findo esse período, os dados serão eliminados ou anonimizados irreversivelmente, salvaguardando-se os prazos legais obrigatórios de arquivo documental financeiro.
          </p>
        </div>

        {/* SECTION 10: ALTERAÇÕES */}
        <div className="legal-section">
          <h2 className="legal-section-title">10. Alterações a esta Política de Privacidade</h2>
          <p className="legal-paragraph">
            A NHIQUELA SERVIÇOS &amp; CONSULTORIA, SU, LDA reserva-se o direito de actualizar esta Política de Privacidade sempre que necessário para reflectir melhorias na plataforma ou alterações regulamentares. Qualquer alteração substantiva será comunicada através de notificação na aplicação móvel ou por e-mail antes de entrar em vigor.
          </p>
        </div>

        {/* SECTION 11: CONTACTOS */}
        <div className="legal-section" style={{ borderBottom: 'none' }}>
          <h2 className="legal-section-title">11. Canais de Contacto e Atendimento</h2>
          <p className="legal-paragraph">
            Para dúvidas, pedidos de esclarecimento ou exercício dos seus direitos de privacidade, contacte-nos através de:
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginTop: '14px' }}>
            <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#2563eb', fontWeight: 600, marginBottom: '6px' }}>
                <FiMail /> E-mail Institucional
              </div>
              <a href="mailto:nhiquelaservicos@gmail.com" style={{ color: '#0f172a', fontSize: '14px', textDecoration: 'none' }}>
                nhiquelaservicos@gmail.com
              </a>
            </div>

            <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#10b981', fontWeight: 600, marginBottom: '6px' }}>
                <FiPhone /> Linha de Apoio
              </div>
              <span style={{ color: '#0f172a', fontSize: '14px' }}>
                +258 85 360 0036
              </span>
            </div>

            <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#f59e0b', fontWeight: 600, marginBottom: '6px' }}>
                <FiMapPin /> Endereço Físico
              </div>
              <span style={{ color: '#0f172a', fontSize: '13px' }}>
                Rua de Malhangalene, n.º 11, 3.º andar, Maputo
              </span>
            </div>
          </div>
        </div>

        {/* FOOTER OF CARD */}
        <div style={{ marginTop: '30px', paddingTop: '20px', borderTop: '1px solid #f1f5f9', textAlign: 'center', color: '#94a3b8', fontSize: '13px' }}>
          © {new Date().getFullYear()} NHIQUELA SERVIÇOS &amp; CONSULTORIA, SU, LDA — Todos os direitos reservados.
        </div>
      </div>
    </div>
  );
}

