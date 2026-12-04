import React from 'react';
import { View } from 'react-native';

export function WebView({ source, style }) {
  if (source?.uri || source?.html) {
    return (
      <View style={[{ flex: 1 }, style]}>
        <iframe
          src={source?.uri}
          srcDoc={source?.html}
          title="WebView"
          style={{ width: '100%', height: '100%', border: 'none' }}
        />
      </View>
    );
  }
  return <View style={style} />;
}

export default WebView;
