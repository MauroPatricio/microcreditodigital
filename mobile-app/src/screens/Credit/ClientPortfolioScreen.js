import React, { useState, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    FlatList,
    StyleSheet,
    TouchableOpacity,
    TextInput,
    ActivityIndicator,
    RefreshControl,
    Linking
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import api from '../../services/api';
import { useAlert } from '../../context/AlertContext';
import {
    Search,
    UserPlus,
    Phone,
    ShieldCheck,
    Clock,
    CreditCard,
    ChevronRight,
    Users,
    Filter,
    DollarSign
} from 'lucide-react-native';

export default function ClientPortfolioScreen({ navigation }) {
    const [clients, setClients] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [activeFilter, setActiveFilter] = useState('all'); // 'all', 'verified', 'pending'
    const { showAlert } = useAlert();

    const fetchClients = async () => {
        try {
            const params = {};
            if (searchTerm.trim()) {
                params.search = searchTerm.trim();
            }
            if (activeFilter === 'verified') {
                params.isVerified = 'true';
            } else if (activeFilter === 'pending') {
                params.isVerified = 'false';
            }

            const res = await api.get('/clients', { params });
            if (res.data && res.data.success) {
                setClients(res.data.data.clients || []);
            }
        } catch (error) {
            console.error('Erro ao buscar clientes da carteira:', error);
            showAlert('Erro', 'Não foi possível carregar a carteira de clientes.', 'error');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useFocusEffect(
        useCallback(() => {
            fetchClients();
        }, [activeFilter])
    );

    const onRefresh = () => {
        setRefreshing(true);
        fetchClients();
    };

    const handleCall = (phoneNumber) => {
        if (!phoneNumber) return;
        Linking.openURL(`tel:${phoneNumber}`).catch(() => {
            showAlert('Erro', 'Não foi possível iniciar a chamada.', 'error');
        });
    };

    const handleOpenCreditRequest = (client) => {
        navigation.navigate('AgentRequestCredit', { client });
    };

    const filteredClients = clients.filter((c) => {
        if (!searchTerm) return true;
        const q = searchTerm.toLowerCase();
        return (
            (c.name && c.name.toLowerCase().includes(q)) ||
            (c.phone && c.phone.includes(q)) ||
            (c.identityDocument && c.identityDocument.toLowerCase().includes(q))
        );
    });

    const renderClientCard = ({ item }) => {
        const initials = item.name
            ? item.name.split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase()
            : 'CL';
        const limit = item.creditLimit?.effectiveLimit || item.creditLimit?.maxLimit || 2000;

        return (
            <View style={styles.card}>
                <View style={styles.cardHeader}>
                    <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{initials}</Text>
                    </View>
                    <View style={styles.clientInfo}>
                        <Text style={styles.clientName}>{item.name}</Text>
                        <Text style={styles.clientPhone}>{item.phone}</Text>
                        {item.identityDocument ? (
                            <Text style={styles.clientDoc}>BI: {item.identityDocument}</Text>
                        ) : null}
                    </View>
                    <View style={styles.statusBadgeContainer}>
                        {item.isVerified ? (
                            <View style={[styles.badge, styles.badgeVerified]}>
                                <ShieldCheck size={12} color="#059669" />
                                <Text style={styles.badgeVerifiedText}>Verificado</Text>
                            </View>
                        ) : (
                            <View style={[styles.badge, styles.badgePending]}>
                                <Clock size={12} color="#d97706" />
                                <Text style={styles.badgePendingText}>Pendente</Text>
                            </View>
                        )}
                    </View>
                </View>

                {/* LIMIT & DETAILS ROW */}
                <View style={styles.divider} />
                <View style={styles.metaRow}>
                    <View>
                        <Text style={styles.metaLabel}>Limite Autorizado</Text>
                        <Text style={styles.metaValue}>{Number(limit).toLocaleString()} MT</Text>
                    </View>
                    <View style={styles.actionsGroup}>
                        <TouchableOpacity
                            style={styles.callButton}
                            onPress={() => handleCall(item.phone)}
                            activeOpacity={0.7}
                            title="Ligar"
                        >
                            <Phone size={16} color="#0284c7" />
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.simButton}
                            onPress={() => handleOpenCreditRequest(item)}
                            activeOpacity={0.8}
                        >
                            <DollarSign size={15} color="#ffffff" style={{ marginRight: 4 }} />
                            <Text style={styles.simButtonText}>Simular / Crédito</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        );
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <View style={styles.container}>
                {/* TOP HEADER */}
                <View style={styles.header}>
                    <View>
                        <Text style={styles.title}>Minha Carteira</Text>
                        <Text style={styles.subtitle}>
                            {filteredClients.length} {filteredClients.length === 1 ? 'cliente registado' : 'clientes registados'}
                        </Text>
                    </View>
                    <TouchableOpacity
                        style={styles.newClientBtn}
                        onPress={() => navigation.navigate('AddClient')}
                        activeOpacity={0.8}
                    >
                        <UserPlus size={18} color="#ffffff" />
                        <Text style={styles.newClientBtnText}>Novo</Text>
                    </TouchableOpacity>
                </View>

                {/* SEARCH BAR */}
                <View style={styles.searchBox}>
                    <Search size={18} color="#94a3b8" style={{ marginRight: 8 }} />
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Pesquisar por nome, telefone ou BI..."
                        placeholderTextColor="#94a3b8"
                        value={searchTerm}
                        onChangeText={setSearchTerm}
                    />
                </View>

                {/* FILTER CHIPS */}
                <View style={styles.filterRow}>
                    <TouchableOpacity
                        style={[styles.filterChip, activeFilter === 'all' && styles.filterChipActive]}
                        onPress={() => setActiveFilter('all')}
                    >
                        <Text style={[styles.filterText, activeFilter === 'all' && styles.filterTextActive]}>
                            Todos ({clients.length})
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.filterChip, activeFilter === 'verified' && styles.filterChipActive]}
                        onPress={() => setActiveFilter('verified')}
                    >
                        <Text style={[styles.filterText, activeFilter === 'verified' && styles.filterTextActive]}>
                            Verificados
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.filterChip, activeFilter === 'pending' && styles.filterChipActive]}
                        onPress={() => setActiveFilter('pending')}
                    >
                        <Text style={[styles.filterText, activeFilter === 'pending' && styles.filterTextActive]}>
                            Em Análise
                        </Text>
                    </TouchableOpacity>
                </View>

                {/* CLIENTS LIST */}
                {loading && !refreshing ? (
                    <View style={styles.loadingCenter}>
                        <ActivityIndicator size="large" color="#0284c7" />
                        <Text style={{ marginTop: 10, color: '#64748b', fontSize: 14 }}>A carregar carteira...</Text>
                    </View>
                ) : (
                    <FlatList
                        data={filteredClients}
                        keyExtractor={(item) => item._id}
                        renderItem={renderClientCard}
                        contentContainerStyle={styles.listContent}
                        refreshControl={
                            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#0284c7']} />
                        }
                        ListEmptyComponent={
                            <View style={styles.emptyContainer}>
                                <Users size={48} color="#cbd5e1" style={{ marginBottom: 12 }} />
                                <Text style={styles.emptyTitle}>Nenhum cliente encontrado</Text>
                                <Text style={styles.emptySubtitle}>
                                    {searchTerm
                                        ? 'Tente pesquisar por outro nome ou número de telefone.'
                                        : 'Ainda não existem clientes nesta categoria.'}
                                </Text>
                            </View>
                        }
                    />
                )}
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: '#f8fafc'
    },
    container: {
        flex: 1,
        paddingHorizontal: 16
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 14
    },
    title: {
        fontSize: 22,
        fontWeight: '800',
        color: '#0f172a',
        letterSpacing: -0.5
    },
    subtitle: {
        fontSize: 13,
        color: '#64748b',
        marginTop: 2
    },
    newClientBtn: {
        backgroundColor: '#0284c7',
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 8,
        paddingHorizontal: 14,
        borderRadius: 10,
        gap: 6
    },
    newClientBtnText: {
        color: '#ffffff',
        fontWeight: '700',
        fontSize: 13
    },
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 12,
        paddingHorizontal: 12,
        height: 46,
        marginBottom: 10
    },
    searchInput: {
        flex: 1,
        fontSize: 14,
        color: '#0f172a'
    },
    filterRow: {
        flexDirection: 'row',
        gap: 8,
        marginBottom: 12
    },
    filterChip: {
        backgroundColor: '#f1f5f9',
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 20
    },
    filterChipActive: {
        backgroundColor: '#0284c7'
    },
    filterText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#475569'
    },
    filterTextActive: {
        color: '#ffffff'
    },
    listContent: {
        paddingBottom: 90
    },
    card: {
        backgroundColor: '#ffffff',
        borderRadius: 16,
        padding: 16,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 10,
        elevation: 2
    },
    cardHeader: {
        flexDirection: 'row',
        alignItems: 'center'
    },
    avatar: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: '#e0f2fe',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12
    },
    avatarText: {
        color: '#0284c7',
        fontSize: 15,
        fontWeight: '800'
    },
    clientInfo: {
        flex: 1
    },
    clientName: {
        fontSize: 15,
        fontWeight: '700',
        color: '#0f172a'
    },
    clientPhone: {
        fontSize: 13,
        color: '#64748b',
        marginTop: 2
    },
    clientDoc: {
        fontSize: 11,
        color: '#94a3b8',
        marginTop: 1
    },
    statusBadgeContainer: {
        alignItems: 'flex-end'
    },
    badge: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
        gap: 4
    },
    badgeVerified: {
        backgroundColor: '#ecfdf5',
        borderWidth: 1,
        borderColor: '#a7f3d0'
    },
    badgeVerifiedText: {
        color: '#059669',
        fontSize: 11,
        fontWeight: '700'
    },
    badgePending: {
        backgroundColor: '#fffbeb',
        borderWidth: 1,
        borderColor: '#fde68a'
    },
    badgePendingText: {
        color: '#d97706',
        fontSize: 11,
        fontWeight: '700'
    },
    divider: {
        height: 1,
        backgroundColor: '#f1f5f9',
        marginVertical: 12
    },
    metaRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center'
    },
    metaLabel: {
        fontSize: 11,
        color: '#94a3b8',
        textTransform: 'uppercase',
        fontWeight: '700'
    },
    metaValue: {
        fontSize: 15,
        fontWeight: '800',
        color: '#059669',
        marginTop: 1
    },
    actionsGroup: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8
    },
    callButton: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: '#e0f2fe',
        justifyContent: 'center',
        alignItems: 'center'
    },
    simButton: {
        backgroundColor: '#0284c7',
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 10
    },
    simButtonText: {
        color: '#ffffff',
        fontSize: 12,
        fontWeight: '700'
    },
    loadingCenter: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 60
    },
    emptyContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingTop: 60
    },
    emptyTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: '#475569',
        marginBottom: 4
    },
    emptySubtitle: {
        fontSize: 13,
        color: '#94a3b8',
        textAlign: 'center',
        paddingHorizontal: 20
    }
});

