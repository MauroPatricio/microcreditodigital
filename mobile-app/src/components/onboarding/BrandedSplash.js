import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../theme/ThemeContext';

const BRAND_ICON = require('../../../assets/icon.png');

/**
 * Splash Screen institucional apresentado durante o carregamento inicial
 * dos estados de autenticação e onboarding.
 */
export default function BrandedSplash() {
    const { isDarkMode, colors } = useTheme();

    const gradientColors = isDarkMode
        ? ['#0B1120', '#152138']
        : ['#F0F5FA', '#DBEAFE'];

    return (
        <LinearGradient colors={gradientColors} style={styles.container}>
            <View style={[styles.logoFrame, { backgroundColor: colors.surface, shadowColor: colors.shadow }]}>
                <Image source={BRAND_ICON} style={styles.logo} resizeMode="contain" />
            </View>
            <Text style={[styles.brandName, { color: colors.primary }]}>TaquiMola</Text>
            <Text style={[styles.brandSubtitle, { color: colors.text.secondary }]}>
                Microcrédito Digital
            </Text>
            <ActivityIndicator size="large" color={colors.primary} style={styles.loader} />
        </LinearGradient>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
    },
    logoFrame: {
        width: 96,
        height: 96,
        borderRadius: 28,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 18,
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.16,
        shadowRadius: 24,
        elevation: 6,
    },
    logo: {
        width: 68,
        height: 68,
        borderRadius: 16,
    },
    brandName: {
        fontSize: 30,
        fontWeight: '800',
        letterSpacing: -0.5,
    },
    brandSubtitle: {
        fontSize: 14,
        fontWeight: '600',
        marginTop: 4,
    },
    loader: {
        marginTop: 28,
    },
});
