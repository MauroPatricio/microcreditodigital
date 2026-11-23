import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowLeft, FiPrinter, FiShield, FiFileText, FiCheckCircle, FiAlertTriangle, FiPhone, FiMail, FiMapPin } from 'react-icons/fi';
import './LegalPages.css';

export default function TermsAndConditions() {
  useEffect(() => {
    document.title = 'Termos e Condições Gerais | TaquiMola - Microcrédito Digital';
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
            <h1 className="legal-title">Termos e Condições Gerais</h1>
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

        {/* BADGES & LAST UPDATED */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '24px' }}>
          <span className="legal-badge">
            <FiCheckCircle style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Regime Jurídico: Leis n.º 3/2017 e 22/2009 da República de Moçambique
          </span>
          <span className="legal-updated">
            Vigência: A partir de 16 de Novembro de 2026
          </span>
        </div>

        {/* SUMMARY BOX */}
        <div className="legal-highlight-box">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <FiFileText style={{ color: '#2563eb', fontSize: '20px' }} />
            <strong style={{ color: '#0f172a', fontSize: '15px' }}>
              Resumo do Contrato de Adesão e Utilização
            </strong>
          </div>
          <p style={{ margin: 0, fontSize: '13.5px', color: '#334155', lineHeight: '1.6' }}>
            O presente instrumento regula o acesso e a utilização dos serviços digitais da plataforma <strong>TaquiMola</strong> (aplicação móvel e portal Web), explorada pela sociedade <strong>NHIQUELA SERVIÇOS &amp; CONSULTORIA, SU, LDA</strong>. Ao registar-se e submeter propostas de microcrédito, o utilizador declara aceitar expressamente estas cláusulas e submeter-se ao regime de protecção e deveres aqui estipulados.
          </p>
        </div>

        {/* SECTION 1: OBJECTO E DOMICÍLIO */}
        <div className="legal-section">
          <h2 className="legal-section-title">1. Objecto e Domicílio da Provedora</h2>
          <p className="legal-paragraph">
            O presente documento regula os termos e condições gerais aplicáveis à concessão, simulação, gestão e liquidação de microcréditos através da infra-estrutura tecnológica <strong>TaquiMola</strong>, propriedade exclusiva de:
          </p>
          <div style={{ background: '#f8fafc', padding: '16px 20px', borderRadius: '12px', border: '1px solid #e2e8f0', margin: '14px 0' }}>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '14px' }}>
              <li><strong>Entidade Provedora:</strong> NHIQUELA SERVIÇOS &amp; CONSULTORIA, SU, LDA</li>
              <li><strong>Nome Comercial:</strong> TaquiMola (Microcrédito Digital)</li>
              <li><strong>Domicílio Profissional e Sede:</strong> Rua de Malhangalene, Bairro de Malhangalene n.º 11, 3.º andar, Kampfumu, Maputo Cidade, República de Moçambique</li>
              <li><strong>Correio Electrónico:</strong> <a href="mailto:nhiquelaservicos@gmail.com" style={{ color: '#2563eb' }}>nhiquelaservicos@gmail.com</a></li>
              <li><strong>Linha de Atendimento:</strong> +258 85 360 0036</li>
            </ul>
          </div>
        </div>

        {/* SECTION 2: REGIME JURIDICO */}
        <div className="legal-section">
          <h2 className="legal-section-title">2. Regime Jurídico Aplicável</h2>
          <p className="legal-paragraph">
            As presentes cláusulas fazem parte integrante das operações comerciais e jurídicas celebradas por via electrónica na plataforma, visando garantir a máxima transparência, segurança, certeza negocial e protecção dos direitos das partes, nos termos de:
          </p>
          <ul className="legal-list">
            <li><strong>Lei das Transacções Electrónicas (Lei n.º 3/2017 de 9 de Janeiro):</strong> Regula a validade e força probatória das mensagens de dados, declarações de vontade electrónicas e os deveres dos provedores intermediários de serviços de redes e plataformas de comunicação.</li>
            <li><strong>Lei de Defesa do Consumidor (Lei n.º 22/2009 de 28 de Setembro):</strong> Assegura o direito à informação veraz, qualidade dos serviços, urbanidade na cobrança de dívidas e proibição de publicidade enganosa.</li>
            <li><strong>Legislação e Avisos do Banco de Moçambique:</strong> Normas prudenciais aplicáveis à concessão de microcrédito e combate ao branqueamento de capitais.</li>
          </ul>
        </div>

        {/* SECTION 3: MENSAGENS ELECTRONICAS */}
        <div className="legal-section">
          <h2 className="legal-section-title">3. Comunicação e Validade das Declarações Electrónicas</h2>
          <p className="legal-paragraph">
            Nos termos do artigo 6.º da Lei n.º 3/2017, nas relações entre o proponente e a TaquiMola ou as instituições financeiras parceiras, <strong>não se nega validade ou eficácia jurídica a uma declaração de vontade ou contrato pelo simples facto de ter sido celebrado mediante mensagem electrónica, assinatura digital ou confirmação na aplicação móvel</strong>.
          </p>
          <p className="legal-paragraph">
            Ao clicar em <em>"Confirmar e Solicitar Dinheiro"</em> após visualização clara do resumo financeiro (montante, juros, encargos, prazo e data de reembolso), o cliente formaliza validamente uma proposta de mútuo financeiro com força vinculativa.
          </p>
        </div>

        {/* SECTION 4: CONDIÇÕES DE SIMULAÇÃO E PRAZOS */}
        <div className="legal-section">
          <h2 className="legal-section-title">4. Condições do Microcrédito, Simulador e Prazos</h2>
          <p className="legal-paragraph">
            A aplicação móvel TaquiMola disponibiliza um simulador de crédito que calcula em tempo real o montante final com base nos parâmetros autorizados:
          </p>
          <ul className="legal-list">
            <li><strong>Prazos no Mobile:</strong> A simulação no aplicativo móvel disponibiliza prazos pré-configurados de <strong>15 dias</strong> e até ao limite máximo de <strong>21 dias</strong> para microcréditos de tesouraria de curto prazo.</li>
            <li><strong>Linhas Recorrentes:</strong> Instituições parceiras credenciadas podem disponibilizar prazos de amortização parcelada de até 365 dias para clientes qualificados no nível de fidelização superior.</li>
            <li><strong>Transparência Financeira:</strong> Antes de qualquer submissão, o simulador apresenta discriminadamente: (i) Valor solicitado; (ii) Total de Juros calculados; (iii) Encargos administrativos aplicáveis; (iv) Impostos legais; (v) Valor total a reembolsar; e (vi) Data exacta de vencimento.</li>
            <li><strong>Limite Progressivo de Crédito:</strong> O cliente inicia no <em>Nível 1 (Novo Cliente)</em> com o limite inicial estabelecido pela instituição (ex.: 2.000,00 MT). Apenas clientes com no mínimo 3 créditos integralmente liquidados dentro do prazo e histórico positivo de pelo menos 60 dias são elegíveis para aumentos progressivos autorizados pelo motor de risco.</li>
          </ul>
        </div>

        {/* SECTION 5: MORA E PENALIZAÇÃO DE 100 MT DIÁRIOS */}
        <div className="legal-section">
          <h2 className="legal-section-title">5. Cumprimento do Pagamento e Encargos por Mora</h2>
          <p className="legal-paragraph">
            O mutuário obriga-se a liquidar a totalidade do montante devido na ou até à data de vencimento indicada no comprovativo e no contrato de crédito.
          </p>
          <div style={{ background: '#fffbeb', border: '1px solid #fef3c7', padding: '16px 20px', borderRadius: '10px', margin: '14px 0' }}>
            <strong style={{ color: '#b45309', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FiAlertTriangle /> Cláusula de Atraso e Penalização por Incumprimento:
            </strong>
            <p style={{ margin: '8px 0 0 0', fontSize: '13.5px', color: '#92400e', lineHeight: '1.6' }}>
              Na eventualidade de não pagamento integral do crédito na data estipulada de vencimento, e sem prejuízo de outras providências legais:
              <br />• Será aplicada uma taxa compensatória por mora no valor fixo de <strong>100,00 MT (cem Meticais) por cada dia de atraso</strong>, contados dia a dia a partir da data imediata ao vencimento até à liquidação integral do saldo em dívida;
              <br />• O cliente entrará em estado de suspensão de elegibilidade no simulador de crédito, sendo bloqueado de efectuar novos pedidos ou aceder a aumentos de limite até à regularização total e reavaliação de risco;
              <br />• Em cumprimento do artigo 23.º da Lei n.º 22/2009, o cliente será sempre tratado com respeito e <strong>urbanidade nos procedimentos de cobrança</strong> de dívidas, sem exposição vexatória perante terceiros.
            </p>
          </div>
        </div>

        {/* SECTION 6: DEVERES DO PROVEDOR INTERMEDIARIO */}
        <div className="legal-section">
          <h2 className="legal-section-title">6. Deveres da TaquiMola / Provedora</h2>
          <ul className="legal-list">
            <li>Garantir o acesso contínuo e a operacionalidade segura da plataforma digital e do aplicativo móvel;</li>
            <li>Manter em rigoroso sigilo e confidencialidade as comunicações e informações transmitidas pelos clientes, não podendo divulgá-las ou utilizá-las em prejuízo destes;</li>
            <li>Manter a integridade das mensagens e dos registos de pedidos de crédito e comprovativos de pagamento;</li>
            <li>Processar com celeridade a análise documental de identidade (KYC);</li>
            <li>Actuar segundo o princípio da boa-fé, respondendo pelos danos e prejuízos que culposamente causar ao utilizador.</li>
          </ul>
        </div>

        {/* SECTION 7: DEVERES DO CONSUMIDOR / MUTUÁRIO */}
        <div className="legal-section">
          <h2 className="legal-section-title">7. Deveres do Utilizador / Mutuário</h2>
          <ul className="legal-list">
            <li>Fornecer dados cadastrais, documentos de identificação e informações de rendimento rigorosamente autênticos, exactos e actualizados;</li>
            <li>Zelar pela confidencialidade das suas credenciais de acesso (número de telefone e senha), não as partilhando com terceiros;</li>
            <li>Efectuar os pagamentos e amortizações pontualmente nas datas contratualmente acordadas;</li>
            <li>Utilizar a plataforma em estrita conformidade com a legislação aplicável, abstendo-se de condutas fraudulentas ou de tentativa de manipulação dos limites de crédito.</li>
          </ul>
        </div>

        {/* SECTION 8: DIREITOS DO CONSUMIDOR */}
        <div className="legal-section">
          <h2 className="legal-section-title">8. Direitos do Consumidor (Lei n.º 22/2009)</h2>
          <p className="legal-paragraph">
            São expressamente garantidos ao utilizador:
          </p>
          <ul className="legal-list">
            <li><strong>Direito à Qualidade dos Serviços:</strong> Obter um serviço ágil, estável e apto a satisfazer as legítimas expectativas de conveniência financeira digital;</li>
            <li><strong>Direito à Informação Clara e Transparente:</strong> Conhecer prévia e minuciosamente todas as taxas, prazos, custos administrativos, comissões e penalizações antes da submissão do pedido;</li>
            <li><strong>Protecção contra Publicidade Enganosa ou Cobrança Coerciva:</strong> Ausência total de cláusulas surpresa ou cobranças abusivas;</li>
            <li><strong>Direito ao Sigilo e Protecção de Dados:</strong> Tratamento confidencial da informação financeira nos termos da Política de Privacidade.</li>
          </ul>
        </div>

        {/* SECTION 9: RESOLUÇÃO DE LITÍGIOS */}
        <div className="legal-section">
          <h2 className="legal-section-title">9. Legislação Aplicável e Resolução de Litígios</h2>
          <p className="legal-paragraph">
            O presente contrato rege-se integralmente pela legislação da República de Moçambique.
          </p>
          <p className="legal-paragraph">
            Para a resolução amigável de quaisquer divergências emergentes do uso da aplicação ou interpretação destes Termos, as partes comprometem-se a encetar previamente negociações de boa-fé através do endereço <a href="mailto:nhiquelaservicos@gmail.com" style={{ color: '#2563eb' }}>nhiquelaservicos@gmail.com</a>.
          </p>
          <p className="legal-paragraph">
            Caso não seja possível dirimir o litígio amigavelmente no prazo de 30 (trinta) dias, será competente com expressa renúncia a qualquer outro o <strong>Tribunal Judicial da Cidade de Maputo</strong>, Moçambique.
          </p>
        </div>

        {/* SECTION 10: ATENDIMENTO */}
        <div className="legal-section" style={{ borderBottom: 'none' }}>
          <h2 className="legal-section-title">10. Linha de Apoio e Contactos</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginTop: '14px' }}>
            <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#2563eb', fontWeight: 600, marginBottom: '6px' }}>
                <FiMail /> Suporte ao Cliente
              </div>
              <a href="mailto:nhiquelaservicos@gmail.com" style={{ color: '#0f172a', fontSize: '14px', textDecoration: 'none' }}>
                nhiquelaservicos@gmail.com
              </a>
            </div>

            <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#10b981', fontWeight: 600, marginBottom: '6px' }}>
                <FiPhone /> Linha Directa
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

        {/* FOOTER */}
        <div style={{ marginTop: '30px', paddingTop: '20px', borderTop: '1px solid #f1f5f9', textAlign: 'center', color: '#94a3b8', fontSize: '13px' }}>
          © {new Date().getFullYear()} NHIQUELA SERVIÇOS &amp; CONSULTORIA, SU, LDA — Todos os direitos reservados.
        </div>
      </div>
    </div>
  );
}

