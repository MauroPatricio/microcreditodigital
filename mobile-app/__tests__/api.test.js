jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(),
    setItem: jest.fn(),
    multiGet: jest.fn(),
    multiSet: jest.fn(),
    multiRemove: jest.fn(),
}));

jest.mock('expo-constants', () => ({
    expoConfig: {},
}));

jest.mock('react-native', () => ({
    Platform: { OS: 'android' },
}));

import api, { API_URL, resolveApiUrl, setOnAuthExpired } from '../src/services/api';

describe('Mobile API configuration and auth helpers', () => {
    test('uses HTTPS production default when not in dev and no env override is set', () => {
        const url = resolveApiUrl({
            envUrl: '',
            hostUri: '192.168.0.6:8081',
            platformOs: 'android',
            isDev: false,
        });
        expect(url).toBe('https://microcreditapi.gestaomodernaonline.com/api');
    });

    test('prioritizes EXPO_PUBLIC_API_URL in both dev and production', () => {
        const url = resolveApiUrl({
            envUrl: 'https://staging.nhiquela.co.mz/api/',
            hostUri: '192.168.0.6:8081',
            platformOs: 'ios',
            isDev: false,
        });
        expect(url).toBe('https://staging.nhiquela.co.mz/api');
    });

    test('uses debuggerHost in dev mode when env override is absent', () => {
        const url = resolveApiUrl({
            envUrl: '',
            hostUri: '192.168.1.44:8081',
            platformOs: 'android',
            isDev: true,
        });
        expect(url).toBe('http://192.168.1.44:4000/api');
    });

    test('exports configured axios instance and auth expiration callback setter', () => {
        expect(typeof API_URL).toBe('string');
        expect(api.defaults.timeout).toBe(30000);
        const cb = jest.fn();
        expect(() => setOnAuthExpired(cb)).not.toThrow();
        expect(() => setOnAuthExpired(null)).not.toThrow();
    });
});

