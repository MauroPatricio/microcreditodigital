import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
    Circle,
    Defs,
    G,
    LinearGradient as SvgGradient,
    Path,
    Rect,
    Stop,
} from 'react-native-svg';
import {
    CalendarCheck,
    CheckCircle2,
    FileCheck2,
    Lock,
    ShieldCheck,
    Smartphone,
    TrendingUp,
    Zap,
} from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeContext';

const BRAND_ICON = require('../../../assets/icon.png');

export default function OnboardingIllustration({ slideId, accentColors, size = 240 }) {
    const { isDarkMode, colors } = useTheme();
    const cardBg = isDarkMode ? '#152138' : '#FFFFFF';
    const softPanel = isDarkMode ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.92)';
    const mutedText = isDarkMode ? '#CBD5E1' : '#475569';
    const primaryHex = colors.primary;

    return (
        <View style={[styles.wrapper, { width: size, height: size * 0.86 }]}>
            <LinearGradient
                colors={accentColors || [colors.primaryDark, colors.primary]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.backdrop}
            >
                {/* Decorative SVG background geometry */}
                <Svg
                    width="100%"
                    height="100%"
                    viewBox="0 0 260 220"
                    style={StyleSheet.absoluteFillObject}
                >
                    <Defs>
                        <SvgGradient id="glowOrb" x1="0" y1="0" x2="1" y2="1">
                            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.28" />
                            <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.02" />
                        </SvgGradient>
                    </Defs>
                    <Circle cx="215" cy="40" r="56" fill="url(#glowOrb)" />
                    <Circle cx="42" cy="182" r="44" fill="url(#glowOrb)" />
                    <Path
                        d="M 10 155 Q 80 115 150 148 T 255 120"
                        stroke="rgba(255,255,255,0.18)"
                        strokeWidth="2"
                        fill="none"
                    />
                </Svg>

                {slideId === 'welcome' && (
                    <View style={styles.scene}>
                        <View style={[styles.brandCard, { backgroundColor: softPanel }]}>
                            <View style={styles.brandRow}>
                                <Image source={BRAND_ICON} style={styles.brandIcon} resizeMode="contain" />
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.brandTitle, { color: isDarkMode ? '#F8FAFC' : '#0F172A' }]}>
                                        TaquiMola
                                    </Text>
                                    <Text style={[styles.brandTag, { color: mutedText }]}>
                                        Microcrédito Digital
                                    </Text>
                                </View>
                                <View style={[styles.pillBadge, { backgroundColor: '#10B98120' }]}>
                                    <Zap size={14} color="#10B981" />
                                </View>
                            </View>

                            <View style={[styles.divider, { backgroundColor: isDarkMode ? '#1E293B' : '#E2E8F0' }]} />

                            <View style={styles.metricRow}>
                                <View>
                                    <Text style={[styles.metricLabel, { color: mutedText }]}>Crédito disponível</Text>
                                    <Text style={[styles.metricValue, { color: primaryHex }]}>Até 150.000 MT</Text>
                                </View>
                                <View style={[styles.statusChip, { backgroundColor: '#10B981' }]}>
                                    <Text style={styles.statusChipText}>Online</Text>
                                </View>
                            </View>
                        </View>
                    </View>
                )}

                {slideId === 'request_credit' && (
                    <View style={styles.scene}>
                        <View style={[styles.phoneMock, { backgroundColor: cardBg }]}>
                            <View style={styles.phoneHeader}>
                                <Smartphone size={16} color={primaryHex} />
                                <Text style={[styles.phoneHeaderText, { color: isDarkMode ? '#F8FAFC' : '#0F172A' }]}>
                                    Simulador Rápido
                                </Text>
                            </View>
                            <View style={[styles.amountBox, { backgroundColor: isDarkMode ? '#0F172A' : '#EFF6FF' }]}>
                                <Text style={[styles.amountCaption, { color: mutedText }]}>Montante</Text>
                                <Text style={[styles.amountNumber, { color: primaryHex }]}>25.000 MT</Text>
                            </View>
                            <View style={styles.sliderTrack}>
                                <View style={[styles.sliderFill, { backgroundColor: primaryHex }]} />
                            </View>
                            <View style={styles.phoneFooter}>
                                <Text style={[styles.phoneMeta, { color: mutedText }]}>12 meses</Text>
                                <View style={styles.checkMini}>
                                    <CheckCircle2 size={14} color="#10B981" />
                                    <Text style={styles.checkMiniText}>Aprovação ágil</Text>
                                </View>
                            </View>
                        </View>
                    </View>
                )}

                {slideId === 'track_payments' && (
                    <View style={styles.scene}>
                        <View style={[styles.brandCard, { backgroundColor: softPanel }]}>
                            <View style={styles.phoneHeader}>
                                <CalendarCheck size={17} color="#10B981" />
                                <Text style={[styles.phoneHeaderText, { color: isDarkMode ? '#F8FAFC' : '#0F172A' }]}>
                                    Cronograma de Prestações
                                </Text>
                            </View>

                            {[
                                { label: '1ª Prestação • Paga', amount: '2.450 MT', done: true },
                                { label: '2ª Prestação • Paga', amount: '2.450 MT', done: true },
                                { label: '3ª Prestação • Em dia', amount: '2.450 MT', done: false },
                            ].map((item, idx) => (
                                <View
                                    key={idx}
                                    style={[
                                        styles.installmentRow,
                                        {
                                            backgroundColor: isDarkMode ? 'rgba(30,41,59,0.75)' : '#F8FAFC',
                                            borderColor: isDarkMode ? '#334155' : '#E2E8F0',
                                        },
                                    ]}
                                >
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                        {item.done ? (
                                            <CheckCircle2 size={14} color="#10B981" />
                                        ) : (
                                            <TrendingUp size={14} color={primaryHex} />
                                        )}
                                        <Text style={[styles.installmentLabel, { color: isDarkMode ? '#E2E8F0' : '#1E293B' }]}>
                                            {item.label}
                                        </Text>
                                    </View>
                                    <Text style={[styles.installmentAmount, { color: item.done ? '#10B981' : primaryHex }]}>
                                        {item.amount}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    </View>
                )}

                {slideId === 'security' && (
                    <View style={styles.scene}>
                        <View style={styles.shieldCluster}>
                            <Svg width={116} height={116} viewBox="0 0 120 120">
                                <G>
                                    <Circle cx="60" cy="60" r="54" fill="rgba(255,255,255,0.16)" />
                                    <Circle cx="60" cy="60" r="42" fill="rgba(255,255,255,0.22)" />
                                    <Rect x="24" y="24" width="72" height="72" rx="36" fill="#FFFFFF" />
                                </G>
                            </Svg>
                            <View style={styles.shieldCenterIcon}>
                                <ShieldCheck size={42} color="#1D4ED8" strokeWidth={2.2} />
                            </View>
                        </View>

                        <View style={[styles.securityPillsRow]}>
                            <View style={[styles.securityMiniPill, { backgroundColor: softPanel }]}>
                                <Lock size={13} color="#059669" />
                                <Text style={[styles.securityMiniText, { color: isDarkMode ? '#F8FAFC' : '#0F172A' }]}>
                                    Dados Encriptados
                                </Text>
                            </View>
                            <View style={[styles.securityMiniPill, { backgroundColor: softPanel }]}>
                                <FileCheck2 size={13} color="#D97706" />
                                <Text style={[styles.securityMiniText, { color: isDarkMode ? '#F8FAFC' : '#0F172A' }]}>
                                    Contrato Claro
                                </Text>
                            </View>
                        </View>
                    </View>
                )}
            </LinearGradient>
        </View>
    );
}

const styles = StyleSheet.create({
    wrapper: {
        borderRadius: 28,
        overflow: 'hidden',
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: 0.16,
        shadowRadius: 24,
        elevation: 8,
        alignSelf: 'center',
    },
    backdrop: {
        flex: 1,
        padding: 18,
        justifyContent: 'center',
        alignItems: 'center',
    },
    scene: {
        width: '100%',
        alignItems: 'center',
        justifyContent: 'center',
    },
    brandCard: {
        width: '100%',
        borderRadius: 20,
        padding: 16,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.12,
        shadowRadius: 16,
        elevation: 4,
    },
    brandRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    brandIcon: {
        width: 40,
        height: 40,
        borderRadius: 12,
    },
    brandTitle: {
        fontSize: 16,
        fontWeight: '800',
    },
    brandTag: {
        fontSize: 12,
        fontWeight: '500',
    },
    pillBadge: {
        width: 30,
        height: 30,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
    },
    divider: {
        height: 1,
        marginVertical: 12,
    },
    metricRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    metricLabel: {
        fontSize: 11,
        fontWeight: '600',
    },
    metricValue: {
        fontSize: 16,
        fontWeight: '800',
        marginTop: 2,
    },
    statusChip: {
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 999,
    },
    statusChipText: {
        color: '#FFFFFF',
        fontSize: 11,
        fontWeight: '700',
    },
    phoneMock: {
        width: '92%',
        borderRadius: 20,
        padding: 14,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.15,
        shadowRadius: 14,
        elevation: 5,
    },
    phoneHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 10,
    },
    phoneHeaderText: {
        fontSize: 13,
        fontWeight: '700',
    },
    amountBox: {
        borderRadius: 12,
        paddingVertical: 10,
        paddingHorizontal: 12,
        marginBottom: 10,
    },
    amountCaption: {
        fontSize: 11,
        fontWeight: '600',
    },
    amountNumber: {
        fontSize: 20,
        fontWeight: '800',
        marginTop: 2,
    },
    sliderTrack: {
        height: 6,
        borderRadius: 3,
        backgroundColor: '#CBD5E1',
        overflow: 'hidden',
        marginBottom: 10,
    },
    sliderFill: {
        width: '68%',
        height: '100%',
        borderRadius: 3,
    },
    phoneFooter: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    phoneMeta: {
        fontSize: 11,
        fontWeight: '600',
    },
    checkMini: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    checkMiniText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#10B981',
    },
    installmentRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 10,
        borderWidth: 1,
        marginTop: 6,
    },
    installmentLabel: {
        fontSize: 11,
        fontWeight: '600',
    },
    installmentAmount: {
        fontSize: 11,
        fontWeight: '800',
    },
    shieldCluster: {
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 14,
    },
    shieldCenterIcon: {
        position: 'absolute',
        alignItems: 'center',
        justifyContent: 'center',
    },
    securityPillsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 8,
    },
    securityMiniPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
    },
    securityMiniText: {
        fontSize: 11,
        fontWeight: '700',
    },
});
