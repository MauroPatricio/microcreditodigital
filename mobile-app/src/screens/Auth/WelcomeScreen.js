import React from 'react';
import {
    Image,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CalendarCheck, Compass, ShieldCheck, Zap } from 'lucide-react-native';
import PremiumButton from '../../components/PremiumButton';
import { useTheme } from '../../theme/ThemeContext';
import { borderRadius, spacing, typography } from '../../theme/typography';

const BRAND_ICON = require('../../../assets/icon.png');

/**
 * Ecrã de Boas-Vindas (Welcome Screen) apresentado após concluir ou saltar o Onboarding,
 * oferecendo acesso direto a Iniciar Sessão, Criar Conta ou rever a apresentação.
 */
export default function WelcomeScreen({ navigation }) {
    const { isDarkMode, colors } = useTheme();

    const highlights = [
        {
            icon: Zap,
            title: 'Solicitação rápida',
            desc: 'Simule e peça crédito 100% digital em poucos minutos.',
            color: colors.primary,
        },
        {
            icon: CalendarCheck,
            title: 'Controlo de prestações',
            desc: 'Acompanhe datas de vencimento, juros e histórico.',
            color: colors.emerald,
        },
        {
            icon: ShieldCheck,
            title: 'Segurança e transparência',
            desc: 'Dados protegidos e condições claras antes de assinar.',
            color: colors.gold,
        },
    ];

    return (
        <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
            >
                <View style={styles.shell}>
                    <View style={styles.hero}>
                        <View
                            style={[
                                styles.logoFrame,
                                {
                                    backgroundColor: '#FFFFFF',
                                    borderColor: colors.border,
                                    shadowColor: colors.shadow,
                                },
                            ]}
                        >
                            <Image source={BRAND_ICON} style={styles.logo} resizeMode="contain" />
                        </View>

                        <Text style={[styles.brandName, { color: colors.primary }]}>
                            TaquiMola
                        </Text>
                        <Text style={[styles.tagline, { color: colors.text.primary }]}>
                            O seu crédito inteligente, simples e acessível.
                        </Text>
                        <Text style={[styles.subTagline, { color: colors.text.secondary }]}>
                            Microcrédito Digital para clientes e agentes em Moçambique.
                        </Text>
                    </View>

                    <View
                        style={[
                            styles.card,
                            {
                                backgroundColor: colors.surface,
                                borderColor: colors.border,
                                shadowColor: colors.shadow,
                            },
                        ]}
                    >
                        {highlights.map((item, idx) => {
                            const Icon = item.icon;
                            return (
                                <View
                                    key={item.title}
                                    style={[
                                        styles.featureRow,
                                        idx < highlights.length - 1 && {
                                            borderBottomWidth: 1,
                                            borderBottomColor: colors.borderLight,
                                            paddingBottom: spacing.md,
                                        },
                                    ]}
                                >
                                    <View
                                        style={[
                                            styles.featureIconBox,
                                            {
                                                backgroundColor: isDarkMode
                                                    ? 'rgba(56, 189, 248, 0.12)'
                                                    : '#F1F7FD',
                                            },
                                        ]}
                                    >
                                        <Icon size={20} color={item.color} />
                                    </View>
                                    <View style={styles.featureBody}>
                                        <Text style={[styles.featureTitle, { color: colors.text.primary }]}>
                                            {item.title}
                                        </Text>
                                        <Text style={[styles.featureDesc, { color: colors.text.secondary }]}>
                                            {item.desc}
                                        </Text>
                                    </View>
                                </View>
                            );
                        })}
                    </View>

                    <View style={styles.actions}>
                        <PremiumButton
                            title="Iniciar Sessão"
                            onPress={() => navigation.navigate('Login')}
                        />
                        <PremiumButton
                            title="Criar Conta"
                            variant="outline"
                            onPress={() => navigation.navigate('Register')}
                        />
                    </View>

                    <TouchableOpacity
                        style={styles.replayLink}
                        onPress={() => navigation.navigate('OnboardingReplay', { mode: 'replay' })}
                        activeOpacity={0.75}
                    >
                        <Compass size={16} color={colors.primary} />
                        <Text style={[styles.replayText, { color: colors.primary }]}>
                            Rever apresentação do aplicativo
                        </Text>
                    </TouchableOpacity>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
    },
    scrollContent: {
        flexGrow: 1,
        justifyContent: 'center',
        padding: spacing.lg,
    },
    shell: {
        width: '100%',
        maxWidth: 460,
        alignSelf: 'center',
    },
    hero: {
        alignItems: 'center',
        marginBottom: spacing.xl,
    },
    logoFrame: {
        width: 176,
        height: 70,
        borderRadius: 20,
        borderWidth: 1,
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
        marginBottom: spacing.md,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.12,
        shadowRadius: 18,
        elevation: 4,
    },
    logo: {
        width: 160,
        height: 160,
    },
    brandName: {
        fontSize: typography.size.xxxl,
        fontWeight: '800',
        letterSpacing: -0.6,
        marginBottom: 6,
    },
    tagline: {
        fontSize: typography.size.lg,
        fontWeight: '700',
        textAlign: 'center',
        marginBottom: 6,
    },
    subTagline: {
        fontSize: typography.size.sm,
        textAlign: 'center',
        lineHeight: 20,
    },
    card: {
        borderRadius: borderRadius.xl,
        borderWidth: 1,
        padding: spacing.lg,
        gap: spacing.md,
        marginBottom: spacing.lg,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.08,
        shadowRadius: 18,
        elevation: 3,
    },
    featureRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
    },
    featureIconBox: {
        width: 42,
        height: 42,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
    },
    featureBody: {
        flex: 1,
    },
    featureTitle: {
        fontSize: typography.size.sm,
        fontWeight: '700',
        marginBottom: 2,
    },
    featureDesc: {
        fontSize: typography.size.xs,
        lineHeight: 17,
    },
    actions: {
        marginBottom: spacing.sm,
    },
    replayLink: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: spacing.sm,
    },
    replayText: {
        fontSize: typography.size.sm,
        fontWeight: '700',
    },
});
