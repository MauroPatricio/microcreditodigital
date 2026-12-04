import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef } from 'react';
import { StyleSheet, Platform } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Notifications from 'expo-notifications';

import { AuthProvider } from './src/context/AuthContext';
import { OnboardingProvider } from './src/context/OnboardingContext';
import { ThemeProvider } from './src/theme/ThemeContext';
import { AlertProvider } from './src/context/AlertContext';
import AppNavigator from './src/navigation/AppNavigator';
import PwaMobileShell from './src/components/PwaMobileShell';

export default function App() {
  const notificationListener = useRef();
  const responseListener = useRef();

  useEffect(() => {
    if (Platform.OS === 'web') {
      return undefined;
    }

    // Fired whenever a notification is received while the app is foregrounded
    if (typeof Notifications.addNotificationReceivedListener === 'function') {
      notificationListener.current = Notifications.addNotificationReceivedListener(notification => {
        console.log('Notificação recebida em Foreground:', notification);
      });
    }

    // Fired whenever a user taps on or interacts with a notification
    if (typeof Notifications.addNotificationResponseReceivedListener === 'function') {
      responseListener.current = Notifications.addNotificationResponseReceivedListener(response => {
        console.log('Utilizador interagiu com a Notificação:', response);
        // Aqui podemos redirecionar o utilizador para a tela específica dependendo de response.notification.request.content.data
      });
    }

    return () => {
      if (notificationListener.current?.remove) notificationListener.current.remove();
      if (responseListener.current?.remove) responseListener.current.remove();
    };
  }, []);

  return (
    <GestureHandlerRootView style={styles.container}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AlertProvider>
            <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
              <OnboardingProvider>
                <AuthProvider>
                  <PwaMobileShell>
                    <AppNavigator />
                  </PwaMobileShell>
                  <StatusBar style="auto" />
                </AuthProvider>
              </OnboardingProvider>
            </SafeAreaView>
          </AlertProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
});
