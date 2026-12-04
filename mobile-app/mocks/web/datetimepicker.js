import React from 'react';
import { View } from 'react-native';

export default function DateTimePicker({ value, minimumDate, maximumDate, onChange, style }) {
  const dateObj = value instanceof Date && !Number.isNaN(value.getTime()) ? value : new Date();
  const isoValue = dateObj.toISOString().split('T')[0];
  const minIso = minimumDate instanceof Date ? minimumDate.toISOString().split('T')[0] : undefined;
  const maxIso = maximumDate instanceof Date ? maximumDate.toISOString().split('T')[0] : undefined;

  return (
    <View style={[{ marginTop: 8 }, style]}>
      <input
        type="date"
        value={isoValue}
        min={minIso}
        max={maxIso}
        onChange={(e) => {
          const val = e.target.value;
          if (!val) return;
          const parsed = new Date(`${val}T00:00:00`);
          if (typeof onChange === 'function') {
            onChange({ type: 'set', nativeEvent: { timestamp: parsed.getTime() } }, parsed);
          }
        }}
        style={{
          padding: '10px 12px',
          borderRadius: 8,
          border: '1px solid #cbd5e1',
          fontSize: 14,
          width: '100%',
          boxSizing: 'border-box',
        }}
      />
    </View>
  );
}
