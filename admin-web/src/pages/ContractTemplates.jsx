import React, { useState, useEffect, useRef } from 'react';
import Layout from '../components/Layout';
import {
    FiFileText,
    FiPlus,
    FiSave,
    FiCode,
    FiEye,
    FiX,
    FiCheckCircle,
    FiInfo,
    FiCopy,
    FiTrendingUp,
    FiTrash2,
    FiSearch,
    FiArrowLeft,
    FiEdit3,
    FiCheck,
    FiBold,
    FiItalic,
    FiList,
    FiType,
    FiUser,
    FiDollarSign,
    FiBriefcase,
    FiDownload,
    FiLayers,
    FiCheckSquare,
    FiRefreshCw
} from 'react-icons/fi';
import api from '../api';
import Modal from '../components/Modal';
import { useAuth } from '../context/AuthContext';

const DEFAULT_MOZAMBICAN_TEMPLATE = {
    name: 'contrato_microcredito_padrao',
    title: 'Contrato de Mútuo e Concessão de Microcrédito',
    isActive: true,
    content: `# CONTRATO DE MÚTUO E CONCESSÃO DE MICROCRÉDITO

**Número de Protocolo:** REF-{{start_date}} / {{loan_purpose}}

---

### ENTRE AS PARTES:

**PRIMEIRA OUTORGANTE (MUTUANTE):**
**{{institution_name}}**, instituição de microcrédito devidamente registada, com NUIT n.º **{{institution_nuit}}**, com sede em Moçambique, adiante designada por **"MUTUANTE"** ou **"INSTITUIÇÃO"**;

E

**SEGUNDO OUTORGANTE (MUTUÁRIO):**
**{{client_name}}**, titular do BI/Passaporte n.º **{{client_id}}**, NUIT n.º **{{client_nuit}}**, contacto telefónico **{{client_phone}}**, correio electrónico **{{client_email}}**, residente em **{{client_address}}**, adiante designado por **"MUTUÁRIO"** ou **"CLIENTE"**.

É celebrado de boa-fé o presente Contrato de Mútuo, que se rege pelas seguintes cláusulas:

---

### CLÁUSULA 1.ª (OBJECTO DO CONTRATO)
A MUTUANTE concede ao MUTUÁRIO um empréstimo em moeda nacional no valor de **{{amount}}**, destinado à finalidade de **{{loan_purpose}}**, quantia esta que o MUTUÁRIO confessa receber nesta data.

### CLÁUSULA 2.ª (PRAZO E AMORTIZAÇÃO)
1. O empréstimo é concedido pelo prazo de **{{term}}**, tendo o seu início em **{{start_date}}** e termo final previsto para **{{end_date}}**.
2. O montante total a reembolsar pelo MUTUÁRIO, incluindo capital mutuado e encargos remuneratórios, é de **{{total_amount}}**.
3. O reembolso será efectuado mediante prestações periódicas no montante fixo de **{{monthly_payment}}**, com periodicidade acordada.

### CLÁUSULA 3.ª (TAXA DE JUROS REMUNERATÓRIOS)
O capital mutuado vence juros contratuais à taxa nominal de **{{interest_rate}}**, calculados nos termos da regulamentação em vigor do Banco de Moçambique.

### CLÁUSULA 4.ª (MORA E INCUMPRIMENTO)
1. O não pagamento de qualquer prestação na data do seu respectivo vencimento constitui o MUTUÁRIO em mora automática, independentemente de interpelação judicial ou extrajudicial.
2. Sobre as quantias em mora incidirão juros moratórios à taxa legal máxima permitida e eventuais comissões de gestão e recuperação de crédito devidamente notificadas.

### CLÁUSULA 5.ª (COMPROMISSO DE HONRA E DECLARAÇÕES)
O MUTUÁRIO declara sob compromisso de honra que todas as informações prestadas são verdadeiras e que se obriga a comunicar de imediato qualquer alteração dos seus contactos ou residência habitual.

### CLÁUSULA 6.ª (FORO E LEGISLAÇÃO APLICÁVEL)
Para resolução de todos os litígios emergentes deste contrato, é competente o Tribunal da comarca da sede da MUTUANTE, com expressa renúncia a qualquer outro.

Feito em Maputo, aos {{start_date}}, em dois exemplares de igual valor probatório.

---

**Pela Instituição (Mutuante):**
____________________________________________________
{{institution_name}}

**Pelo Cliente (Mutuário):**
____________________________________________________
{{client_name}}
Documento de Identificação: {{client_id}}
NUIT: {{client_nuit}}`
};

const ContractTemplateManager = () => {
    const [templates, setTemplates] = useState([]);
    const [editing, setEditing] = useState(null);
    const [preview, setPreview] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [modal, setModal] = useState({ isOpen: false, title: '', message: '', type: 'error' });
    const [editorTab, setEditorTab] = useState('editor'); // 'editor' | 'preview'
    const [variableSearch, setVariableSearch] = useState('');
    const [toastMessage, setToastMessage] = useState(null);
    const [downloadingPdf, setDownloadingPdf] = useState(false);

    const textareaRef = useRef(null);
    const toastTimeoutRef = useRef(null);
    const { user } = useAuth();
    const institution = user?.activeInstitution || user?.institution;

    useEffect(() => {
        fetchTemplates();
        return () => {
            if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
        };
    }, []);

    const showToast = (message) => {
        if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
        setToastMessage(message);
        toastTimeoutRef.current = setTimeout(() => {
            setToastMessage(null);
        }, 2600);
    };

    const fetchTemplates = async () => {
        try {
            setLoading(true);
            const response = await api.get('/contract-templates');
            setTemplates(response.data.data || []);
            setLoading(false);
        } catch (error) {
            console.error('Erro ao carregar templates:', error);
            setLoading(false);
        }
    };

    const handleSave = async (e) => {
        if (e) e.preventDefault();
        if (!editing.title?.trim() || !editing.name?.trim() || !editing.content?.trim()) {
            setModal({
                isOpen: true,
                title: 'Campos Obrigatórios',
                message: 'Por favor preencha o Título Amigável, o ID Interno (Slug) e o Conteúdo do contrato.',
                type: 'error'
            });
            return;
        }

        try {
            setSaving(true);
            if (editing._id) {
                await api.put(`/contract-templates/${editing._id}`, editing);
            } else {
                await api.post('/contract-templates', editing);
            }
            setModal({
                isOpen: true,
                title: 'Modelo Gravado com Sucesso',
                message: 'O modelo de contrato foi validado e publicado para a sua instituição.',
                type: 'success'
            });
            setEditing(null);
            fetchTemplates();
        } catch (error) {
            console.error(error);
            setModal({
                isOpen: true,
                title: 'Erro ao Gravar',
                message: error.response?.data?.message || 'Não foi possível gravar o template. Verifique os dados e tente novamente.',
                type: 'error'
            });
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id, e) => {
        if (e) e.stopPropagation();
        if (window.confirm('Tem a certeza de que deseja eliminar este modelo de contrato? Esta acção não poderá ser revertida.')) {
            try {
                await api.delete(`/contract-templates/${id}`);
                showToast('Modelo de contrato eliminado com sucesso.');
                if (editing?._id === id) setEditing(null);
                fetchTemplates();
            } catch (error) {
                setModal({
                    isOpen: true,
                    title: 'Erro',
                    message: error.response?.data?.message || 'Não foi possível remover o template.',
                    type: 'error'
                });
            }
        }
    };

    const handleStartNew = () => {
        setEditing({
            name: '',
            title: '',
            content: '',
            isActive: true
        });
        setEditorTab('editor');
    };

    const handleLoadDefaultTemplate = () => {
        setEditing({
            name: DEFAULT_MOZAMBICAN_TEMPLATE.name,
            title: DEFAULT_MOZAMBICAN_TEMPLATE.title,
            content: DEFAULT_MOZAMBICAN_TEMPLATE.content,
            isActive: true
        });
        setEditorTab('editor');
        showToast('Modelo padrão de microcrédito carregado no editor!');
    };

    const handleInsertFormatting = (prefix, suffix = '') => {
        const textarea = textareaRef.current;
        if (!textarea) return;

        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const current = editing.content || '';
        const selected = current.substring(start, end) || 'texto';

        const updated = current.substring(0, start) + prefix + selected + suffix + current.substring(end);
        setEditing(prev => ({ ...prev, content: updated }));

        setTimeout(() => {
            textarea.focus();
            textarea.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
        }, 50);
    };

    const insertAtCursor = (tag) => {
        const textarea = textareaRef.current;
        if (!textarea) {
            setEditing(prev => ({ ...prev, content: (prev.content || '') + tag }));
            showToast(`Tag ${tag} inserida!`);
            return;
        }

        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const current = editing.content || '';
        const updated = current.substring(0, start) + tag + current.substring(end);

        setEditing(prev => ({ ...prev, content: updated }));

        setTimeout(() => {
            textarea.focus();
            const newPos = start + tag.length;
            textarea.setSelectionRange(newPos, newPos);
        }, 50);

        showToast(`Tag ${tag} inserida no cursor!`);
    };

    const copyToClipboard = (tag) => {
        navigator.clipboard.writeText(tag);
        showToast(`Copiado: ${tag}`);
    };

    const variableGroups = [
        {
            category: 'Dados do Cliente',
            icon: <FiUser size={15} color="#0284c7" />,
            vars: [
                { tag: '{{client_name}}', label: 'Nome Completo', desc: 'Nome civil do titular' },
                { tag: '{{client_id}}', label: 'BI / Documento', desc: 'Número de identificação' },
                { tag: '{{client_nuit}}', label: 'NUIT do Cliente', desc: 'Número tributário' },
                { tag: '{{client_email}}', label: 'Email', desc: 'Correio eletrónico' },
                { tag: '{{client_phone}}', label: 'Telefone Principal', desc: 'Contacto móvel' },
                { tag: '{{client_address}}', label: 'Endereço Residencial', desc: 'Localização e província' }
            ]
        },
        {
            category: 'Condições Financeiras',
            icon: <FiDollarSign size={15} color="#10b981" />,
            vars: [
                { tag: '{{amount}}', label: 'Capital Mutuado', desc: 'Montante líquido aprovado' },
                { tag: '{{total_amount}}', label: 'Total a Pagar', desc: 'Capital + encargos/juros' },
                { tag: '{{term}}', label: 'Prazo Contratado', desc: 'Ex: 12 meses' },
                { tag: '{{interest_rate}}', label: 'Taxa de Juros', desc: 'Percentual aplicado' },
                { tag: '{{monthly_payment}}', label: 'Prestação Periódica', desc: 'Valor da parcela' },
                { tag: '{{loan_purpose}}', label: 'Finalidade do Crédito', desc: 'Ex: Negócio / Investimento' },
                { tag: '{{start_date}}', label: 'Data de Início', desc: 'Data do contrato / concessão' },
                { tag: '{{end_date}}', label: 'Data de Vencimento', desc: 'Liquidação prevista' }
            ]
        },
        {
            category: 'Instituição de Crédito',
            icon: <FiBriefcase size={15} color="#d97706" />,
            vars: [
                { tag: '{{institution_name}}', label: 'Nome da Instituição', desc: 'Razão social oficial' },
                { tag: '{{institution_nuit}}', label: 'NUIT da Instituição', desc: 'Identificação fiscal' },
                { tag: '{{institution_logo}}', label: 'Logótipo Institucional', desc: 'URL da imagem do logótipo' }
            ]
        }
    ];

    const filteredGroups = variableGroups.map(group => {
        if (!variableSearch.trim()) return group;
        const q = variableSearch.toLowerCase();
        const matchingVars = group.vars.filter(v =>
            v.tag.toLowerCase().includes(q) ||
            v.label.toLowerCase().includes(q) ||
            v.desc.toLowerCase().includes(q)
        );
        return { ...group, vars: matchingVars };
    }).filter(group => group.vars.length > 0);

    const renderPreviewHtml = (rawMarkdown) => {
        if (!rawMarkdown) return '<p style="color:#94a3b8; font-style:italic;">Sem conteúdo introduzido ainda...</p>';

        const mockReplaced = rawMarkdown
            .replace(/{{client_name}}/g, 'MAURO PATRÍCIO DOS SANTOS')
            .replace(/{{client_id}}/g, '110200345678B')
            .replace(/{{client_nuit}}/g, '123456789')
            .replace(/{{client_email}}/g, 'cliente@email.co.mz')
            .replace(/{{client_phone}}/g, '+258 84 123 4567')
            .replace(/{{client_address}}/g, 'Av. 24 de Julho, n.º 1240, Maputo')
            .replace(/{{amount}}/g, '50.000,00 MT')
            .replace(/{{total_amount}}/g, '57.500,00 MT')
            .replace(/{{term}}/g, '6 meses')
            .replace(/{{interest_rate}}/g, '15%')
            .replace(/{{monthly_payment}}/g, '9.583,33 MT')
            .replace(/{{loan_purpose}}/g, 'Expansão Comercial')
            .replace(/{{start_date}}/g, new Date().toLocaleDateString('pt-MZ'))
            .replace(/{{end_date}}/g, new Date(new Date().setMonth(new Date().getMonth() + 6)).toLocaleDateString('pt-MZ'))
            .replace(/{{institution_name}}/g, institution?.name || 'CREDITEC MICROFINANÇAS, S.A.')
            .replace(/{{institution_nuit}}/g, institution?.nuit || '400123987')
            .replace(/{{institution_logo}}/g, institution?.logo || '');

        return mockReplaced;
    };

    const handleDownloadPdf = async () => {
        if (!preview) return;
        try {
            setDownloadingPdf(true);
            const { jsPDF } = await import('jspdf');
            const html2canvas = (await import('html2canvas')).default;
            const doc = document.getElementById('contract-a4-page');
            if (!doc) return;

            const canvas = await html2canvas(doc, { scale: 2, useCORS: true });
            const imgData = canvas.toDataURL('image/png');
            const pdf = new jsPDF('p', 'mm', 'a4');
            const imgProps = pdf.getImageProperties(imgData);
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;
            pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
            pdf.save(`${preview.name || 'modelo_contrato'}_preview.pdf`);
            showToast('PDF gerado com sucesso!');
        } catch (err) {
            console.error('Erro ao gerar PDF:', err);
            setModal({
                isOpen: true,
                title: 'Erro na Exportação',
                message: 'Não foi possível gerar o ficheiro PDF do modelo.',
                type: 'error'
            });
        } finally {
            setDownloadingPdf(false);
        }
    };

    return (
        <Layout>
            <div className="ct-page-wrapper">
                {/* Cabeçalho Principal */}
                <header className="ct-header">
                    <div>
                        <div className="ct-header-badge">
                            <FiLayers size={13} />
                            <span>COMPLIANCE & DOCUMENTAÇÃO JURÍDICA</span>
                        </div>
                        <h1 className="ct-header-title">Gestão de Modelos de Contrato</h1>
                        <p className="ct-header-subtitle">
                            Formalize seus empréstimos com templates inteligentes, personalizáveis e juridicamente estruturados.
                        </p>
                    </div>

                    {!editing && (
                        <div className="ct-header-actions">
                            <button
                                onClick={handleStartNew}
                                className="ct-btn-primary"
                            >
                                <FiPlus size={18} /> Novo Modelo Legal
                            </button>
                        </div>
                    )}
                </header>

                {/* Barra de Indicadores */}
                {!editing && (
                    <div className="ct-stats-row">
                        <div className="ct-stat-card">
                            <span className="ct-stat-label">Modelos Registados</span>
                            <span className="ct-stat-value">{templates.length}</span>
                        </div>
                        <div className="ct-stat-card">
                            <span className="ct-stat-label">Modelos Ativos</span>
                            <span className="ct-stat-value" style={{ color: '#10b981' }}>
                                {templates.filter(t => t.isActive).length}
                            </span>
                        </div>
                        <div className="ct-stat-card">
                            <span className="ct-stat-label">Variáveis Dinâmicas</span>
                            <span className="ct-stat-value" style={{ color: '#0284c7' }}>17 tags</span>
                        </div>
                        <div className="ct-stat-card">
                            <span className="ct-stat-label">Padrão Moçambique</span>
                            <span className="ct-stat-value" style={{ fontSize: '1rem', fontWeight: 700, color: '#38bdf8' }}>
                                Aprovado BM
                            </span>
                        </div>
                    </div>
                )}

                {/* Visualização de Lista vs. Studio de Edição */}
                {!editing ? (
                    <div className="ct-list-container">
                        {loading ? (
                            <div className="ct-loading-box">
                                <div className="ct-spinner"></div>
                                <p style={{ color: '#94a3b8', fontSize: '0.95rem' }}>A carregar modelos de contrato...</p>
                            </div>
                        ) : templates.length === 0 ? (
                            /* Empty State Profissional */
                            <div className="ct-empty-card">
                                <div className="ct-empty-icon-box">
                                    <FiFileText size={36} color="#0284c7" />
                                </div>
                                <h2 className="ct-empty-title">Nenhum contrato configurado</h2>
                                <p className="ct-empty-desc">
                                    Você ainda não criou nenhum modelo de contrato. Comece criando um modelo do zero ou carregue o modelo padrão de microcrédito pré-configurado para Moçambique.
                                </p>
                                <div className="ct-empty-actions">
                                    <button
                                        onClick={handleLoadDefaultTemplate}
                                        className="ct-btn-primary"
                                    >
                                        <FiCheckCircle size={18} /> Carregar Modelo Padrão de Microcrédito
                                    </button>
                                    <button
                                        onClick={handleStartNew}
                                        className="ct-btn-secondary"
                                    >
                                        <FiPlus size={18} /> Criar Modelo do Zero
                                    </button>
                                </div>
                            </div>
                        ) : (
                            /* Grelha de Modelos Existentes */
                            <div className="ct-grid">
                                {templates.map(t => (
                                    <div
                                        key={t._id}
                                        className="ct-card"
                                        onClick={() => {
                                            setEditing({ ...t });
                                            setEditorTab('editor');
                                        }}
                                    >
                                        <div className="ct-card-top">
                                            <div className="ct-card-icon-box">
                                                <FiFileText size={22} color="#0284c7" />
                                            </div>
                                            <div className="ct-card-badges">
                                                <span className={`ct-badge-status ${t.isActive ? 'active' : 'inactive'}`}>
                                                    {t.isActive ? 'ATIVO' : 'INATIVO'}
                                                </span>
                                                <span className="ct-badge-version">v{t.version || 1}.0</span>
                                            </div>
                                        </div>

                                        <h3 className="ct-card-title">{t.title}</h3>
                                        <span className="ct-card-slug">ID: {t.name}</span>

                                        <p className="ct-card-snippet">
                                            {t.content ? t.content.slice(0, 140).replace(/[#*_-]/g, '') + '...' : 'Sem descrição.'}
                                        </p>

                                        <div className="ct-card-footer">
                                            <span className="ct-card-date">
                                                Actualizado: {new Date(t.updatedAt || Date.now()).toLocaleDateString('pt-MZ')}
                                            </span>
                                            <div className="ct-card-actions" onClick={e => e.stopPropagation()}>
                                                <button
                                                    className="ct-btn-icon"
                                                    onClick={() => setPreview(t)}
                                                    title="Pré-visualizar em Folha A4 (PDF)"
                                                >
                                                    <FiEye size={16} />
                                                </button>
                                                <button
                                                    className="ct-btn-icon"
                                                    onClick={() => {
                                                        setEditing({ ...t });
                                                        setEditorTab('editor');
                                                    }}
                                                    title="Editar Modelo"
                                                >
                                                    <FiEdit3 size={16} />
                                                </button>
                                                <button
                                                    className="ct-btn-icon danger"
                                                    onClick={(e) => handleDelete(t._id, e)}
                                                    title="Eliminar Modelo"
                                                >
                                                    <FiTrash2 size={16} />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                ) : (
                    /* Studio Profissional de Criação / Edição */
                    <div className="ct-editor-studio">
                        {/* Barra Superior do Studio */}
                        <div className="ct-studio-topbar">
                            <div className="ct-studio-topbar-left">
                                <button
                                    type="button"
                                    onClick={() => setEditing(null)}
                                    className="ct-btn-back"
                                >
                                    <FiArrowLeft size={16} /> Voltar à Lista
                                </button>
                                <div>
                                    <h2 className="ct-studio-title">
                                        {editing._id ? 'Editar Modelo Legal' : 'Novo Modelo Legal'}
                                    </h2>
                                    <p className="ct-studio-subtitle">
                                        Defina os identificadores, as cláusulas contratuais e as variáveis dinâmicas.
                                    </p>
                                </div>
                            </div>

                            <div className="ct-studio-topbar-actions">
                                <button
                                    type="button"
                                    onClick={() => setPreview(editing)}
                                    className="ct-btn-secondary"
                                >
                                    <FiEye size={16} /> Pré-visualizar A4
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setEditing(null)}
                                    className="ct-btn-secondary"
                                >
                                    Descartar
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSave}
                                    className="ct-btn-primary"
                                    disabled={saving}
                                >
                                    {saving ? (
                                        <>
                                            <FiRefreshCw className="spin" size={16} /> A Gravar...
                                        </>
                                    ) : (
                                        <>
                                            <FiSave size={18} /> Salvar & Publicar
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>

                        {/* Corpo do Studio: 2 Colunas */}
                        <div className="ct-studio-grid">
                            {/* Coluna Esquerda: Metadados + Editor Markdown */}
                            <div className="ct-studio-main">
                                {/* Cartão de Metadados */}
                                <div className="ct-panel-card">
                                    <div className="ct-form-row">
                                        <div className="ct-form-group">
                                            <label className="ct-label">
                                                ID Interno (Slug) <span className="req">*</span>
                                            </label>
                                            <input
                                                type="text"
                                                value={editing.name || ''}
                                                onChange={e => {
                                                    const val = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_');
                                                    setEditing({ ...editing, name: val });
                                                }}
                                                className="ct-input"
                                                placeholder="ex: contrato_consumo"
                                                required
                                            />
                                            <span className="ct-hint">Identificador único sem espaços ou caracteres especiais.</span>
                                        </div>

                                        <div className="ct-form-group">
                                            <label className="ct-label">
                                                Título Amigável <span className="req">*</span>
                                            </label>
                                            <input
                                                type="text"
                                                value={editing.title || ''}
                                                onChange={e => {
                                                    const title = e.target.value;
                                                    const updates = { title };
                                                    if (!editing._id && !editing.name) {
                                                        updates.name = title
                                                            .toLowerCase()
                                                            .normalize('NFD')
                                                            .replace(/[\u0300-\u036f]/g, '')
                                                            .replace(/[^a-z0-9]/g, '_')
                                                            .replace(/_+/g, '_');
                                                    }
                                                    setEditing({ ...editing, ...updates });
                                                }}
                                                className="ct-input"
                                                placeholder="ex: Contrato de Empréstimo Pessoal"
                                                required
                                            />
                                            <span className="ct-hint">Nome exibido aos operadores e no cabeçalho do documento.</span>
                                        </div>
                                    </div>

                                    <div className="ct-form-switch-row">
                                        <label className="ct-switch-label">
                                            <input
                                                type="checkbox"
                                                checked={editing.isActive !== false}
                                                onChange={e => setEditing({ ...editing, isActive: e.target.checked })}
                                            />
                                            <span className="ct-switch-text">
                                                Modelo Ativo (disponível para geração automática na aprovação de empréstimos)
                                            </span>
                                        </label>
                                    </div>
                                </div>

                                {/* Cartão do Editor Markdown */}
                                <div className="ct-panel-card">
                                    <div className="ct-editor-header">
                                        <div className="ct-editor-header-left">
                                            <span className="ct-label" style={{ margin: 0 }}>Conteúdo Jurídico (Markdown)</span>
                                            <span className="ct-badge-secure">
                                                <FiCheckCircle size={12} /> EDITOR SEGURO
                                            </span>
                                        </div>

                                        <div className="ct-editor-tabs">
                                            <button
                                                type="button"
                                                className={`ct-editor-tab ${editorTab === 'editor' ? 'active' : ''}`}
                                                onClick={() => setEditorTab('editor')}
                                            >
                                                <FiCode size={14} /> Editor
                                            </button>
                                            <button
                                                type="button"
                                                className={`ct-editor-tab ${editorTab === 'preview' ? 'active' : ''}`}
                                                onClick={() => setEditorTab('preview')}
                                            >
                                                <FiEye size={14} /> Pré-visualização com Dados Exemplo
                                            </button>
                                        </div>
                                    </div>

                                    {/* Barra de Formatação Rápida */}
                                    {editorTab === 'editor' && (
                                        <div className="ct-toolbar">
                                            <button
                                                type="button"
                                                className="ct-toolbar-btn"
                                                onClick={() => handleInsertFormatting('**', '**')}
                                                title="Negrito"
                                            >
                                                <FiBold size={14} />
                                            </button>
                                            <button
                                                type="button"
                                                className="ct-toolbar-btn"
                                                onClick={() => handleInsertFormatting('*', '*')}
                                                title="Itálico"
                                            >
                                                <FiItalic size={14} />
                                            </button>
                                            <span className="ct-toolbar-sep"></span>
                                            <button
                                                type="button"
                                                className="ct-toolbar-btn"
                                                onClick={() => handleInsertFormatting('# ')}
                                                title="Título 1"
                                            >
                                                H1
                                            </button>
                                            <button
                                                type="button"
                                                className="ct-toolbar-btn"
                                                onClick={() => handleInsertFormatting('## ')}
                                                title="Título 2"
                                            >
                                                H2
                                            </button>
                                            <button
                                                type="button"
                                                className="ct-toolbar-btn"
                                                onClick={() => handleInsertFormatting('### ')}
                                                title="Título 3 (Cláusula)"
                                            >
                                                H3
                                            </button>
                                            <span className="ct-toolbar-sep"></span>
                                            <button
                                                type="button"
                                                className="ct-toolbar-btn"
                                                onClick={() => handleInsertFormatting('\n- ')}
                                                title="Lista de Marcadores"
                                            >
                                                <FiList size={14} />
                                            </button>
                                            <button
                                                type="button"
                                                className="ct-toolbar-btn"
                                                onClick={() => handleInsertFormatting('\n---\n')}
                                                title="Linha Divisória"
                                            >
                                                Linha
                                            </button>
                                            <span className="ct-toolbar-sep"></span>
                                            <button
                                                type="button"
                                                className="ct-toolbar-btn text"
                                                onClick={handleLoadDefaultTemplate}
                                                title="Inserir estrutura padrão de microcrédito"
                                            >
                                                <FiFileText size={13} /> Restaurar Padrão BM
                                            </button>
                                        </div>
                                    )}

                                    {/* Campo do Editor ou Preview */}
                                    {editorTab === 'editor' ? (
                                        <div className="ct-textarea-wrapper">
                                            <textarea
                                                ref={textareaRef}
                                                id="contract-editor-textarea"
                                                value={editing.content || ''}
                                                onChange={e => setEditing({ ...editing, content: e.target.value })}
                                                rows="18"
                                                className="ct-textarea"
                                                placeholder="Escreva os termos do contrato..."
                                                required
                                            ></textarea>
                                        </div>
                                    ) : (
                                        <div className="ct-preview-mock-box">
                                            <div
                                                className="ct-preview-markdown-content"
                                                style={{ whiteSpace: 'pre-line' }}
                                            >
                                                {renderPreviewHtml(editing.content)}
                                            </div>
                                        </div>
                                    )}

                                    <div className="ct-editor-footer">
                                        <span className="ct-editor-counter">
                                            {editing.content ? `${editing.content.length} caracteres • ${editing.content.split('\n').length} linhas` : '0 caracteres'}
                                        </span>
                                        <span className="ct-editor-support">Suporte completo a Markdown e Tags</span>
                                    </div>
                                </div>
                            </div>

                            {/* Coluna Direita: Variáveis Dinâmicas */}
                            <div className="ct-studio-sidebar">
                                <div className="ct-variables-card">
                                    <div className="ct-variables-header">
                                        <div className="ct-variables-title-group">
                                            <FiCode size={18} color="#0284c7" />
                                            <div>
                                                <h3 className="ct-variables-title">Variáveis Dinâmicas</h3>
                                                <p className="ct-variables-subtitle">
                                                    Clique em "Inserir" para colocar no texto ou "Copiar".
                                                </p>
                                            </div>
                                        </div>

                                        <div className="ct-search-box">
                                            <FiSearch size={14} color="#94a3b8" />
                                            <input
                                                type="text"
                                                value={variableSearch}
                                                onChange={e => setVariableSearch(e.target.value)}
                                                placeholder="Filtrar variáveis..."
                                                className="ct-search-input"
                                            />
                                            {variableSearch && (
                                                <button
                                                    onClick={() => setVariableSearch('')}
                                                    className="ct-search-clear"
                                                >
                                                    <FiX size={12} />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div className="ct-variables-list">
                                        {filteredGroups.map(group => (
                                            <div key={group.category} className="ct-var-group">
                                                <div className="ct-var-group-header">
                                                    {group.icon}
                                                    <span>{group.category}</span>
                                                </div>

                                                <div className="ct-var-items">
                                                    {group.vars.map(v => (
                                                        <div key={v.tag} className="ct-var-row">
                                                            <div className="ct-var-info">
                                                                <code className="ct-var-tag">{v.tag}</code>
                                                                <span className="ct-var-label">{v.label}</span>
                                                                <span className="ct-var-desc">{v.desc}</span>
                                                            </div>
                                                            <div className="ct-var-actions">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => insertAtCursor(v.tag)}
                                                                    className="ct-btn-var-insert"
                                                                    title="Inserir na posição do cursor"
                                                                >
                                                                    Inserir
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => copyToClipboard(v.tag)}
                                                                    className="ct-btn-var-copy"
                                                                    title="Copiar tag para a área de transferência"
                                                                >
                                                                    <FiCopy size={13} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="ct-variables-footer-note">
                                        <FiInfo size={14} color="#0284c7" />
                                        <span>
                                            Na emissão do contrato, cada tag entre <code>&#123;&#123;...&#125;&#125;</code> é substituída pelos dados reais do cliente e do empréstimo aprovado.
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Modal de Feedback do Sistema */}
            <Modal
                isOpen={modal.isOpen}
                onClose={() => setModal({ ...modal, isOpen: false })}
                title={modal.title}
                message={modal.message}
                type={modal.type}
            />

            {/* Toast Notificação Flutuante */}
            {toastMessage && (
                <div className="ct-toast">
                    <FiCheckCircle size={16} color="#10b981" />
                    <span>{toastMessage}</span>
                </div>
            )}

            {/* Modal de Pré-visualização A4 (PDF) */}
            {preview && (
                <div className="ct-preview-overlay">
                    <div className="ct-preview-topbar">
                        <div>
                            <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#ffffff', margin: 0 }}>
                                Visualização em Folha A4
                            </h2>
                            <p style={{ fontSize: '0.8rem', color: '#94a3b8', margin: '0.2rem 0 0 0' }}>
                                {preview.title || 'Modelo de Contrato'} (v{preview.version || 1}.0)
                            </p>
                        </div>
                        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                            <button
                                onClick={handleDownloadPdf}
                                disabled={downloadingPdf}
                                className="ct-btn-primary"
                                style={{ padding: '0.55rem 1.15rem', fontSize: '0.85rem' }}
                            >
                                {downloadingPdf ? (
                                    <>
                                        <FiRefreshCw className="spin" size={15} /> A Gerar PDF...
                                    </>
                                ) : (
                                    <>
                                        <FiDownload size={15} /> Baixar PDF
                                    </>
                                )}
                            </button>
                            <button
                                onClick={() => setPreview(null)}
                                className="ct-btn-secondary"
                                style={{ padding: '0.55rem 1.15rem', fontSize: '0.85rem' }}
                            >
                                <FiX size={16} /> Fechar
                            </button>
                        </div>
                    </div>

                    <div className="ct-preview-scroll-area">
                        <div id="contract-a4-page" className="ct-a4-sheet">
                            {/* Cabeçalho Oficial do Contrato */}
                            <div className="ct-a4-header">
                                {institution?.logo ? (
                                    <img
                                        src={institution.logo}
                                        alt={institution.name || 'Instituição'}
                                        className="ct-a4-logo"
                                    />
                                ) : (
                                    <div className="ct-a4-logo-placeholder">
                                        <FiTrendingUp size={28} />
                                    </div>
                                )}
                                <h1 className="ct-a4-inst-title">
                                    {institution?.name || 'CREDITEC MICROFINANÇAS, S.A.'}
                                </h1>
                                <p className="ct-a4-inst-nuit">
                                    NUIT: {institution?.nuit || '400123987'} • Licença BM: MIN-MZ/2026
                                </p>
                                <h2 className="ct-a4-doc-title">
                                    {preview.title || 'Contrato de Empréstimo'}
                                </h2>
                            </div>

                            <div className="ct-a4-meta-row">
                                <div>Ref: {preview.name ? preview.name.toUpperCase() : 'CONTRATO-MUTUO'}</div>
                                <div>Data de Emissão: {new Date().toLocaleDateString('pt-MZ')}</div>
                            </div>

                            {/* Corpo Legal do Contrato */}
                            <div className="ct-a4-body">
                                {renderPreviewHtml(preview.content)}
                            </div>

                            {/* Assinaturas */}
                            <div className="ct-a4-signatures">
                                <div className="ct-a4-sig-block">
                                    <div className="ct-a4-sig-line"></div>
                                    <p className="ct-a4-sig-title">PELA INSTITUIÇÃO (MUTUANTE)</p>
                                    <p className="ct-a4-sig-desc">Assinatura Autorizada e Carimbo</p>
                                </div>
                                <div className="ct-a4-sig-block">
                                    <div className="ct-a4-sig-line"></div>
                                    <p className="ct-a4-sig-title">PELO CLIENTE (MUTUÁRIO)</p>
                                    <p className="ct-a4-sig-desc">Assinatura Digital / Manuscrita</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Estilos CSS do Componente */}
            <style>{`
                .ct-page-wrapper {
                    padding: 2rem;
                    max-width: 1400px;
                    margin: 0 auto;
                }
                .ct-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    flex-wrap: wrap;
                    gap: 1.5rem;
                    margin-bottom: 2rem;
                }
                .ct-header-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.4rem;
                    padding: 0.25rem 0.65rem;
                    background: rgba(56, 189, 248, 0.12);
                    color: var(--primary, #38bdf8);
                    border: 1px solid rgba(56, 189, 248, 0.25);
                    border-radius: 999px;
                    font-size: 0.72rem;
                    font-weight: 800;
                    letter-spacing: 0.05em;
                    margin-bottom: 0.6rem;
                }
                .ct-header-title {
                    font-size: 1.85rem;
                    font-weight: 800;
                    color: var(--text-heading, #ffffff);
                    margin: 0 0 0.4rem 0;
                    letter-spacing: -0.02em;
                }
                .ct-header-subtitle {
                    color: var(--text-muted, #94a3b8);
                    font-size: 0.95rem;
                    margin: 0;
                    max-width: 650px;
                    line-height: 1.5;
                }
                .ct-btn-primary {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.5rem;
                    padding: 0.75rem 1.4rem;
                    background: #0284c7;
                    color: #ffffff;
                    border: none;
                    border-radius: 12px;
                    font-size: 0.92rem;
                    font-weight: 700;
                    cursor: pointer;
                    box-shadow: 0 4px 14px rgba(2, 132, 199, 0.3);
                    transition: all 0.2s ease;
                }
                .ct-btn-primary:hover:not(:disabled) {
                    background: #0369a1;
                    transform: translateY(-1px);
                    box-shadow: 0 6px 18px rgba(2, 132, 199, 0.4);
                }
                .ct-btn-primary:disabled {
                    opacity: 0.6;
                    cursor: not-allowed;
                }
                .ct-btn-secondary {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.45rem;
                    padding: 0.75rem 1.3rem;
                    background: var(--bg-card, #0f172a);
                    color: var(--text-main, #f8fafc);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 12px;
                    font-size: 0.92rem;
                    font-weight: 700;
                    cursor: pointer;
                    transition: all 0.2s ease;
                }
                .ct-btn-secondary:hover {
                    background: var(--bg-card-hover, #1e293b);
                    border-color: rgba(56, 189, 248, 0.4);
                }

                /* Stats Row */
                .ct-stats-row {
                    display: grid;
                    grid-template-columns: repeat(4, 1fr);
                    gap: 1.25rem;
                    margin-bottom: 2rem;
                }
                .ct-stat-card {
                    background: var(--bg-card, #0f172a);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 16px;
                    padding: 1.15rem 1.35rem;
                    display: flex;
                    flex-direction: column;
                    gap: 0.35rem;
                }
                .ct-stat-label {
                    font-size: 0.75rem;
                    font-weight: 700;
                    color: var(--text-muted, #94a3b8);
                    text-transform: uppercase;
                    letter-spacing: 0.03em;
                }
                .ct-stat-value {
                    font-size: 1.55rem;
                    font-weight: 800;
                    color: var(--text-heading, #ffffff);
                }

                /* Empty State */
                .ct-empty-card {
                    background: var(--bg-card, #0f172a);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 24px;
                    padding: 4.5rem 2rem;
                    text-align: center;
                    max-width: 680px;
                    margin: 2rem auto;
                    box-shadow: 0 10px 30px rgba(0,0,0,0.2);
                }
                .ct-empty-icon-box {
                    width: 76px;
                    height: 76px;
                    background: rgba(2, 132, 199, 0.12);
                    border: 1px solid rgba(2, 132, 199, 0.25);
                    border-radius: 20px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin: 0 auto 1.5rem auto;
                }
                .ct-empty-title {
                    font-size: 1.45rem;
                    font-weight: 800;
                    color: var(--text-heading, #ffffff);
                    margin: 0 0 0.65rem 0;
                }
                .ct-empty-desc {
                    color: var(--text-muted, #94a3b8);
                    font-size: 0.95rem;
                    line-height: 1.6;
                    max-width: 520px;
                    margin: 0 auto 2rem auto;
                }
                .ct-empty-actions {
                    display: flex;
                    justify-content: center;
                    gap: 1rem;
                    flex-wrap: wrap;
                }

                /* Loading Box */
                .ct-loading-box {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    padding: 5rem;
                    gap: 1rem;
                }
                .ct-spinner {
                    width: 42px;
                    height: 42px;
                    border: 3.5px solid rgba(56, 189, 248, 0.2);
                    border-top-color: #0284c7;
                    border-radius: 50%;
                    animation: ctSpin 0.9s linear infinite;
                }
                @keyframes ctSpin {
                    to { transform: rotate(360deg); }
                }
                .spin {
                    animation: ctSpin 0.9s linear infinite;
                }

                /* Grid de Modelos */
                .ct-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
                    gap: 1.5rem;
                }
                .ct-card {
                    background: var(--bg-card, #0f172a);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 20px;
                    padding: 1.6rem;
                    cursor: pointer;
                    display: flex;
                    flex-direction: column;
                    transition: all 0.25s ease;
                }
                .ct-card:hover {
                    border-color: rgba(56, 189, 248, 0.4);
                    transform: translateY(-3px);
                    box-shadow: 0 12px 28px rgba(0,0,0,0.3);
                }
                .ct-card-top {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    margin-bottom: 1.15rem;
                }
                .ct-card-icon-box {
                    width: 44px;
                    height: 44px;
                    border-radius: 12px;
                    background: rgba(2, 132, 199, 0.12);
                    border: 1px solid rgba(2, 132, 199, 0.25);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .ct-card-badges {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                }
                .ct-badge-status {
                    font-size: 0.68rem;
                    font-weight: 800;
                    padding: 0.25rem 0.6rem;
                    border-radius: 999px;
                    letter-spacing: 0.04em;
                }
                .ct-badge-status.active {
                    background: rgba(16, 185, 129, 0.15);
                    color: #10b981;
                    border: 1px solid rgba(16, 185, 129, 0.3);
                }
                .ct-badge-status.inactive {
                    background: rgba(148, 163, 184, 0.15);
                    color: #94a3b8;
                    border: 1px solid rgba(148, 163, 184, 0.3);
                }
                .ct-badge-version {
                    font-size: 0.68rem;
                    font-weight: 800;
                    padding: 0.25rem 0.55rem;
                    background: var(--bg-secondary, #f1f5f9);
                    color: var(--text-muted, #64748b);
                    border-radius: 8px;
                }
                .ct-card-title {
                    font-size: 1.15rem;
                    font-weight: 800;
                    color: var(--text-heading, #ffffff);
                    margin: 0 0 0.35rem 0;
                    letter-spacing: -0.01em;
                }
                .ct-card-slug {
                    font-size: 0.75rem;
                    font-family: monospace;
                    color: #38bdf8;
                    background: rgba(56, 189, 248, 0.08);
                    padding: 0.2rem 0.5rem;
                    border-radius: 6px;
                    align-self: flex-start;
                    margin-bottom: 0.85rem;
                }
                .ct-card-snippet {
                    font-size: 0.84rem;
                    color: var(--text-muted, #94a3b8);
                    line-height: 1.5;
                    margin: 0 0 1.35rem 0;
                    flex: 1;
                }
                .ct-card-footer {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    border-top: 1px solid var(--border-light, #1e293b);
                    padding-top: 1rem;
                }
                .ct-card-date {
                    font-size: 0.75rem;
                    color: var(--text-muted, #94a3b8);
                }
                .ct-card-actions {
                    display: flex;
                    gap: 0.5rem;
                }
                .ct-btn-icon {
                    width: 34px;
                    height: 34px;
                    border-radius: 10px;
                    background: var(--bg-secondary, #f8fafc);
                    border: 1px solid var(--border-light, #e2e8f0);
                    color: var(--text-main, #0f172a);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .ct-btn-icon:hover {
                    background: #0284c7;
                    color: #ffffff;
                    border-color: #0284c7;
                }
                .ct-btn-icon.danger:hover {
                    background: #dc2626;
                    color: #ffffff;
                    border-color: #dc2626;
                }

                /* Studio de Edição */
                .ct-editor-studio {
                    display: flex;
                    flex-direction: column;
                    gap: 1.5rem;
                }
                .ct-studio-topbar {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    flex-wrap: wrap;
                    gap: 1rem;
                    background: var(--bg-card, #0f172a);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 20px;
                    padding: 1.25rem 1.6rem;
                }
                .ct-studio-topbar-left {
                    display: flex;
                    align-items: center;
                    gap: 1.25rem;
                }
                .ct-btn-back {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.4rem;
                    padding: 0.55rem 0.95rem;
                    border-radius: 10px;
                    background: var(--bg-secondary, #f8fafc);
                    border: 1px solid var(--border-light, #e2e8f0);
                    color: var(--text-main, #0f172a);
                    font-size: 0.82rem;
                    font-weight: 700;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .ct-btn-back:hover {
                    background: var(--primary-soft, #e0f2fe);
                    color: var(--primary, #0f4c81);
                }
                .ct-studio-title {
                    font-size: 1.35rem;
                    font-weight: 800;
                    color: var(--text-heading, #ffffff);
                    margin: 0;
                }
                .ct-studio-subtitle {
                    font-size: 0.82rem;
                    color: var(--text-muted, #94a3b8);
                    margin: 0.15rem 0 0 0;
                }
                .ct-studio-topbar-actions {
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                }

                /* Studio Grid */
                .ct-studio-grid {
                    display: grid;
                    grid-template-columns: 1fr 380px;
                    gap: 1.75rem;
                    align-items: start;
                }
                .ct-studio-main {
                    display: flex;
                    flex-direction: column;
                    gap: 1.5rem;
                }
                .ct-panel-card {
                    background: var(--bg-card, #0f172a);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 20px;
                    padding: 1.6rem;
                }
                .ct-form-row {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 1.25rem;
                }
                .ct-form-group {
                    display: flex;
                    flex-direction: column;
                    gap: 0.4rem;
                }
                .ct-label {
                    font-size: 0.78rem;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0.04em;
                    color: var(--text-muted, #94a3b8);
                }
                .ct-label .req {
                    color: #f43f5e;
                }
                .ct-input {
                    padding: 0.75rem 0.95rem;
                    background: var(--bg-main, #0b1120);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 12px;
                    color: var(--text-main, #f8fafc);
                    font-size: 0.92rem;
                    outline: none;
                    transition: border-color 0.2s;
                }
                .ct-input:focus {
                    border-color: #0284c7;
                    box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.15);
                }
                .ct-hint {
                    font-size: 0.72rem;
                    color: var(--text-muted, #94a3b8);
                }
                .ct-form-switch-row {
                    margin-top: 1.15rem;
                    padding-top: 1rem;
                    border-top: 1px solid var(--border-light, #1e293b);
                }
                .ct-switch-label {
                    display: flex;
                    align-items: center;
                    gap: 0.65rem;
                    cursor: pointer;
                }
                .ct-switch-label input[type="checkbox"] {
                    accent-color: #0284c7;
                    width: 17px;
                    height: 17px;
                    cursor: pointer;
                }
                .ct-switch-text {
                    font-size: 0.85rem;
                    color: var(--text-main, #f8fafc);
                    font-weight: 600;
                }

                /* Editor Header & Tabs */
                .ct-editor-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    flex-wrap: wrap;
                    gap: 0.75rem;
                    margin-bottom: 1rem;
                }
                .ct-editor-header-left {
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                }
                .ct-badge-secure {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.35rem;
                    padding: 0.2rem 0.55rem;
                    background: rgba(16, 185, 129, 0.12);
                    color: #10b981;
                    border: 1px solid rgba(16, 185, 129, 0.25);
                    border-radius: 6px;
                    font-size: 0.7rem;
                    font-weight: 800;
                }
                .ct-editor-tabs {
                    display: flex;
                    background: var(--bg-main, #0b1120);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 10px;
                    padding: 0.2rem;
                }
                .ct-editor-tab {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.4rem;
                    padding: 0.45rem 0.85rem;
                    border-radius: 8px;
                    background: none;
                    border: none;
                    color: var(--text-muted, #94a3b8);
                    font-size: 0.8rem;
                    font-weight: 700;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .ct-editor-tab.active {
                    background: #0284c7;
                    color: #ffffff;
                }

                /* Toolbar */
                .ct-toolbar {
                    display: flex;
                    align-items: center;
                    gap: 0.35rem;
                    padding: 0.5rem 0.75rem;
                    background: var(--bg-main, #0b1120);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 10px;
                    margin-bottom: 0.75rem;
                    flex-wrap: wrap;
                }
                .ct-toolbar-btn {
                    padding: 0.35rem 0.6rem;
                    background: rgba(255,255,255,0.05);
                    border: 1px solid transparent;
                    border-radius: 6px;
                    color: var(--text-main, #f8fafc);
                    font-size: 0.78rem;
                    font-weight: 700;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 0.3rem;
                    transition: all 0.15s;
                }
                .ct-toolbar-btn:hover {
                    background: rgba(56, 189, 248, 0.15);
                    color: #38bdf8;
                    border-color: rgba(56, 189, 248, 0.3);
                }
                .ct-toolbar-btn.text {
                    font-size: 0.75rem;
                    color: #38bdf8;
                    margin-left: auto;
                }
                .ct-toolbar-sep {
                    width: 1px;
                    height: 18px;
                    background: var(--border-light, #1e293b);
                    margin: 0 0.35rem;
                }

                /* Textarea */
                .ct-textarea-wrapper {
                    position: relative;
                }
                .ct-textarea {
                    width: 100%;
                    padding: 1.25rem;
                    background: var(--bg-main, #0b1120);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 14px;
                    color: var(--text-main, #f8fafc);
                    font-family: 'Fira Code', 'Courier New', monospace;
                    font-size: 0.88rem;
                    line-height: 1.65;
                    outline: none;
                    resize: vertical;
                    min-height: 380px;
                    transition: border-color 0.2s;
                }
                .ct-textarea:focus {
                    border-color: #0284c7;
                    box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.15);
                }

                /* Preview Mock Box */
                .ct-preview-mock-box {
                    background: var(--bg-main, #0b1120);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 14px;
                    padding: 1.5rem;
                    min-height: 380px;
                    max-height: 520px;
                    overflow-y: auto;
                    font-size: 0.88rem;
                    line-height: 1.7;
                    color: var(--text-main, #f8fafc);
                }
                .ct-preview-markdown-content {
                    font-family: inherit;
                }
                .ct-preview-markdown-content strong {
                    color: #38bdf8;
                }

                .ct-editor-footer {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-top: 0.75rem;
                    font-size: 0.75rem;
                    color: var(--text-muted, #94a3b8);
                }

                /* Painel de Variáveis */
                .ct-variables-card {
                    background: var(--bg-card, #0f172a);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 20px;
                    padding: 1.5rem;
                    position: sticky;
                    top: 1.5rem;
                    max-height: calc(100vh - 3rem);
                    display: flex;
                    flex-direction: column;
                }
                .ct-variables-header {
                    margin-bottom: 1.15rem;
                }
                .ct-variables-title-group {
                    display: flex;
                    align-items: center;
                    gap: 0.65rem;
                    margin-bottom: 0.85rem;
                }
                .ct-variables-title {
                    font-size: 1.05rem;
                    font-weight: 800;
                    color: var(--text-heading, #ffffff);
                    margin: 0;
                }
                .ct-variables-subtitle {
                    font-size: 0.75rem;
                    color: var(--text-muted, #94a3b8);
                    margin: 0.15rem 0 0 0;
                }
                .ct-search-box {
                    position: relative;
                    display: flex;
                    align-items: center;
                }
                .ct-search-box svg {
                    position: absolute;
                    left: 0.75rem;
                }
                .ct-search-input {
                    width: 100%;
                    padding: 0.6rem 2rem 0.6rem 2.2rem;
                    background: var(--bg-main, #0b1120);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 10px;
                    font-size: 0.82rem;
                    color: var(--text-main, #f8fafc);
                    outline: none;
                }
                .ct-search-input:focus {
                    border-color: #0284c7;
                }
                .ct-search-clear {
                    position: absolute;
                    right: 0.6rem;
                    background: none;
                    border: none;
                    color: #94a3b8;
                    cursor: pointer;
                    padding: 0.2rem;
                }

                /* Lista de Variáveis */
                .ct-variables-list {
                    overflow-y: auto;
                    flex: 1;
                    padding-right: 0.35rem;
                    display: flex;
                    flex-direction: column;
                    gap: 1.25rem;
                }
                .ct-var-group-header {
                    display: flex;
                    align-items: center;
                    gap: 0.45rem;
                    font-size: 0.75rem;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0.04em;
                    color: var(--text-heading, #ffffff);
                    margin-bottom: 0.65rem;
                    padding-bottom: 0.35rem;
                    border-bottom: 1px solid var(--border-light, #1e293b);
                }
                .ct-var-items {
                    display: flex;
                    flex-direction: column;
                    gap: 0.55rem;
                }
                .ct-var-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 0.5rem;
                    padding: 0.65rem 0.75rem;
                    background: var(--bg-main, #0b1120);
                    border: 1px solid var(--border-light, #1e293b);
                    border-radius: 10px;
                    transition: border-color 0.2s;
                }
                .ct-var-row:hover {
                    border-color: rgba(56, 189, 248, 0.4);
                }
                .ct-var-info {
                    display: flex;
                    flex-direction: column;
                    gap: 0.15rem;
                    flex: 1;
                    min-width: 0;
                }
                .ct-var-tag {
                    font-size: 0.75rem;
                    font-family: monospace;
                    font-weight: 700;
                    color: #38bdf8;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .ct-var-label {
                    font-size: 0.75rem;
                    font-weight: 700;
                    color: var(--text-main, #f8fafc);
                }
                .ct-var-desc {
                    font-size: 0.68rem;
                    color: var(--text-muted, #94a3b8);
                }
                .ct-var-actions {
                    display: flex;
                    align-items: center;
                    gap: 0.35rem;
                }
                .ct-btn-var-insert {
                    padding: 0.3rem 0.6rem;
                    border-radius: 6px;
                    background: rgba(2, 132, 199, 0.15);
                    border: 1px solid rgba(2, 132, 199, 0.3);
                    color: #38bdf8;
                    font-size: 0.72rem;
                    font-weight: 700;
                    cursor: pointer;
                    transition: all 0.15s;
                }
                .ct-btn-var-insert:hover {
                    background: #0284c7;
                    color: #ffffff;
                }
                .ct-btn-var-copy {
                    width: 26px;
                    height: 26px;
                    border-radius: 6px;
                    background: rgba(255,255,255,0.05);
                    border: 1px solid var(--border-light, #1e293b);
                    color: var(--text-muted, #94a3b8);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    transition: all 0.15s;
                }
                .ct-btn-var-copy:hover {
                    background: rgba(255,255,255,0.15);
                    color: #ffffff;
                }
                .ct-variables-footer-note {
                    display: flex;
                    align-items: flex-start;
                    gap: 0.5rem;
                    margin-top: 1rem;
                    padding-top: 0.85rem;
                    border-top: 1px solid var(--border-light, #1e293b);
                    font-size: 0.72rem;
                    color: var(--text-muted, #94a3b8);
                    line-height: 1.45;
                }
                .ct-variables-footer-note code {
                    color: #38bdf8;
                    font-weight: 700;
                }

                /* Toast */
                .ct-toast {
                    position: fixed;
                    bottom: 2rem;
                    right: 2rem;
                    background: #0f172a;
                    border: 1px solid #10b981;
                    box-shadow: 0 10px 25px rgba(0,0,0,0.4);
                    color: #ffffff;
                    padding: 0.75rem 1.25rem;
                    border-radius: 12px;
                    display: flex;
                    align-items: center;
                    gap: 0.6rem;
                    font-size: 0.88rem;
                    font-weight: 600;
                    z-index: 10000;
                    animation: ctSlideUp 0.25s ease-out;
                }
                @keyframes ctSlideUp {
                    from { transform: translateY(20px); opacity: 0; }
                    to { transform: translateY(0); opacity: 1; }
                }

                /* Preview Modal A4 */
                .ct-preview-overlay {
                    position: fixed;
                    inset: 0;
                    z-index: 9999;
                    background: rgba(11, 17, 32, 0.95);
                    backdrop-filter: blur(12px);
                    display: flex;
                    flex-direction: column;
                }
                .ct-preview-topbar {
                    padding: 1rem 2rem;
                    background: #0f172a;
                    border-bottom: 1px solid #1e293b;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                }
                .ct-preview-scroll-area {
                    flex: 1;
                    overflow-y: auto;
                    padding: 3rem 1rem;
                    display: flex;
                    justify-content: center;
                }
                .ct-a4-sheet {
                    width: 210mm;
                    min-height: 297mm;
                    background: #ffffff;
                    padding: 25mm 22mm;
                    color: #0f172a;
                    box-shadow: 0 25px 60px rgba(0,0,0,0.5);
                    font-family: 'Times New Roman', Times, serif;
                    font-size: 11pt;
                    line-height: 1.6;
                    border-radius: 4px;
                    display: flex;
                    flex-direction: column;
                    justify-content: space-between;
                }
                .ct-a4-header {
                    text-align: center;
                    margin-bottom: 1.5rem;
                }
                .ct-a4-logo {
                    max-width: 140px;
                    max-height: 70px;
                    object-fit: contain;
                    margin: 0 auto 0.75rem auto;
                    display: block;
                }
                .ct-a4-logo-placeholder {
                    width: 50px;
                    height: 50px;
                    background: #0284c7;
                    color: #ffffff;
                    border-radius: 10px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin: 0 auto 0.75rem auto;
                }
                .ct-a4-inst-title {
                    font-size: 15pt;
                    font-weight: 800;
                    margin: 0 0 0.2rem 0;
                    color: #0f172a;
                    text-transform: uppercase;
                    letter-spacing: 0.03em;
                }
                .ct-a4-inst-nuit {
                    font-size: 9pt;
                    color: #475569;
                    margin: 0 0 0.85rem 0;
                }
                .ct-a4-doc-title {
                    font-size: 13pt;
                    font-weight: 700;
                    color: #1e293b;
                    margin: 0;
                    padding-top: 0.5rem;
                    border-top: 1.5px solid #0f172a;
                    text-transform: uppercase;
                }
                .ct-a4-meta-row {
                    display: flex;
                    justify-content: space-between;
                    font-size: 9pt;
                    color: #475569;
                    padding: 0.5rem 0;
                    border-bottom: 1px solid #cbd5e1;
                    margin-bottom: 1.5rem;
                }
                .ct-a4-body {
                    flex: 1;
                    text-align: justify;
                    white-space: pre-line;
                    font-size: 10.5pt;
                    line-height: 1.65;
                }
                .ct-a4-signatures {
                    margin-top: 4rem;
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 3rem;
                    text-align: center;
                }
                .ct-a4-sig-line {
                    border-top: 1px solid #0f172a;
                    margin-bottom: 0.5rem;
                }
                .ct-a4-sig-title {
                    font-weight: 700;
                    font-size: 9.5pt;
                    margin: 0;
                }
                .ct-a4-sig-desc {
                    font-size: 8.5pt;
                    color: #475569;
                    margin: 0.15rem 0 0 0;
                }

                /* Responsividade */
                @media (max-width: 1024px) {
                    .ct-studio-grid {
                        grid-template-columns: 1fr;
                    }
                    .ct-stats-row {
                        grid-template-columns: repeat(2, 1fr);
                    }
                }
                @media (max-width: 640px) {
                    .ct-page-wrapper {
                        padding: 1rem;
                    }
                    .ct-form-row {
                        grid-template-columns: 1fr;
                    }
                    .ct-stats-row {
                        grid-template-columns: 1fr;
                    }
                    .ct-header {
                        flex-direction: column;
                    }
                    .ct-studio-topbar {
                        flex-direction: column;
                        align-items: stretch;
                    }
                    .ct-studio-topbar-actions {
                        flex-direction: column;
                    }
                }
            `}</style>
        </Layout>
    );
};

export default ContractTemplateManager;
