import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    Animated,
    FlatList,
    Platform,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
    useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import PremiumButton from '../../components/PremiumButton';
import OnboardingIllustration from '../../components/onboarding/OnboardingIllustration';
import { ONBOARDING_SLIDES } from '../../components/onboarding/onboardingSlides';
import { useOnboarding } from '../../context/OnboardingContext';
import { useTheme } from '../../theme/ThemeContext';
import { borderRadius, spacing, typography } from '../../theme/typography';

/**
 * Módulo reutilizável de Onboarding (Mobile + PWA Web).
 * Suporta modo 'firstLaunch' (primeira abertura) e 'replay' (revisão a partir de Perfil/Welcome).
 */
export default function OnboardingScreen({ mode: modeProp, onComplete, navigation, route }) {
    const mode = route?.params?.mode || modeProp || 'firstLaunch';
    const isReplay = mode === 'replay';

    const { completeOnboarding } = useOnboarding();
    const { isDarkMode, colors } = useTheme();
    const { width: windowWidth, height: windowHeight } = useWindowDimensions();

    const [containerWidth, setContainerWidth] = useState(Math.min(windowWidth, 480));
    const [currentIndex, setCurrentIndex] = useState(0);
    const [submitting, setSubmitting] = useState(false);

    const flatListRef = useRef(null);
    const fadeAnim = useRef(new Animated.Value(1)).current;
    const dotWidths = useRef(
        ONBOARDING_SLIDES.map((_, idx) => new Animated.Value(idx === 0 ? 28 : 8))
    ).current;

    const totalSlides = ONBOARDING_SLIDES.length;
    const isLastSlide = currentIndex === totalSlides - 1;
    const illustrationSize = Math.min(Math.max(containerWidth * 0.68, 210), windowHeight < 680 ? 210 : 275);

    const finishFlow = useCallback(async () => {
        if (submitting) return;
        setSubmitting(true);
        try {
            if (typeof onComplete === 'function') {
                await onComplete();
            } else if (isReplay && navigation?.canGoBack?.()) {
                navigation.goBack();
            } else {
                await completeOnboarding();
            }
        } finally {
            setSubmitting(false);
        }
    }, [completeOnboarding, isReplay, navigation, onComplete, submitting]);

    const goToSlide = useCallback(
        (targetIndex) => {
            const clamped = Math.max(0, Math.min(totalSlides - 1, targetIndex));
            setCurrentIndex(clamped);

            if (flatListRef.current && containerWidth > 0) {
                try {
                    flatListRef.current.scrollToOffset({
                        offset: clamped * containerWidth,
                        animated: true,
                    });
                } catch {
                    // Fallback seguro caso o scroll ocorra antes da montagem
                }
            }
        },
        [containerWidth, totalSlides]
    );

    const handleNext = useCallback(() => {
        if (isLastSlide) {
            finishFlow();
        } else {
            goToSlide(currentIndex + 1);
        }
    }, [currentIndex, finishFlow, goToSlide, isLastSlide]);

    const handleBack = useCallback(() => {
        if (currentIndex > 0) {
            goToSlide(currentIndex - 1);
        }
    }, [currentIndex, goToSlide]);

    // Animação leve dos indicadores e transição suave de conteúdo
    useEffect(() => {
        dotWidths.forEach((anim, idx) => {
            Animated.timing(anim, {
                toValue: idx === currentIndex ? 28 : 8,
                duration: 220,
                useNativeDriver: false,
            }).start();
        });

        fadeAnim.setValue(0.86);
        Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 220,
            useNativeDriver: true,
        }).start();
    }, [currentIndex, dotWidths, fadeAnim]);

    // Navegação por teclado na PWA Web
    useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;

        const handleKeyDown = (event) => {
            if (event.key === 'ArrowRight') {
                event.preventDefault();
                handleNext();
            } else if (event.key === 'ArrowLeft') {
                event.preventDefault();
                handleBack();
            } else if (event.key === 'Escape') {
                event.preventDefault();
                finishFlow();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [finishFlow, handleBack, handleNext]);

    const handleContainerLayout = (event) => {
        const measured = event.nativeEvent.layout.width;
        if (measured > 0 && Math.abs(measured - containerWidth) > 1) {
            setContainerWidth(measured);
        }
    };

    const handleScrollEnd = (event) => {
        if (!containerWidth) return;
        const offsetX = event.nativeEvent.contentOffset.x;
        const index = Math.round(offsetX / containerWidth);
        if (index >= 0 && index < totalSlides && index !== currentIndex) {
            setCurrentIndex(index);
        }
    };

    const renderSlide = ({ item }) => {
        const accentColors = isDarkMode ? item.accentDark : item.accentLight;

        return (
            <View style={[styles.slide, { width: containerWidth }]}>
                <Animated.View style={[styles.slideInner, { opacity: fadeAnim }]}>
                    <View
                        style={[
                            styles.stepPill,
                            {
                                backgroundColor: isDarkMode ? 'rgba(56, 189, 248, 0.14)' : '#EFF6FF',
                                borderColor: colors.border,
                            },
                        ]}
                    >
                        <Text style={[styles.stepPillText, { color: colors.primary }]}>
                            {item.stepLabel}
                        </Text>
                    </View>

                    <View style={styles.illustrationContainer}>
                        <OnboardingIllustration
                            slideId={item.id}
                            accentColors={accentColors}
                            size={illustrationSize}
                        />
                    </View>

                    <Text style={[styles.title, { color: colors.text.primary }]}>
                        {item.title}
                    </Text>

                    <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
                        {item.subtitle}
                    </Text>

                    <View style={styles.highlightsRow}>
                        {item.highlights.map((label) => (
                            <View
                                key={label}
                                style={[
                                    styles.highlightChip,
                                    {
                                        backgroundColor: colors.surface,
                                        borderColor: colors.border,
                                    },
                                ]}
                            >
                                <Text style={[styles.highlightDot, { color: colors.primary }]}>•</Text>
                                <Text style={[styles.highlightText, { color: colors.text.primary }]}>
                                    {label}
                                </Text>
                            </View>
                        ))}
                    </View>
                </Animated.View>
            </View>
        );
    };

    return (
        <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
            <View style={styles.shell} onLayout={handleContainerLayout}>
                {/* Cabeçalho: Contador e Ação Saltar / Fechar */}
                <View style={styles.topBar}>
                    <View
                        style={[
                            styles.counterBadge,
                            {
                                backgroundColor: colors.surface,
                                borderColor: colors.border,
                            },
                        ]}
                    >
                        <Text style={[styles.counterText, { color: colors.text.secondary }]}>
                            {currentIndex + 1} / {totalSlides}
                        </Text>
                    </View>

                    {isReplay ? (
                        <TouchableOpacity
                            onPress={finishFlow}
                            style={[
                                styles.skipButton,
                                { backgroundColor: colors.surface, borderColor: colors.border },
                            ]}
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityLabel="Fechar apresentação"
                        >
                            <Text style={[styles.skipText, { color: colors.text.secondary }]}>
                                Fechar
                            </Text>
                            <X size={16} color={colors.text.secondary} />
                        </TouchableOpacity>
                    ) : !isLastSlide ? (
                        <TouchableOpacity
                            onPress={finishFlow}
                            style={[
                                styles.skipButton,
                                { backgroundColor: colors.surface, borderColor: colors.border },
                            ]}
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityLabel="Saltar apresentação"
                        >
                            <Text style={[styles.skipText, { color: colors.primary }]}>
                                Saltar
                            </Text>
                        </TouchableOpacity>
                    ) : (
                        <View style={styles.skipPlaceholder} />
                    )}
                </View>

                {/* Carrossel de Slides */}
                <View style={styles.carouselWrapper}>
                    <FlatList
                        ref={flatListRef}
                        data={ONBOARDING_SLIDES}
                        keyExtractor={(item) => item.id}
                        renderItem={renderSlide}
                        horizontal
                        pagingEnabled
                        showsHorizontalScrollIndicator={false}
                        bounces={false}
                        scrollEventThrottle={16}
                        onMomentumScrollEnd={handleScrollEnd}
                        getItemLayout={(_, index) => ({
                            length: containerWidth,
                            offset: containerWidth * index,
                            index,
                        })}
                        initialNumToRender={totalSlides}
                    />
                </View>

                {/* Paginação e Controlos */}
                <View style={styles.footer}>
                    <View style={styles.dotsRow}>
                        {ONBOARDING_SLIDES.map((slide, idx) => {
                            const active = idx === currentIndex;
                            return (
                                <TouchableOpacity
                                    key={slide.id}
                                    onPress={() => goToSlide(idx)}
                                    hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Ir para etapa ${idx + 1}`}
                                >
                                    <Animated.View
                                        style={[
                                            styles.dot,
                                            {
                                                width: dotWidths[idx],
                                                backgroundColor: active
                                                    ? colors.primary
                                                    : colors.border,
                                            },
                                        ]}
                                    />
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {isLastSlide ? (
                        <View style={styles.finalActionsRow}>
                            {currentIndex > 0 && (
                                <TouchableOpacity
                                    onPress={handleBack}
                                    style={[
                                        styles.backIconButton,
                                        {
                                            backgroundColor: colors.surface,
                                            borderColor: colors.border,
                                        },
                                    ]}
                                    activeOpacity={0.75}
                                    accessibilityRole="button"
                                    accessibilityLabel="Voltar etapa"
                                >
                                    <ChevronLeft size={22} color={colors.text.primary} />
                                </TouchableOpacity>
                            )}
                            <View style={{ flex: 1 }}>
                                <PremiumButton
                                    title={isReplay ? 'Concluir' : 'Começar'}
                                    onPress={finishFlow}
                                    loading={submitting}
                                    style={{ marginVertical: 0 }}
                                />
                            </View>
                        </View>
                    ) : (
                        <View style={styles.navActionsRow}>
                            {currentIndex > 0 ? (
                                <TouchableOpacity
                                    onPress={handleBack}
                                    style={[
                                        styles.secondaryNavBtn,
                                        {
                                            backgroundColor: colors.surface,
                                            borderColor: colors.border,
                                        },
                                    ]}
                                    activeOpacity={0.75}
                                    accessibilityRole="button"
                                    accessibilityLabel="Voltar"
                                >
                                    <ChevronLeft size={18} color={colors.text.primary} />
                                    <Text style={[styles.secondaryNavText, { color: colors.text.primary }]}>
                                        Voltar
                                    </Text>
                                </TouchableOpacity>
                            ) : (
                                <View style={styles.secondaryPlaceholder} />
                            )}

                            <TouchableOpacity
                                onPress={handleNext}
                                style={[
                                    styles.primaryNavBtn,
                                    { backgroundColor: colors.primary },
                                ]}
                                activeOpacity={0.85}
                                accessibilityRole="button"
                                accessibilityLabel="Avançar"
                            >
                                <Text style={[styles.primaryNavText, { color: '#FFFFFF' }]}>
                                    Avançar
                                </Text>
                                <ChevronRight size={18} color="#FFFFFF" />
                            </TouchableOpacity>
                        </View>
                    )}
                </View>
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
    },
    shell: {
        flex: 1,
        width: '100%',
        maxWidth: 480,
        alignSelf: 'center',
        paddingBottom: spacing.md,
    },
    topBar: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: spacing.lg,
        paddingTop: spacing.sm,
        paddingBottom: spacing.xs,
    },
    counterBadge: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: borderRadius.round,
        borderWidth: 1,
    },
    counterText: {
        fontSize: typography.size.xs,
        fontWeight: '700',
    },
    skipButton: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 14,
        paddingVertical: 7,
        borderRadius: borderRadius.round,
        borderWidth: 1,
    },
    skipText: {
        fontSize: typography.size.sm,
        fontWeight: '700',
    },
    skipPlaceholder: {
        height: 32,
        width: 72,
    },
    carouselWrapper: {
        flex: 1,
        justifyContent: 'center',
    },
    slide: {
        flex: 1,
        justifyContent: 'center',
        paddingHorizontal: spacing.lg,
    },
    slideInner: {
        alignItems: 'center',
    },
    stepPill: {
        paddingHorizontal: 12,
        paddingVertical: 5,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        marginBottom: spacing.md,
    },
    stepPillText: {
        fontSize: 12,
        fontWeight: '700',
        letterSpacing: 0.4,
        textTransform: 'uppercase',
    },
    illustrationContainer: {
        marginBottom: spacing.lg,
    },
    title: {
        fontSize: typography.size.xxl,
        fontWeight: '800',
        textAlign: 'center',
        letterSpacing: -0.4,
        marginBottom: spacing.sm,
    },
    subtitle: {
        fontSize: typography.size.md,
        lineHeight: 23,
        textAlign: 'center',
        paddingHorizontal: spacing.xs,
        marginBottom: spacing.md,
    },
    highlightsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 8,
        marginTop: spacing.xs,
    },
    highlightChip: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: borderRadius.round,
        borderWidth: 1,
    },
    highlightDot: {
        fontSize: 14,
        fontWeight: '800',
        marginRight: 5,
        lineHeight: 14,
    },
    highlightText: {
        fontSize: 12,
        fontWeight: '600',
    },
    footer: {
        paddingHorizontal: spacing.lg,
        paddingTop: spacing.sm,
        gap: spacing.md,
    },
    dotsRow: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 8,
    },
    dot: {
        height: 8,
        borderRadius: 4,
    },
    navActionsRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
    },
    secondaryNavBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        paddingHorizontal: 16,
        paddingVertical: 13,
        borderRadius: borderRadius.lg,
        borderWidth: 1,
        minWidth: 108,
    },
    secondaryNavText: {
        fontSize: typography.size.sm,
        fontWeight: '700',
    },
    secondaryPlaceholder: {
        minWidth: 108,
    },
    primaryNavBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingHorizontal: 22,
        paddingVertical: 13,
        borderRadius: borderRadius.lg,
        minWidth: 132,
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.14,
        shadowRadius: 12,
        elevation: 4,
    },
    primaryNavText: {
        fontSize: typography.size.md,
        fontWeight: '700',
    },
    finalActionsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    backIconButton: {
        width: 50,
        height: 50,
        borderRadius: borderRadius.lg,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
