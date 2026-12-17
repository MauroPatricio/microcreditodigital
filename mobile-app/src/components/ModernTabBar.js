import React, { useEffect, useRef, useState } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    Animated,
    Platform,
    Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function TabBarItem({ route, options, isFocused, onPress, onLongPress }) {
    const label =
        options.tabBarLabel !== undefined
            ? options.tabBarLabel
            : options.title !== undefined
                ? options.title
                : route.name;

    const anim = useRef(new Animated.Value(isFocused ? 1 : 0)).current;

    useEffect(() => {
        Animated.spring(anim, {
            toValue: isFocused ? 1 : 0,
            useNativeDriver: Platform.OS !== 'web',
            friction: 7,
            tension: 110,
        }).start();
    }, [isFocused, anim]);

    const scale = anim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.96, 1],
    });

    const translateY = anim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -1.5],
    });

    const badge = options.tabBarBadge;
    const iconColor = isFocused ? '#ffffff' : '#64748b';

    return (
        <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={isFocused ? { selected: true } : {}}
            accessibilityLabel={options.tabBarAccessibilityLabel}
            testID={options.tabBarButtonTestID}
            onPress={onPress}
            onLongPress={onLongPress}
            activeOpacity={0.85}
            style={styles.tabTouch}
        >
            <Animated.View
                style={[
                    styles.tabPill,
                    isFocused && styles.tabPillActive,
                    { transform: [{ scale }, { translateY }] },
                ]}
            >
                <View style={styles.iconWrap}>
                    {typeof options.tabBarIcon === 'function'
                        ? options.tabBarIcon({ focused: isFocused, color: iconColor, size: 20 })
                        : null}

                    {badge !== undefined && badge !== null && badge !== false && (
                        <View style={badge === true ? styles.badgeDot : styles.badgePill}>
                            {badge !== true && (
                                <Text style={styles.badgeText} numberOfLines={1}>
                                    {badge}
                                </Text>
                            )}
                        </View>
                    )}
                </View>

                <Text
                    style={[
                        styles.tabLabel,
                        isFocused ? styles.tabLabelActive : styles.tabLabelInactive,
                    ]}
                    numberOfLines={1}
                >
                    {label}
                </Text>
            </Animated.View>
        </TouchableOpacity>
    );
}

export default function ModernTabBar({ state, descriptors, navigation }) {
    const insets = useSafeAreaInsets();
    const [keyboardVisible, setKeyboardVisible] = useState(false);

    useEffect(() => {
        if (Platform.OS === 'web') return undefined;
        const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
        const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
        return () => {
            showSub.remove();
            hideSub.remove();
        };
    }, []);

    if (keyboardVisible) {
        return null;
    }

    const bottomOffset = Math.max(insets.bottom, 12);

    return (
        <View style={[styles.outerWrap, { bottom: bottomOffset }]} pointerEvents="box-none">
            <View style={styles.dock}>
                {state.routes.map((route, index) => {
                    const { options } = descriptors[route.key];
                    const isFocused = state.index === index;

                    const onPress = () => {
                        const event = navigation.emit({
                            type: 'tabPress',
                            target: route.key,
                            canPreventDefault: true,
                        });
                        if (!isFocused && !event.defaultPrevented) {
                            navigation.navigate(route.name, route.params);
                        }
                    };

                    const onLongPress = () => {
                        navigation.emit({
                            type: 'tabLongPress',
                            target: route.key,
                        });
                    };

                    return (
                        <TabBarItem
                            key={route.key}
                            route={route}
                            options={options}
                            isFocused={isFocused}
                            onPress={onPress}
                            onLongPress={onLongPress}
                        />
                    );
                })}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    outerWrap: {
        position: 'absolute',
        left: 14,
        right: 14,
        alignItems: 'center',
        zIndex: 50,
    },
    dock: {
        width: '100%',
        maxWidth: 460,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'rgba(255, 255, 255, 0.97)',
        borderRadius: 28,
        padding: 6,
        borderWidth: 1,
        borderColor: 'rgba(226, 232, 240, 0.95)',
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.14,
        shadowRadius: 24,
        elevation: 14,
        ...(Platform.OS === 'web' ? { backdropFilter: 'blur(14px)' } : {}),
    },
    tabTouch: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
    },
    tabPill: {
        width: '100%',
        minHeight: 54,
        borderRadius: 22,
        paddingVertical: 7,
        paddingHorizontal: 6,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
    },
    tabPillActive: {
        backgroundColor: '#1d4ed8',
        shadowColor: '#1d4ed8',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.28,
        shadowRadius: 12,
        elevation: 6,
    },
    iconWrap: {
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center',
    },
    badgeDot: {
        position: 'absolute',
        top: -2,
        right: -5,
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: '#ef4444',
        borderWidth: 1.5,
        borderColor: '#ffffff',
    },
    badgePill: {
        position: 'absolute',
        top: -5,
        right: -12,
        minWidth: 16,
        height: 16,
        paddingHorizontal: 4,
        borderRadius: 8,
        backgroundColor: '#ef4444',
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        borderColor: '#ffffff',
    },
    badgeText: {
        color: '#ffffff',
        fontSize: 9,
        fontWeight: '800',
    },
    tabLabel: {
        fontSize: 10.5,
        letterSpacing: 0.15,
        textAlign: 'center',
    },
    tabLabelActive: {
        color: '#ffffff',
        fontWeight: '800',
    },
    tabLabelInactive: {
        color: '#64748b',
        fontWeight: '600',
    },
});
