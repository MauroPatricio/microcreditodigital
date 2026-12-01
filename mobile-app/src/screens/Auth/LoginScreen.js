import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    TouchableOpacity,
} from 'react-native';
import { Mail, Lock, AlertCircle, ShieldCheck, ArrowLeft } from 'lucide-react-native';
import { useAuth } from '../../context/AuthContext';
import PremiumInput from '../../components/PremiumInput';
import PremiumButton from '../../components/PremiumButton';
import { useTheme } from '../../theme/ThemeContext';
import { spacing, typography, borderRadius } from '../../theme/typography';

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
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={[styles.container, { backgroundColor: colors.background }]}
        >
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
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
                <View style={styles.header}>
                    <Text style={styles.logo}>💰</Text>
                    <Text style={[styles.title, { color: colors.primary,  fontWeight: 'bold'  }]}>TaquiMola</Text>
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
                            <AlertCircle color={colors.status.error} size={20} />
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
                    />

                    <PremiumInput
                        label="Senha"
                        placeholder="Sua senha"
                        value={password}
                        onChangeText={setPassword}
                        autoComplete="password"
                        isPassword={true}
                        icon={Lock}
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
                        <ShieldCheck color={colors.primary} size={18} style={{ marginTop: 2, marginRight: 8 }} />
                        <Text style={[styles.securityNoticeText, { color: colors.text.secondary }]}>
                            <Text style={{ fontWeight: 'bold', color: colors.text.primary }}>Acesso oficial e seguro.</Text> Por segurança, evite iniciar sessão em dispositivos desconhecidos.
                        </Text>
                    </View>
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    scrollContent: {
        flexGrow: 1,
        justifyContent: 'center',
        padding: spacing.lg,
    },
    backLink: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        marginBottom: spacing.md,
    },
    backLinkText: {
        fontSize: typography.size.xs,
        fontWeight: '700',
    },
    header: {
        alignItems: 'center',
        marginBottom: spacing.xl,
    },
    logo: {
        fontSize: 54,
        marginBottom: spacing.xs,
    },
    title: {
        fontFamily: typography.family.bold,
        fontSize: typography.size.xxxl,
        marginBottom: spacing.xs,
    },
    subtitle: {
        fontFamily: typography.family.regular,
        fontSize: typography.size.md,
    },
    featuresContainer: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 8,
        marginTop: spacing.md,
        paddingHorizontal: spacing.xs,
    },
    featurePill: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: borderRadius.round,
        borderWidth: 1,
    },
    featurePillDot: {
        fontSize: 14,
        marginRight: 6,
        lineHeight: 14,
        fontWeight: 'bold',
    },
    featurePillText: {
        fontFamily: typography.family.medium,
        fontSize: typography.size.xs,
        fontWeight: '600',
    },
    form: {
        padding: spacing.xl,
        borderRadius: borderRadius.xl,
        elevation: 6,
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.08,
        shadowRadius: 24,
        borderWidth: 1,
        borderColor: '#f1f5f9',
    },
    buttonContainer: {
        marginTop: spacing.lg,
    },
    linkButton: {
        marginTop: spacing.md,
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
        padding: spacing.md,
        borderRadius: borderRadius.md,
        borderWidth: 1,
        marginBottom: spacing.md,
    },
    errorText: {
        fontFamily: typography.family.medium,
        fontSize: typography.size.sm,
        marginLeft: spacing.sm,
        flex: 1,
    },
    securityNoticeCard: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        padding: spacing.md,
        borderRadius: borderRadius.lg,
        borderWidth: 1,
        marginTop: spacing.xl,
    },
    securityNoticeText: {
        fontFamily: typography.family.regular,
        fontSize: typography.size.xs,
        lineHeight: 18,
        flex: 1,
    },
});
