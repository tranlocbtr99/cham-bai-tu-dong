import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { AppSettings, DEFAULT_SETTINGS, loadSettings, saveSettings } from '@/storage/storage';
import {
  applyOtaUpdateNow,
  checkForOtaUpdate,
  getAppVersionInfo,
  OtaCheckResult,
} from '@/services/otaService';

export default function SettingsScreen() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [checkingOta, setCheckingOta] = useState(false);
  const [otaResult, setOtaResult] = useState<OtaCheckResult | null>(null);
  const versionInfo = getAppVersionInfo();

  useEffect(() => {
    loadSettings().then(setSettings);
  }, []);

  const updateSetting = async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    await saveSettings(next);
  };

  const handleCheckOta = async () => {
    setCheckingOta(true);
    const res = await checkForOtaUpdate();
    setOtaResult(res);
    setCheckingOta(false);

    if (res.status === 'updated') {
      Alert.alert(
        'Đã sẵn sàng bản cập nhật OTA',
        res.message,
        [
          { text: 'Để sau', style: 'cancel' },
          { text: 'Khởi động lại ngay', onPress: () => applyOtaUpdateNow() },
        ]
      );
    } else if (res.status === 'update_available' && res.latestReleaseUrl) {
      Alert.alert('Có bản phát hành mới', res.message, [
        { text: 'Đóng', style: 'cancel' },
        { text: 'Mở GitHub Releases', onPress: () => Linking.openURL(res.latestReleaseUrl!) },
      ]);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.brandCard}>
          <Image source={require('../../assets/icon.png')} style={styles.logo} />
          <View style={{ flex: 1 }}>
            <Text style={styles.appName}>Chấm bài tự động</Text>
            <Text style={styles.versionText}>
              Phiên bản {versionInfo.version} • Kênh OTA: {versionInfo.channel}
            </Text>
            <Text style={styles.updateIdText}>Mã gói: {versionInfo.updateId}</Text>
          </View>
        </View>

        {/* OTA Update Card */}
        <View style={styles.card}>
          <View style={styles.cardTitleRow}>
            <Ionicons name="cloud-download-outline" size={20} color={COLORS.primary} />
            <Text style={styles.cardTitle}>Cập nhật OTA tự động</Text>
          </View>
          <Text style={styles.cardDesc}>
            Nhận các bản nâng cấp giao diện, thuật toán OMR và mẫu phiếu mới trực tiếp qua mạng (EAS
            Update) mà không cần gỡ cài đặt ứng dụng.
          </Text>

          {otaResult && (
            <View
              style={[
                styles.otaStatusBox,
                otaResult.status === 'updated' && styles.otaStatusSuccess,
                otaResult.status === 'error' && styles.otaStatusError,
              ]}
            >
              <Text style={styles.otaStatusText}>{otaResult.message}</Text>
            </View>
          )}

          <TouchableOpacity
            style={styles.otaBtn}
            onPress={handleCheckOta}
            disabled={checkingOta}
          >
            {checkingOta ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Ionicons name="refresh" size={18} color="#FFFFFF" />
            )}
            <Text style={styles.otaBtnText}>
              {checkingOta ? 'Đang kiểm tra bản mới...' : 'Kiểm tra cập nhật OTA ngay'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.githubLinkBtn}
            onPress={() => Linking.openURL(`https://github.com/${versionInfo.githubRepo}`)}
          >
            <Ionicons name="logo-github" size={16} color={COLORS.textSecondary} />
            <Text style={styles.githubLinkText}>github.com/{versionInfo.githubRepo}</Text>
          </TouchableOpacity>
        </View>

        {/* Grading Preferences */}
        <View style={styles.card}>
          <View style={styles.cardTitleRow}>
            <Ionicons name="options-outline" size={20} color={COLORS.primary} />
            <Text style={styles.cardTitle}>Tùy chọn chấm bài</Text>
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Rung phản hồi khi chấm xong</Text>
              <Text style={styles.switchDesc}>Rung nhẹ xác nhận mỗi khi quét thành công 1 phiếu</Text>
            </View>
            <Switch
              value={settings.hapticsEnabled}
              onValueChange={(v) => updateSetting('hapticsEnabled', v)}
              trackColor={{ false: COLORS.border, true: COLORS.primaryLight }}
              thumbColor={settings.hapticsEnabled ? COLORS.primary : '#F4F4F5'}
            />
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Tự động canh khung phiếu</Text>
              <Text style={styles.switchDesc}>Hiển thị khung căn 4 góc định vị trên camera</Text>
            </View>
            <Switch
              value={settings.autoCapture}
              onValueChange={(v) => updateSetting('autoCapture', v)}
              trackColor={{ false: COLORS.border, true: COLORS.primaryLight }}
              thumbColor={settings.autoCapture ? COLORS.primary : '#F4F4F5'}
            />
          </View>

          <Text style={styles.inputLabel}>Tên trường mặc định</Text>
          <TextInput
            style={styles.input}
            value={settings.schoolName}
            onChangeText={(v) => updateSetting('schoolName', v)}
            placeholder="Trường THPT Lê Hoàng Chiếu"
          />

          <Text style={styles.inputLabel}>Họ tên giáo viên</Text>
          <TextInput
            style={styles.input}
            value={settings.teacherName}
            onChangeText={(v) => updateSetting('teacherName', v)}
            placeholder="Nhập tên giáo viên (tùy chọn)"
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: SPACING.lg, gap: 16, paddingBottom: 40 },
  brandCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: COLORS.darkBg,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    ...SHADOWS.md,
  },
  logo: { width: 58, height: 58, borderRadius: 14 },
  appName: { color: '#FFFFFF', fontSize: 19, fontWeight: '800' },
  versionText: { color: '#93C5FD', fontSize: 13, marginTop: 2 },
  updateIdText: { color: '#64748B', fontSize: 11, marginTop: 2 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.sm,
  },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  cardDesc: { fontSize: 13, color: COLORS.textSecondary, lineHeight: 19, marginBottom: 14 },
  otaStatusBox: {
    backgroundColor: COLORS.primarySoft,
    padding: 12,
    borderRadius: RADIUS.md,
    marginBottom: 12,
  },
  otaStatusSuccess: { backgroundColor: COLORS.successLight },
  otaStatusError: { backgroundColor: COLORS.dangerLight },
  otaStatusText: { fontSize: 13, fontWeight: '600', color: COLORS.text },
  otaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 13,
    borderRadius: RADIUS.md,
  },
  otaBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  githubLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 6,
  },
  githubLinkText: { fontSize: 13, color: COLORS.textSecondary, fontWeight: '600' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  switchTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  switchDesc: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  inputLabel: { fontSize: 13, fontWeight: '700', color: COLORS.text, marginTop: 14, marginBottom: 6 },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
  },
});
