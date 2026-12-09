import React, { useState } from 'react';
import {
    Image,
    View,
    Text,
    StyleSheet,
    KeyboardAvoidingView,
    Platform,
    TouchableOpacity,
} from 'react-native';
import { Mail, Lock, AlertCircle, ShieldCheck, ArrowLeft } from 'lucide-react-native';
import { useAuth } from '../../context/AuthContext';
import PremiumInput from '../../components/PremiumInput';
import PremiumButton from '../../components/PremiumButton';
import { useTheme } from '../../theme/ThemeContext';
import { spacing, typography, borderRadius } from '../../theme/typography';
import { PRIVACY_POLICY_URL, TERMS_URL, openLegalUrl } from '../../constants/legal';

const BRAND_ICON = require('../../../assets/icon.png');

export default function LoginScreen({ navigation }) {
    const { login } = useAuth();
    const { colors } = useTheme();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');

    const handleLogin = async () => {
        setErrorMsg('');
        if (!email || !password) {
            setErrorMsg('Por favor, preencha todos os campos.');
            return;
        }

        setLoading(true);
        const result = await login(email, password);
        setLoading(false);

        if (!result.success) {
            setErrorMsg(result.message || 'Falha ao iniciar sessão.');
        }
    };

    return (
        <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={[styles.container, { backgroundColor: colors.background }]}
        >
            <View style={styles.content}>
                {navigation?.canGoBack?.() && (
                    <TouchableOpacity
                        style={[styles.backLink, { backgroundColor: colors.surface, borderColor: colors.border }]}
                        onPress={() => navigation.goBack()}
                        activeOpacity={0.75}
                    >
                        <ArrowLeft size={16} color={colors.text.primary} />
                        <Text style={[styles.backLinkText, { color: colors.text.primary }]}>Voltar</Text>
                    </TouchableOpacity>
                )}

                <View style={styles.inner}>
                    <View style={styles.header}>
                        <View style={[styles.logoFrame, { borderColor: colors.border, shadowColor: colors.shadow }]}>
                            <Image source={BRAND_ICON} style={styles.logoImage} resizeMode="contain" accessibilityLabel="TaquiMola" />
                        </View>
                        <Text style={[styles.subtitle, { color: colors.text.secondary }]}>O crédito que acompanha os seus planos.</Text>

                        <View style={styles.featuresContainer}>
                            <View style={[styles.featurePill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                <Text style={[styles.featurePillDot, { color: colors.primary }]}>•</Text>
                                <Text style={[styles.featurePillText, { color: colors.text.primary }]}>Gestão de clientes</Text>
                            </View>
                            <View style={[styles.featurePill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                <Text style={[styles.featurePillDot, { color: colors.primary }]}>•</Text>
                                <Text style={[styles.featurePillText, { color: colors.text.primary }]}>Simulação de créditos</Text>
                            </View>
                            <View style={[styles.featurePill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                <Text style={[styles.featurePillDot, { color: colors.primary }]}>•</Text>
                                <Text style={[styles.featurePillText, { color: colors.text.primary }]}>Gestão de pagamentos e cobranças</Text>
                            </View>
                        </View>
                    </View>

                    <View style={[styles.form, { backgroundColor: colors.surface, shadowColor: colors.shadow }]}>
                        {errorMsg ? (
                            <View style={[styles.errorContainer, { backgroundColor: `${colors.status.error}15`, borderColor: colors.status.error }]}>
                                <AlertCircle color={colors.status.error} size={18} />
                                <Text style={[styles.errorText, { color: colors.status.error }]}>{errorMsg}</Text>
                            </View>
                        ) : null}

                        <PremiumInput
                            label="Email ou Telefone"
                            placeholder="seu@email.com ou 84..."
                            value={email}
                            onChangeText={setEmail}
                            keyboardType="default"
                            autoCapitalize="none"
                            autoComplete="email"
                            icon={Mail}
                            containerStyle={styles.inputCompact}
                            inputContainerStyle={styles.inputBoxCompact}
                        />

                        <PremiumInput
                            label="Senha"
                            placeholder="Sua senha"
                            value={password}
                            onChangeText={setPassword}
                            autoComplete="password"
                            isPassword={true}
                            icon={Lock}
                            containerStyle={styles.inputCompact}
                            inputContainerStyle={styles.inputBoxCompact}
                        />

                        <View style={styles.buttonContainer}>
                            <PremiumButton
                                title="Entrar"
                                onPress={handleLogin}
                                loading={loading}
                            />
                        </View>

                        <TouchableOpacity
                            style={styles.linkButton}
                            onPress={() => navigation.navigate('Register')}
                        >
                            <Text style={[styles.linkText, { color: colors.text.secondary }]}>
                                Não tem conta? <Text style={[styles.linkTextBold, { color: colors.primary }]}>Registre-se</Text>
                            </Text>
                        </TouchableOpacity>

                        <View style={[styles.securityNoticeCard, { backgroundColor: colors.surfaceBlue || '#F8FAFC', borderColor: colors.border }]}>
                            <ShieldCheck color={colors.primary} size={16} style={{ marginTop: 1, marginRight: 8 }} />
                            <Text style={[styles.securityNoticeText, { color: colors.text.secondary }]}>
                                <Text style={{ fontWeight: 'bold', color: colors.text.primary }}>Acesso oficial e seguro.</Text> Por segurança, evite iniciar sessão em dispositivos desconhecidos.
                            </Text>
                        </View>

                        <View style={styles.legalLinksRow}>
                            <TouchableOpacity onPress={() => openLegalUrl(PRIVACY_POLICY_URL)} activeOpacity={0.7}>
                                <Text style={[styles.legalLinkText, { color: colors.text.secondary }]}>Política de Privacidade</Text>
                            </TouchableOpacity>
                            <Text style={[styles.legalSeparator, { color: colors.text.secondary }]}>•</Text>
                            <TouchableOpacity onPress={() => openLegalUrl(TERMS_URL)} activeOpacity={0.7}>
                                <Text style={[styles.legalLinkText, { color: colors.text.secondary }]}>Termos e Condições</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </View>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    content: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.md,
    },
    inner: {
        width: '100%',
        maxWidth: 420,
    },
    backLink: {
        position: 'absolute',
        top: spacing.md,
        left: spacing.lg,
        zIndex: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: borderRadius.round,
        borderWidth: 1,
    },
    backLinkText: {
        fontSize: typography.size.xs,
        fontWeight: '700',
    },
    header: {
        alignItems: 'center',
        marginBottom: spacing.md,
    },
    logoFrame: {
        width: 160,
        height: 64,
        borderRadius: 18,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
        marginBottom: 8,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 10,
        elevation: 2,
    },
    logoImage: {
        width: 146,
        height: 146,
    },
    subtitle: {
        fontFamily: typography.family.regular,
        fontSize: typography.size.sm,
        textAlign: 'center',
    },
    featuresContainer: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 6,
        marginTop: 10,
        paddingHorizontal: spacing.xs,
    },
    featurePill: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: borderRadius.round,
        borderWidth: 1,
    },
    featurePillDot: {
        fontSize: 12,
        marginRight: 4,
        lineHeight: 12,
        fontWeight: 'bold',
    },
    featurePillText: {
        fontFamily: typography.family.medium,
        fontSize: 11,
        fontWeight: '600',
    },
    form: {
        width: '100%',
        paddingHorizontal: 20,
        paddingVertical: 18,
        borderRadius: borderRadius.xl,
        elevation: 6,
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.08,
        shadowRadius: 24,
        borderWidth: 1,
        borderColor: '#f1f5f9',
    },
    inputCompact: {
        marginVertical: 4,
    },
    inputBoxCompact: {
        height: 48,
    },
    buttonContainer: {
        marginTop: spacing.sm,
    },
    linkButton: {
        marginTop: spacing.sm,
        alignItems: 'center',
    },
    linkText: {
        fontFamily: typography.family.regular,
        fontSize: typography.size.sm,
    },
    linkTextBold: {
        fontFamily: typography.family.bold,
    },
    errorContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 10,
        borderRadius: borderRadius.md,
        borderWidth: 1,
        marginBottom: 8,
    },
    errorText: {
        fontFamily: typography.family.medium,
        fontSize: typography.size.xs,
        marginLeft: spacing.sm,
        flex: 1,
    },
    securityNoticeCard: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        padding: 10,
        borderRadius: borderRadius.lg,
        borderWidth: 1,
        marginTop: spacing.md,
    },
    securityNoticeText: {
        fontFamily: typography.family.regular,
        fontSize: 11,
        lineHeight: 15,
        flex: 1,
    },
    legalLinksRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 10,
        gap: 6,
    },
    legalLinkText: {
        fontFamily: typography.family.regular,
        fontSize: 11,
        textDecorationLine: 'underline',
    },
    legalSeparator: {
        fontSize: 11,
    },
});
