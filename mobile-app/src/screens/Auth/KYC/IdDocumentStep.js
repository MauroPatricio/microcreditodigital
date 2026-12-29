import React, { useState } from 'react';
import { View, StyleSheet, Text, TouchableOpacity, Image, Platform, ActivityIndicator } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../../theme/ThemeContext';
import PremiumInput from '../../../components/PremiumInput';
import { FileText, Camera, MapPin, Calendar, ScanLine, RefreshCw, AlertTriangle, CheckCircle } from 'lucide-react-native';
import { spacing, typography, borderRadius } from '../../../theme/typography';
import DateTimePicker from '@react-native-community/datetimepicker';
import { ocrService } from '../../../services';
import { parseIsoDateToLocalDate } from '../../../utils/ocrParser';

export default function IdDocumentStep({ formData, updateData }) {
  const { colors, isDarkMode } = useTheme();
  
  // Date picker state
  const [showIssueDate, setShowIssueDate] = useState(false);
  const [showExpiryDate, setShowExpiryDate] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrInfo, setOcrInfo] = useState(null);
  const [lastScannedAsset, setLastScannedAsset] = useState(null);

  const runOcrOnAsset = async (asset) => {
    if (!asset?.uri) return;
    setLastScannedAsset(asset);
    setOcrLoading(true);
    try {
      const res = await ocrService.extractDocumentOcr(
        {
          uri: asset.uri,
          rawFile: asset.file || null,
          fileName: asset.fileName || 'id_doc.jpg',
          mimeType: asset.mimeType || asset.file?.type || 'image/jpeg',
        },
        'identity'
      );
      setOcrInfo(res);
      const f = res?.fields || {};
      const patch = {};
      if (f.idType) patch.documentType = f.idType === 'Passaporte' ? 'Passaporte' : f.idType === 'DIRE' ? 'DIRE' : 'Bilhete de Identidade (BI)';
      if (f.documentNumber) patch.documentNumber = f.documentNumber;
      if (f.issueLocation) patch.documentLocation = f.issueLocation;
      if (f.issueDate?.iso) {
        const dt = parseIsoDateToLocalDate(f.issueDate.iso);
        if (dt) patch.documentIssueDate = dt;
      }
      if (f.expiryDate?.iso) {
        const dt = parseIsoDateToLocalDate(f.expiryDate.iso);
        if (dt) patch.documentExpiryDate = dt;
      }
      if (f.fullName && !formData.fullName) patch.fullName = f.fullName;
      if (f.birthDate?.iso && !formData.birthDate) {
        const dt = parseIsoDateToLocalDate(f.birthDate.iso);
        if (dt) patch.birthDate = dt;
      }
      if (f.gender && !formData.gender) patch.gender = f.gender;
      if (f.nuit && !formData.nuit) patch.nuit = f.nuit;
      if (Object.keys(patch).length > 0) {
        updateData(patch);
      }
    } catch (e) {
      console.warn('Falha OCR no KYC:', e?.message || e);
    } finally {
      setOcrLoading(false);
    }
  };

  const takePhoto = async (side) => {
    if (Platform.OS === 'web') {
      try {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions ? ImagePicker.MediaTypeOptions.Images : 'Images',
          quality: 0.85,
        });
        if (!result.canceled && result.assets?.[0]) {
          const asset = result.assets[0];
          if (side === 'front') {
            updateData({ documentFrontImage: asset.uri });
          } else {
            updateData({ documentBackImage: asset.uri });
          }
          runOcrOnAsset(asset);
        }
      } catch (e) {
        console.error('Erro ao selecionar imagem do documento na Web:', e);
      }
      return;
    }

    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        alert('Desculpe, precisamos de permissões de câmara para isto!');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        // Desactivar cropper nativo no Android (evita crashes em vários fabricantes)
        allowsEditing: Platform.OS === 'ios',
        aspect: [4, 3],
        quality: 0.7,
      });

      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        if (side === 'front') {
          updateData({ documentFrontImage: asset.uri });
        } else {
          updateData({ documentBackImage: asset.uri });
        }
        runOcrOnAsset(asset);
      }
    } catch (e) {
      console.error('Erro ao fotografar documento:', e);
      alert('Não foi possível abrir a câmara. Tente novamente.');
    }
  };

  const formatDate = (date) => {
    if (!date) return '';
    return date.toLocaleDateString('pt-PT');
  };

  return (
    <View style={styles.container}>
      <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>Detalhes do Documento</Text>
      <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
        Selecione e preencha os dados do seu documento de identificação (BI, Passaporte, etc).
      </Text>

      {/* Mock Document Type Dropdown */}
      <View style={styles.dropdownContainer}>
        <Text style={[styles.label, { color: colors.text.secondary }]}>Tipo de Documento</Text>
        <View style={[styles.dropdownBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={{ color: formData.documentType ? colors.text.primary : colors.text.muted }}>
            {formData.documentType || 'Bilhete de Identidade (BI)'}
          </Text>
        </View>
      </View>

      <PremiumInput
        label="Número do Documento"
        placeholder="Ex: 123456789BI"
        value={formData.documentNumber}
        onChangeText={(text) => updateData({ documentNumber: text })}
        icon={FileText}
      />

      <PremiumInput
        label="Local de Emissão"
        placeholder="Ex: Maputo"
        value={formData.documentLocation}
        onChangeText={(text) => updateData({ documentLocation: text })}
        icon={MapPin}
      />

      {/* Issue Date */}
      <View style={styles.datePickerContainer}>
        <Text style={[styles.label, { color: colors.text.secondary }]}>Data de Emissão</Text>
        <TouchableOpacity 
          style={[styles.datePickerBox, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => setShowIssueDate(true)}
        >
          <Calendar color={colors.text.muted} size={20} style={{ marginRight: spacing.sm }} />
          <Text style={{ color: formData.documentIssueDate ? colors.text.primary : colors.text.muted }}>
            {formData.documentIssueDate ? formatDate(formData.documentIssueDate) : 'DD/MM/AAAA'}
          </Text>
        </TouchableOpacity>
        {showIssueDate && (
          <DateTimePicker
            value={formData.documentIssueDate || new Date()}
            mode="date"
            display="default"
            onChange={(e, date) => {
              setShowIssueDate(Platform.OS === 'ios');
              if (date) updateData({ documentIssueDate: date });
            }}
          />
        )}
      </View>

      {/* Expiry Date */}
      <View style={styles.datePickerContainer}>
        <Text style={[styles.label, { color: colors.text.secondary }]}>Data de Validade</Text>
        <TouchableOpacity 
          style={[styles.datePickerBox, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => setShowExpiryDate(true)}
        >
          <Calendar color={colors.text.muted} size={20} style={{ marginRight: spacing.sm }} />
          <Text style={{ color: formData.documentExpiryDate ? colors.text.primary : colors.text.muted }}>
            {formData.documentExpiryDate ? formatDate(formData.documentExpiryDate) : 'DD/MM/AAAA'}
          </Text>
        </TouchableOpacity>
        {showExpiryDate && (
          <DateTimePicker
            value={formData.documentExpiryDate || new Date()}
            mode="date"
            display="default"
            minimumDate={new Date()}
            onChange={(e, date) => {
              setShowExpiryDate(Platform.OS === 'ios');
              if (date) updateData({ documentExpiryDate: date });
            }}
          />
        )}
      </View>

      <Text style={[styles.sectionTitle, { color: colors.text.primary, marginTop: spacing.lg }]}>Fotografias do Documento</Text>
      <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
        Ao fotografar a frente ou o verso (MRZ), o sistema preenche os dados automaticamente via OCR.
      </Text>

      <View style={styles.photoSection}>
        <TouchableOpacity 
          style={[
            styles.photoCard, 
            { backgroundColor: colors.surface, borderColor: formData.documentFrontImage ? colors.primary : colors.border }
          ]}
          onPress={() => takePhoto('front')}
        >
          {formData.documentFrontImage ? (
            <Image source={{ uri: formData.documentFrontImage }} style={styles.photoImage} />
          ) : (
            <View style={styles.photoPlaceholder}>
              <Camera color={colors.primary} size={32} />
              <Text style={[styles.photoText, { color: colors.text.primary }]}>Frente do BI</Text>
              <Text style={[styles.photoSubText, { color: colors.text.muted }]}>Toque para fotografar</Text>
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity 
          style={[
            styles.photoCard, 
            { backgroundColor: colors.surface, borderColor: formData.documentBackImage ? colors.primary : colors.border }
          ]}
          onPress={() => takePhoto('back')}
        >
          {formData.documentBackImage ? (
            <Image source={{ uri: formData.documentBackImage }} style={styles.photoImage} />
          ) : (
            <View style={styles.photoPlaceholder}>
              <Camera color={colors.primary} size={32} />
              <Text style={[styles.photoText, { color: colors.text.primary }]}>Verso do BI</Text>
              <Text style={[styles.photoSubText, { color: colors.text.muted }]}>Toque para fotografar</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {ocrLoading && (
        <View style={[styles.ocrBanner, { backgroundColor: `${colors.primary}12`, borderColor: `${colors.primary}40` }]}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.ocrBannerText, { color: colors.text.primary }]}>
            A extrair dados do documento (OCR)...
          </Text>
        </View>
      )}

      {!ocrLoading && ocrInfo && (
        <View
          style={[
            styles.ocrBanner,
            {
              backgroundColor: ocrInfo.fields?.isExpired ? '#fef2f2' : ocrInfo.success ? '#ecfdf5' : '#fffbeb',
              borderColor: ocrInfo.fields?.isExpired ? '#ef4444' : ocrInfo.success ? '#10b981' : '#f59e0b',
              flexDirection: 'column',
              alignItems: 'stretch',
            },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              {ocrInfo.fields?.isExpired ? (
                <AlertTriangle size={16} color="#dc2626" />
              ) : ocrInfo.success ? (
                <CheckCircle size={16} color="#059669" />
              ) : (
                <ScanLine size={16} color="#d97706" />
              )}
              <Text style={{ fontSize: 12, fontFamily: typography.family.semibold, color: (!ocrInfo.success || ocrInfo.fields?.isExpired || (ocrInfo.warnings && ocrInfo.warnings.length > 0)) ? '#b91c1c' : '#0f172a', flex: 1 }}>
                {(!ocrInfo.success || ocrInfo.fields?.isExpired || (ocrInfo.warnings && ocrInfo.warnings.length > 0))
                  ? 'Erro na validação do OCR'
                  : `${ocrInfo.engineLabel}${ocrInfo.confidence > 0 ? ` (${ocrInfo.confidence}%)` : ''}`}
              </Text>
            </View>
            {lastScannedAsset && (
              <TouchableOpacity
                style={styles.rescanBtn}
                onPress={() => runOcrOnAsset(lastScannedAsset)}
              >
                <RefreshCw size={12} color="#1d4ed8" />
                <Text style={styles.rescanBtnText}>Re-ler</Text>
              </TouchableOpacity>
            )}
          </View>
          {ocrInfo.warnings?.map((w, i) => (
            <Text key={i} style={{ fontSize: 11.5, color: ocrInfo.fields?.isExpired ? '#b91c1c' : '#92400e', marginTop: 4 }}>
              • {w}
            </Text>
          ))}
        </View>
      )}

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: spacing.xxl,
  },
  sectionTitle: {
    fontFamily: typography.family.semibold,
    fontSize: typography.size.lg,
    marginBottom: spacing.xs,
  },
  subtitle: {
    fontFamily: typography.family.regular,
    fontSize: typography.size.sm,
    marginBottom: spacing.md,
  },
  dropdownContainer: {
    marginVertical: spacing.sm,
    width: '100%',
  },
  label: {
    fontFamily: typography.family.medium,
    fontSize: typography.size.sm,
    marginBottom: spacing.xs,
    marginLeft: spacing.xs,
  },
  dropdownBox: {
    justifyContent: 'center',
    borderWidth: 1.5,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    height: 56,
  },
  datePickerContainer: {
    marginVertical: spacing.sm,
    width: '100%',
  },
  datePickerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    height: 56,
  },
  photoSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  photoCard: {
    width: '48%',
    height: 140,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
  },
  photoPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.sm,
  },
  photoText: {
    fontFamily: typography.family.semibold,
    fontSize: typography.size.sm,
    marginTop: spacing.sm,
  },
  photoSubText: {
    fontFamily: typography.family.regular,
    fontSize: typography.size.xs,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  photoImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  ocrBanner: {
    marginTop: spacing.md,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ocrBannerText: {
    fontFamily: typography.family.medium,
    fontSize: typography.size.xs,
    flex: 1,
  },
  rescanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#eff6ff',
  },
  rescanBtnText: {
    fontSize: 11,
    fontFamily: typography.family.semibold,
    color: '#1d4ed8',
  },
});
