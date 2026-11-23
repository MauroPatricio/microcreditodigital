import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { borderRadius, spacing } from '../theme/typography';

const GlassCard = ({ children, style, ...props }) => {
  const { colors, isDarkMode } = useTheme();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: isDarkMode ? 'rgba(21, 33, 56, 0.75)' : 'rgba(255, 255, 255, 0.88)',
          borderColor: isDarkMode ? 'rgba(56, 189, 248, 0.15)' : 'rgba(219, 234, 254, 0.75)',
          shadowColor: colors.shadow,
        },
        style,
      ]}
      {...props}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 1,
    shadowRadius: 16,
    elevation: 5,
    marginVertical: spacing.sm,
  },
});

export default GlassCard;
