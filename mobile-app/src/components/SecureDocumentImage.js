import React, { useEffect, useState } from 'react';
import { Image, Platform, View, ActivityIndicator } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../services/api';

/**
 * Renderiza uma imagem protegida do endpoint /documents/:id/view
 * com Authorization: Bearer <token> em Android, iOS e Web/PWA.
 */
export default function SecureDocumentImage({
  documentId,
  style,
  resizeMode = 'cover',
  fallback = null,
  showLoader = false,
  onError,
}) {
  const [source, setSource] = useState(null);
  const [loading, setLoading] = useState(Boolean(documentId));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let blobUrl = null;

    if (!documentId) {
      setSource(null);
      setLoading(false);
      setFailed(false);
      return undefined;
    }

    const load = async () => {
      setLoading(true);
      setFailed(false);
      try {
        if (Platform.OS === 'web') {
          const res = await api.get(`/documents/${documentId}/view`, {
            responseType: 'blob',
          });
          if (!active) return;
          if (res?.data && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
            blobUrl = URL.createObjectURL(res.data);
            setSource({ uri: blobUrl });
          } else {
            setFailed(true);
          }
        } else {
          const token = await AsyncStorage.getItem('token');
          if (!active) return;
          const baseUrl = String(api.defaults.baseURL || '').replace(/\/+$/, '');
          setSource({
            uri: `${baseUrl}/documents/${documentId}/view`,
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          });
        }
      } catch (err) {
        if (active) {
          setFailed(true);
          if (typeof onError === 'function') onError(err);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    load();

    return () => {
      active = false;
      if (blobUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // ignore
        }
      }
    };
  }, [documentId]);

  if (!documentId || failed) {
    return fallback;
  }

  if (loading && !source) {
    return showLoader ? (
      <View style={[style, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="small" color="#2563eb" />
      </View>
    ) : fallback;
  }

  if (!source) {
    return fallback;
  }

  return (
    <Image
      source={source}
      style={style}
      resizeMode={resizeMode}
      onError={(e) => {
        setFailed(true);
        if (typeof onError === 'function') onError(e);
      }}
    />
  );
}
