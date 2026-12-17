import React from 'react';
import { Text, View, ActivityIndicator } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useAuth } from '../context/AuthContext';
import { useOnboarding } from '../context/OnboardingContext';
import { navigationRef } from './navigationRef';

// Auth & Onboarding Screens
import BrandedSplash from '../components/onboarding/BrandedSplash';
import OnboardingScreen from '../screens/Onboarding/OnboardingScreen';
import WelcomeScreen from '../screens/Auth/WelcomeScreen';
import LoginScreen from '../screens/Auth/LoginScreen';
import RegisterScreen from '../screens/Auth/RegisterScreen';

// Main Screens
import HomeScreen from '../screens/Home/HomeScreen';
import CollectionsScreen from '../screens/Home/CollectionsScreen';
import CreditSimulatorScreen from '../screens/Credit/CreditSimulatorScreen';
import MyCreditsScreen from '../screens/Credit/MyCreditsScreen';
import RequestCreditScreen from '../screens/Credit/RequestCreditScreen';

// Profile/Extra Screens
import DocumentCenter from '../screens/Profile/DocumentCenter';
import ContractSigner from '../screens/Profile/ContractSigner';

const Stack = createStackNavigator();
const Tab = createBottomTabNavigator();

// Auth Stack
function AuthNavigator() {
    return (
        <Stack.Navigator initialRouteName="Welcome" screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Welcome" component={WelcomeScreen} />
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="Register" component={RegisterScreen} />
            <Stack.Screen
                name="OnboardingReplay"
                component={OnboardingScreen}
                initialParams={{ mode: 'replay' }}
                options={{ headerShown: false }}
            />
        </Stack.Navigator>
    );
}

import ProfileScreen from '../screens/Profile/ProfileScreen';
import ClientPortfolioScreen from '../screens/Credit/ClientPortfolioScreen';
import AgentRequestCreditScreen from '../screens/Credit/AgentRequestCreditScreen';
import ModernTabBar from '../components/ModernTabBar';
import { Home, Users, Wallet, Calculator, CreditCard, User, UserPlus } from 'lucide-react-native';

const modernTabScreenOptions = {
    headerShown: false,
    tabBarHideOnKeyboard: true,
};

// Agent Navigator (Field Agents / Operadores)
function AgentNavigator() {
    return (
        <Tab.Navigator
            screenOptions={modernTabScreenOptions}
            tabBar={(props) => <ModernTabBar {...props} />}
        >
            <Tab.Screen
                name="AgentHome"
                component={HomeScreen}
                options={{
                    title: 'Início',
                    tabBarIcon: ({ color, size, focused }) => (
                        <Home color={color} size={size || 20} strokeWidth={focused ? 2.4 : 1.9} />
                    ),
                    headerShown: true,
                    headerTitle: 'Painel do Operador',
                    headerStyle: { backgroundColor: '#fcfcfc', elevation: 0, shadowOpacity: 0 },
                }}
            />
            <Tab.Screen
                name="AgentClients"
                component={ClientPortfolioScreen}
                options={{
                    title: 'Carteira',
                    tabBarIcon: ({ color, size, focused }) => (
                        <Users color={color} size={size || 20} strokeWidth={focused ? 2.4 : 1.9} />
                    ),
                    headerShown: false,
                }}
            />
            <Tab.Screen
                name="AddClient"
                component={RegisterScreen}
                options={{
                    title: 'Novo',
                    tabBarIcon: ({ color, size, focused }) => (
                        <UserPlus color={color} size={size || 20} strokeWidth={focused ? 2.4 : 1.9} />
                    ),
                    headerShown: true,
                    headerTitle: 'Registar Cliente',
                    headerStyle: { backgroundColor: '#fcfcfc', elevation: 0, shadowOpacity: 0 },
                }}
            />
            <Tab.Screen
                name="Payments"
                component={CollectionsScreen}
                options={{
                    title: 'Cobranças',
                    tabBarIcon: ({ color, size, focused }) => (
                        <Wallet color={color} size={size || 20} strokeWidth={focused ? 2.4 : 1.9} />
                    ),
                    headerShown: true,
                    headerTitle: 'Minhas Cobranças',
                    headerStyle: { backgroundColor: '#fcfcfc', elevation: 0, shadowOpacity: 0 },
                }}
            />
            <Tab.Screen
                name="AgentProfile"
                component={ProfileScreen}
                options={{
                    title: 'Perfil',
                    tabBarIcon: ({ color, size, focused }) => (
                        <User color={color} size={size || 20} strokeWidth={focused ? 2.4 : 1.9} />
                    ),
                }}
            />
        </Tab.Navigator>
    );
}

// Agent Stack Navigator (inclui telas de simulação e ações)
function AgentStack() {
    return (
        <Stack.Navigator>
            <Stack.Screen name="AgentTabs" component={AgentNavigator} options={{ headerShown: false }} />
            <Stack.Screen name="AgentRequestCredit" component={AgentRequestCreditScreen} options={{ headerShown: false }} />
            <Stack.Screen name="DocumentCenter" component={DocumentCenter} options={{ title: 'Documentos' }} />
            <Stack.Screen
                name="OnboardingReplay"
                component={OnboardingScreen}
                initialParams={{ mode: 'replay' }}
                options={{ headerShown: false }}
            />
        </Stack.Navigator>
    );
}

// Client Tab Navigator
function ClientTabNavigator() {
    return (
        <Tab.Navigator
            screenOptions={modernTabScreenOptions}
            tabBar={(props) => <ModernTabBar {...props} />}
        >
            <Tab.Screen
                name="Home"
                component={HomeScreen}
                options={{
                    title: 'Início',
                    tabBarIcon: ({ color, size, focused }) => (
                        <Home color={color} size={size || 20} strokeWidth={focused ? 2.4 : 1.9} />
                    ),
                }}
            />
            <Tab.Screen
                name="CreditSimulator"
                component={CreditSimulatorScreen}
                options={{
                    title: 'Simular',
                    tabBarIcon: ({ color, size, focused }) => (
                        <Calculator color={color} size={size || 20} strokeWidth={focused ? 2.4 : 1.9} />
                    ),
                }}
            />
            <Tab.Screen
                name="MyCredits"
                component={MyCreditsScreen}
                options={{
                    title: 'Créditos',
                    tabBarIcon: ({ color, size, focused }) => (
                        <CreditCard color={color} size={size || 20} strokeWidth={focused ? 2.4 : 1.9} />
                    ),
                }}
            />
            <Tab.Screen
                name="ClientProfile"
                component={ProfileScreen}
                options={{
                    title: 'Perfil',
                    tabBarIcon: ({ color, size, focused }) => (
                        <User color={color} size={size || 20} strokeWidth={focused ? 2.4 : 1.9} />
                    ),
                }}
            />
        </Tab.Navigator>
    );
}

// Client Stack Navigator (for full screen screens)
import CreditDetailsScreen from '../screens/Credit/CreditDetailsScreen';
import InstallmentsCalendarScreen from '../screens/Credit/InstallmentsCalendarScreen';
import PaymentScreen from '../screens/Credit/PaymentScreen';
import PaymentHistoryScreen from '../screens/Credit/PaymentHistoryScreen';

function ClientStack() {
    return (
        <Stack.Navigator>
            <Stack.Screen name="MainTabs" component={ClientTabNavigator} options={{ headerShown: false }} />
            <Stack.Screen name="DocumentCenter" component={DocumentCenter} options={{ title: 'Documentos' }} />
            <Stack.Screen name="CreditSimulator" component={CreditSimulatorScreen} options={{ title: 'Simulador' }} />
            <Stack.Screen name="ContractSigner" component={ContractSigner} options={{ title: 'Assinar Contrato' }} />
            <Stack.Screen name="RequestCredit" component={RequestCreditScreen} options={{ title: 'Solicitar Crédito' }} />
            <Stack.Screen name="CreditDetails" component={CreditDetailsScreen} options={{ title: 'Detalhes do Crédito' }} />
            <Stack.Screen name="InstallmentsCalendarScreen" component={InstallmentsCalendarScreen} options={{ title: 'Calendário de Prestações' }} />
            <Stack.Screen name="PaymentScreen" component={PaymentScreen} options={{ title: 'Pagar Prestação' }} />
            <Stack.Screen name="PaymentHistoryScreen" component={PaymentHistoryScreen} options={{ title: 'Histórico de Pagamentos' }} />
            <Stack.Screen
                name="OnboardingReplay"
                component={OnboardingScreen}
                initialParams={{ mode: 'replay' }}
                options={{ headerShown: false }}
            />
        </Stack.Navigator>
    );
}

// Root Navigator
export default function AppNavigator() {
    const { isAuthenticated, user, loading } = useAuth();
    const { onboardingLoading, hasSeenOnboarding, completeOnboarding } = useOnboarding();

    if (loading || onboardingLoading) {
        return <BrandedSplash />;
    }

    if (!isAuthenticated && !hasSeenOnboarding) {
        return <OnboardingScreen mode="firstLaunch" onComplete={completeOnboarding} />;
    }

    const isOperator = ['agent', 'representative', 'collector'].includes(user?.role);

    return (
        <NavigationContainer ref={navigationRef}>
            {!isAuthenticated ? (
                <AuthNavigator />
            ) : isOperator ? (
                <AgentStack />
            ) : (
                <ClientStack />
            )}
        </NavigationContainer>
    );
}
