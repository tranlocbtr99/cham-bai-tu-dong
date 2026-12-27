import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Divider, ProgressBar, Switch, TextInput } from 'react-native-paper';
import { COLORS, LAYOUT, RADIUS, SHADOWS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import {
  AppSettings,
  DEFAULT_SETTINGS,
  loadAllPapers,
  loadExams,
  loadSettings,
  saveSettings,
} from '@/storage/storage';
import {
  applyOtaUpdateNow,
  checkForOtaUpdate,
  downloadAndInstallApk,
  getAppVersionInfo,
  OtaCheckResult,
} from '@/services/otaService';
import { exportDiagnosticBackup } from '@/services/exportService';
import { speakScoreVietnamese } from '@/services/speechService';

export default function SettingsScreen() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  const [checkingOta, setCheckingOta] = useState(false);
  const [downloadingApk, setDownloadingApk] = useState(false);
  const [downloadPct, setDownloadPct] = useState(0);
  const [otaResult, setOtaResult] = useState<OtaCheckResult | null>(null);
  const [savedToast, setSavedToast] = useState(false);
  const [examCount, setExamCount] = useState(0);
  const [paperCount, setPaperCount] = useState(0);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [exportProgress, setExportProgress] = useState({ done: 0, total: 0, copied: 0, missing: 0 });
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const versionInfo = getAppVersionInfo();

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      Promise.all([loadSettings(), loadExams(), loadAllPapers()])
        .then(([loaded, exams, papers]) => {
          if (active) {
            settingsRef.current = loaded;
            setSettings(loaded);
            setExamCount(exams.length);
            setPaperCount(papers.length);
          }
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [])
  );

  const flashSaved = () => {
    setSavedToast(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setSavedToast(false), 1600);
  };

  const persistSettings = async (next: AppSettings) => {
    try {
      await saveSettings(next);
      flashSaved();
    } catch {
      // Ignore transient storage errors
    }
  };

  const updateImmediate = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const next = { ...settingsRef.current, [key]: value };
    settingsRef.current = next;
    setSettings(next);
    persistSettings(next);
  };

  const updateTextField = <K extends 'schoolName' | 'teacherName'>(key: K, value: string) => {
    const next = { ...settingsRef.current, [key]: value };
    settingsRef.current = next;
    setSettings(next);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      persistSettings(settingsRef.current);
    }, 450);
  };

  const flushTextField = () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      persistSettings(settingsRef.current);
    }
  };

  const openExternalUrl = async (url: string) => {
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Không thể mở liên kết', url);
      }
    } catch {
      Alert.alert('Không thể mở liên kết', 'Vui lòng kiểm tra trình duyệt hoặc kết nối mạng.');
    }
  };

  const handleInstallApk = async (apkUrl: string, tag: string) => {
    if (downloadingApk) return;
    setDownloadingApk(true);
    setDownloadPct(0);
    try {
      await downloadAndInstallApk(apkUrl, tag, (pct) => {
        const clamped = Number.isFinite(pct) ? Math.max(0, Math.min(100, Math.round(pct))) : 0;
        setDownloadPct(clamped);
      });
    } catch (err) {
      Alert.alert(
        'Không thể tải/cài đặt bản cập nhật',
        err instanceof Error
          ? err.message
          : 'Vui lòng cấp quyền "Cài đặt ứng dụng không rõ nguồn gốc" và thử lại.'
      );
    } finally {
      setDownloadingApk(false);
    }
  };

  const handleExportDiagnostic = async () => {
    if (exportingBackup) return;
    if (Platform.OS !== 'android') {
      Alert.alert('Chưa hỗ trợ', 'Xuất thư mục dữ liệu trực tiếp hiện chỉ hỗ trợ trên Android.');
      return;
    }
    setExportingBackup(true);
    setExportProgress({ done: 0, total: paperCount, copied: 0, missing: 0 });
    try {
      const [exams, papers, latestSettings] = await Promise.all([
        loadExams(),
        loadAllPapers(),
        loadSettings(),
      ]);
      const result = await exportDiagnosticBackup(exams, papers, latestSettings, (p) => {
        setExportProgress({
          done: p.done,
          total: p.total,
          copied: p.copiedImages,
          missing: p.missingImages,
        });
      });
      Alert.alert(
        'Đã xuất gói dữ liệu thành công',
        `Đã lưu ${result.examCount} kỳ thi và ${result.paperCount} bài chấm (diagnostic_dump.json).\nẢnh sao chép: ${result.copiedImages} • Thiếu file ảnh: ${result.missingImages}.`
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') {
        return;
      }
      Alert.alert(
        'Lỗi xuất dữ liệu',
        err instanceof Error ? err.message : 'Không thể xuất gói dữ liệu chẩn đoán.'
      );
    } finally {
      setExportingBackup(false);
    }
  };

  const handleCheckOta = async () => {
    if (checkingOta || downloadingApk) return;
    setCheckingOta(true);
    try {
      const res = await checkForOtaUpdate();
      setOtaResult(res);

      if (res.status === 'updated') {
        Alert.alert('Đã sẵn sàng bản cập nhật OTA', res.message, [
          { text: 'Để sau', style: 'cancel' },
          { text: 'Khởi động lại ngay', onPress: () => applyOtaUpdateNow() },
        ]);
      } else if (res.status === 'update_available') {
        if (Platform.OS === 'android' && res.apkDownloadUrl) {
          const apkUrl = res.apkDownloadUrl;
          const tag = res.latestReleaseTag || 'latest';
          Alert.alert(
            `Có phiên bản mới ${tag}`,
            'Bạn muốn tải về và cài đặt trực tiếp ngay trong ứng dụng không?',
            [
              { text: 'Để sau', style: 'cancel' },
              {
                text: 'Tải & Cài đặt ngay',
                onPress: () => handleInstallApk(apkUrl, tag),
              },
            ]
          );
        } else if (res.latestReleaseUrl) {
          const releaseUrl = res.latestReleaseUrl;
          Alert.alert('Có bản phát hành mới', res.message, [
            { text: 'Đóng', style: 'cancel' },
            { text: 'Mở GitHub Releases', onPress: () => openExternalUrl(releaseUrl) },
          ]);
        }
      }
    } catch {
      setOtaResult({
        status: 'error',
        currentVersion: versionInfo.version,
        message: 'Không thể kiểm tra cập nhật lúc này. Vui lòng thử lại sau.',
      });
    } finally {
      setCheckingOta(false);
    }
  };

  const otaStatusIcon =
    otaResult?.status === 'updated' || otaResult?.status === 'up_to_date'
      ? 'checkmark-circle'
      : otaResult?.status === 'error'
        ? 'alert-circle'
        : 'information-circle';

  const otaStatusIconColor =
    otaResult?.status === 'updated' || otaResult?.status === 'up_to_date'
      ? COLORS.successDark
      : otaResult?.status === 'error'
        ? COLORS.dangerDark
        : COLORS.primaryDark;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 16}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.content}
        >
          <View style={styles.headerRow}>
            <Text style={styles.screenTitle}>Cài đặt & OTA</Text>
            {savedToast && (
              <View style={styles.savedPill}>
                <Ionicons name="checkmark" size={13} color={COLORS.successDark} />
                <Text style={styles.savedPillText}>Đã lưu</Text>
              </View>
            )}
          </View>

          <LinearGradient colors={COLORS.heroGradient} style={styles.brandCard}>
            <Image source={require('../../assets/icon.png')} style={styles.logo} />
            <View style={styles.brandInfo}>
              <Text style={styles.appName} numberOfLines={1}>
                Chấm bài tự động
              </Text>
              <Text style={styles.versionText} numberOfLines={1}>
                Phiên bản {versionInfo.version} • Kênh: {versionInfo.channel}
              </Text>
              <Text style={styles.updateIdText} numberOfLines={1} ellipsizeMode="middle">
                Mã gói: {versionInfo.updateId}
              </Text>
            </View>
          </LinearGradient>

          {/* OTA Update Card */}
          <Card mode="elevated" elevation={1} style={styles.card}>
            <Card.Content style={styles.cardContent}>
              <View style={styles.cardTitleRow}>
                <Ionicons name="cloud-download-outline" size={20} color={COLORS.primary} />
                <Text style={styles.cardTitle}>Cập nhật OTA tự động</Text>
              </View>
              <Text style={styles.cardDesc}>
                Nhận bản nâng cấp giao diện, thuật toán OMR và mẫu phiếu mới qua mạng mà không cần
                gỡ cài đặt ứng dụng.
              </Text>

              {otaResult && (
                <View
                  style={[
                    styles.otaStatusBox,
                    (otaResult.status === 'updated' || otaResult.status === 'up_to_date') &&
                      styles.otaStatusSuccess,
                    otaResult.status === 'error' && styles.otaStatusError,
                  ]}
                >
                  <Ionicons name={otaStatusIcon} size={18} color={otaStatusIconColor} />
                  <Text style={styles.otaStatusText}>{otaResult.message}</Text>
                </View>
              )}

              {downloadingApk && (
                <View style={styles.progressWrap}>
                  <Text style={styles.progressLabel}>
                    Đang tải bản cập nhật {otaResult?.latestReleaseTag || ''}... {downloadPct}%
                  </Text>
                  <ProgressBar
                    progress={downloadPct / 100}
                    color={COLORS.primary}
                    style={styles.progressBar}
                  />
                </View>
              )}

              {otaResult?.status === 'update_available' &&
                Platform.OS === 'android' &&
                otaResult.apkDownloadUrl && (
                  <Button
                    mode="contained"
                    icon="download"
                    loading={downloadingApk}
                    disabled={downloadingApk}
                    buttonColor={COLORS.successDark}
                    style={[styles.otaBtn, { marginBottom: SPACING.sm }]}
                    contentStyle={styles.otaBtnContent}
                    labelStyle={styles.otaBtnLabel}
                    onPress={() =>
                      handleInstallApk(
                        otaResult.apkDownloadUrl!,
                        otaResult.latestReleaseTag || 'latest'
                      )
                    }
                  >
                    {downloadingApk
                      ? `Đang tải (${downloadPct}%)...`
                      : `Tải & Cài đặt ${otaResult.latestReleaseTag || ''}`}
                  </Button>
                )}

              <Button
                mode={
                  otaResult?.status === 'update_available' && otaResult.apkDownloadUrl
                    ? 'outlined'
                    : 'contained'
                }
                icon="refresh"
                loading={checkingOta}
                disabled={checkingOta || downloadingApk}
                style={styles.otaBtn}
                contentStyle={styles.otaBtnContent}
                labelStyle={styles.otaBtnLabel}
                onPress={handleCheckOta}
              >
                {checkingOta ? 'Đang kiểm tra bản mới...' : 'Kiểm tra cập nhật'}
              </Button>

              <Button
                mode="text"
                icon="github"
                compact
                textColor={COLORS.textSecondary}
                style={styles.githubLinkBtn}
                labelStyle={styles.githubLinkLabel}
                onPress={() => openExternalUrl(`https://github.com/${versionInfo.githubRepo}`)}
              >
                github.com/{versionInfo.githubRepo}
              </Button>
            </Card.Content>
          </Card>

          {/* Diagnostic Backup & Export Card */}
          <Card mode="elevated" elevation={1} style={styles.card}>
            <Card.Content style={styles.cardContent}>
              <View style={styles.cardTitleRow}>
                <Ionicons name="folder-open-outline" size={20} color={COLORS.primary} />
                <Text style={styles.cardTitle}>Sao lưu & Xuất gói chẩn đoán</Text>
              </View>
              <Text style={styles.cardDesc}>
                Hiện có {examCount} kỳ thi và {paperCount} bài đã chấm. Xuất toàn bộ dữ liệu JSON và
                ảnh bài làm ra thư mục bạn chọn (ví dụ Download/ChamBai) để sao lưu hoặc kiểm tra lỗi.
              </Text>

              {exportingBackup && (
                <View style={styles.progressWrap}>
                  <Text style={styles.progressLabel}>
                    Đang xuất bài {exportProgress.done}/{exportProgress.total} (ảnh:{' '}
                    {exportProgress.copied}, thiếu: {exportProgress.missing})...
                  </Text>
                  <ProgressBar
                    progress={
                      exportProgress.total > 0 ? exportProgress.done / exportProgress.total : 0
                    }
                    color={COLORS.successDark}
                    style={styles.progressBar}
                  />
                </View>
              )}

              <Button
                mode="contained-tonal"
                icon="content-save-move-outline"
                loading={exportingBackup}
                disabled={exportingBackup || downloadingApk}
                style={styles.otaBtn}
                contentStyle={styles.otaBtnContent}
                labelStyle={styles.otaBtnLabel}
                onPress={handleExportDiagnostic}
              >
                {exportingBackup
                  ? `Đang xuất (${exportProgress.done}/${exportProgress.total})...`
                  : `Xuất gói dữ liệu (${paperCount} bài)`}
              </Button>
            </Card.Content>
          </Card>

          {/* Grading Preferences */}
          <Card mode="elevated" elevation={1} style={styles.card}>
            <Card.Content style={styles.cardContent}>
              <View style={styles.cardTitleRow}>
                <Ionicons name="options-outline" size={20} color={COLORS.primary} />
                <Text style={styles.cardTitle}>Tùy chọn chấm bài</Text>
              </View>

              <View style={styles.switchRow}>
                <View style={styles.switchTextWrap}>
                  <Text style={styles.switchTitle}>Rung phản hồi khi chấm xong</Text>
                  <Text style={styles.switchDesc}>
                    Rung nhẹ xác nhận mỗi khi quét thành công 1 phiếu
                  </Text>
                </View>
                <Switch
                  value={settings.hapticsEnabled}
                  onValueChange={(v) => updateImmediate('hapticsEnabled', v)}
                  color={COLORS.primary}
                />
              </View>

              <Divider style={styles.rowDivider} />

              <View style={styles.switchRow}>
                <View style={styles.switchTextWrap}>
                  <Text style={styles.switchTitle}>Đọc to điểm bằng giọng nói (TTS)</Text>
                  <Text style={styles.switchDesc}>
                    Đọc điểm tiếng Việt ngay khi chấm xong mỗi phiếu
                  </Text>
                  <Button
                    mode="contained-tonal"
                    icon="volume-high"
                    compact
                    style={styles.ttsTestBtn}
                    contentStyle={styles.ttsTestBtnContent}
                    labelStyle={styles.ttsTestBtnLabel}
                    onPress={() => speakScoreVietnamese(8.75)}
                  >
                    Nghe thử
                  </Button>
                </View>
                <Switch
                  value={settings.soundEnabled}
                  onValueChange={(v) => updateImmediate('soundEnabled', v)}
                  color={COLORS.primary}
                />
              </View>

              <Divider style={styles.rowDivider} />

              <View style={styles.switchRow}>
                <View style={styles.switchTextWrap}>
                  <Text style={styles.switchTitle}>Tự động quét khi khóa mốc</Text>
                  <Text style={styles.switchDesc}>
                    Tự chụp & chấm ngay khi camera khóa đủ mốc định vị giống UnT
                  </Text>
                </View>
                <Switch
                  value={settings.autoCapture}
                  onValueChange={(v) => updateImmediate('autoCapture', v)}
                  color={COLORS.primary}
                />
              </View>

              <Divider style={styles.rowDivider} />

              <View style={styles.inputsWrap}>
                <TextInput
                  mode="outlined"
                  label="Tên trường mặc định"
                  value={settings.schoolName}
                  onChangeText={(v) => updateTextField('schoolName', v)}
                  onBlur={flushTextField}
                  placeholder="Trường THPT Lê Hoàng Chiếu"
                  returnKeyType="next"
                  outlineStyle={styles.inputOutline}
                  style={styles.input}
                />

                <TextInput
                  mode="outlined"
                  label="Họ tên giáo viên"
                  value={settings.teacherName}
                  onChangeText={(v) => updateTextField('teacherName', v)}
                  onBlur={flushTextField}
                  placeholder="Nhập tên giáo viên (tùy chọn)"
                  returnKeyType="done"
                  outlineStyle={styles.inputOutline}
                  style={styles.input}
                />
              </View>
            </Card.Content>
          </Card>

          <Text style={styles.footerNote}>
            Phát triển cho Trường THPT Lê Hoàng Chiếu • Chấm trắc nghiệm OMR ngoại tuyến
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xxl + SPACING.md,
    gap: SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.xs,
  },
  screenTitle: { ...TYPOGRAPHY.screenTitle, color: COLORS.text },
  savedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.successLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  savedPillText: { ...TYPOGRAPHY.badge, color: COLORS.successDark },
  brandCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: RADIUS.lg,
    padding: LAYOUT.cardPadding,
    ...SHADOWS.md,
  },
  logo: {
    width: 54,
    height: 54,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  brandInfo: { flex: 1 },
  appName: { color: COLORS.textInverse, fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  versionText: { color: COLORS.heroTextMuted, fontSize: 13, fontWeight: '500', marginTop: 2 },
  updateIdText: { color: COLORS.heroTextSubtle, fontSize: 11, opacity: 0.85, marginTop: 3 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardContent: {
    paddingVertical: LAYOUT.cardPadding,
    paddingHorizontal: LAYOUT.cardPadding,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  cardTitle: { ...TYPOGRAPHY.cardTitle, fontWeight: '800', color: COLORS.text },
  cardDesc: { ...TYPOGRAPHY.bodySmall, color: COLORS.textSecondary, marginBottom: 14 },
  otaStatusBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: COLORS.primarySoft,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  otaStatusSuccess: { backgroundColor: COLORS.successLight },
  otaStatusError: { backgroundColor: COLORS.dangerLight },
  otaStatusText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '600', color: COLORS.text },
  progressWrap: { marginBottom: SPACING.md, gap: 6 },
  progressLabel: { fontSize: 12.5, fontWeight: '700', color: COLORS.primaryDark },
  progressBar: { height: 8, borderRadius: 4, backgroundColor: COLORS.primaryLight },
  otaBtn: {
    borderRadius: RADIUS.md,
  },
  otaBtnContent: {
    height: 44,
  },
  otaBtnLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  githubLinkBtn: {
    marginTop: SPACING.xs,
    alignSelf: 'center',
  },
  githubLinkLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: 8,
  },
  switchTextWrap: { flex: 1 },
  switchTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  switchDesc: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, marginTop: 2 },
  ttsTestBtn: {
    alignSelf: 'flex-start',
    marginTop: SPACING.sm,
    borderRadius: RADIUS.sm,
  },
  ttsTestBtnContent: {
    height: 32,
  },
  ttsTestBtnLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginVertical: 0,
  },
  rowDivider: {
    backgroundColor: COLORS.borderLight,
    marginVertical: 4,
  },
  inputsWrap: {
    marginTop: SPACING.md,
    gap: SPACING.md,
  },
  input: {
    backgroundColor: COLORS.surface,
    fontSize: 14,
  },
  inputOutline: {
    borderRadius: RADIUS.md,
  },
  footerNote: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingHorizontal: SPACING.md,
  },
});
