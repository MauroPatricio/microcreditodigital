import React from 'react';
import { View } from 'react-native';

export const PROVIDER_GOOGLE = 'google';
export const PROVIDER_DEFAULT = null;

export const Marker = () => null;
export const Polyline = () => null;
export const Circle = () => null;
export const Callout = ({ children }) => <View>{children}</View>;

const MapView = ({ children, style }) => <View style={style}>{children}</View>;
export default MapView;
