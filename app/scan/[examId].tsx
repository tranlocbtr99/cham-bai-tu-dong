import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { Button, Surface } from 'react-native-paper';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import {
  addGradedPaper,
  loadAllPapers,
  loadExams,
  loadSettings,
  lookupStudentBySbd,
  saveAllPapers,
} from '@/storage/storage';
import { getTemplateById } from '@/omr/templates';
import {
  detectLiveCornerBoxes,
  getUprightRotationFromFiducials,
  gradeRawResult,
  LiveCornerDetectionResult,
  readSheetFromJpeg,
  rotateOverlaysAndDimensions,
} from '@/omr/omrEngine';

const EMPTY_CORNERS: LiveCornerDetectionResult = {
  tl: { locked: false },
  tr: { locked: false },
  bl: { locked: false },
  br: { locked: false },
  lockedCount: 0,
  allLocked: false,
};
import { speakScoreVietnamese } from '@/services/speechService';
import { Exam, GradedPaper } from '@/types';
import { AnnotatedSheetView } from '@/components/AnnotatedSheetView';

function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function exifOrientationToAngle(exifOrientation: unknown): number | null {
  const num = Number(exifOrientation);
  if (num === 1) return 0;
  if (num === 6) return 90;
  if (num === 3) return 180;
  if (num === 8) return 270;
  return null;
}

async function persistPaperImage(tempUri: string, paperId: string): Promise<string> {
  if (!FileSystem.documentDirectory) return tempUri;
  try {
    const dir = `${FileSystem.documentDirectory}papers/`;
    const dirInfo = await FileSystem.getInfoAsync(dir);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
    const dest = `${dir}${paperId}.jpg`;
    await FileSystem.copyAsync({ from: tempUri, to: dest });
    return dest;
  } catch {
    return tempUri;
  }
}

export default function ScanScreen() {
  const { examId } = useLocalSearchParams<{ examId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraView>(null);
  const processingRef = useRef(false);
  const autoTickBusyRef = useRef(false);

  const [permission, requestPermission] = useCameraPermissions();
  const [exam, setExam] = useState<Exam | null>(null);
  const [selectedCodeIdx, setSelectedCodeIdx] = useState(0);
  const [torch, setTorch] = useState(false);
  const [autoScan, setAutoScan] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFocused, setIsFocused] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [hapticsEnabled, setHapticsEnabled] = useState(true);
  const [gradedResult, setGradedResult] = useState<GradedPaper | null>(null);
  const [sessionCount, setSessionCount] = useState(0);
  const [cornerState, setCornerState] = useState<LiveCornerDetectionResult>(EMPTY_CORNERS);

  // Refs prevent stale closures inside async camera ticks without remounting CameraView
  const examRef = useRef<Exam | null>(null);
  const selectedCodeIdxRef = useRef(0);
  const hapticsEnabledRef = useRef(true);
  const soundEnabledRef = useRef(true);

  useEffect(() => {
    examRef.current = exam;
  }, [exam]);

  useEffect(() => {
    selectedCodeIdxRef.current = selectedCodeIdx;
  }, [selectedCodeIdx]);

  useEffect(() => {
    hapticsEnabledRef.current = hapticsEnabled;
  }, [hapticsEnabled]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Quick inline SBD editing inside giant score card
  const [editingSbd, setEditingSbd] = useState(false);
  const [sbdDraft, setSbdDraft] = useState('');

  const closeResultModal = useCallback(() => {
    setGradedResult(null);
    setCornerState(EMPTY_CORNERS);
  }, []);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      if (examId) {
        loadExams().then((list) => {
          const found = list.find((e) => e.id === examId) || null;
          setExam(found);
          if (found) {
            setSelectedCodeIdx((prev) => (prev >= found.answerKeys.length ? 0 : prev));
          }
        });
      }
      loadSettings().then((s) => {
        setHapticsEnabled(s.hapticsEnabled);
        setAutoScan(s.autoCapture);
        setSoundEnabled(s.soundEnabled);
      });
      return () => {
        setIsFocused(false);
        setTorch(false);
      };
    }, [examId])
  );

  useEffect(() => {
    return () => {
      setTorch(false);
    };
  }, []);

  /**
   * Normalizes a camera capture to upright portrait in a single ImageManipulator pass.
   * On Android, ExpoCameraView's OrientationEventListener drifts between 0°/90°/180°/270°
   * when the phone is held flat over a desk; using photo.exif.Orientation eliminates that
   * drift deterministically. Layer 2 (getUprightRotationFromFiducials) further guarantees
   * 0° upright display after OMR locks all sheet anchors.
   */
  const prepareImageForOmr = async (
    uri: string,
    targetWidth: number,
    compress: number,
    fromCamera: boolean,
    exifOrientation?: unknown
  ) => {
    const actions: ImageManipulator.Action[] = [];

    if (fromCamera && Platform.OS === 'android') {
      const exifAngle = exifOrientationToAngle(exifOrientation);
      if (exifAngle !== null) {
        const extraRotate = (90 - exifAngle + 360) % 360;
        if (extraRotate !== 0) {
          actions.push({ rotate: extraRotate });
        }
      }
    }

    actions.push({ resize: { width: targetWidth } });

    let manipulated = await ImageManipulator.manipulateAsync(uri, actions, {
      compress,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });

    // Safe fallback only if OEM did not supply EXIF Orientation
    if (
      fromCamera &&
      Platform.OS === 'android' &&
      exifOrientationToAngle(exifOrientation) === null &&
      manipulated.width > manipulated.height
    ) {
      manipulated = await ImageManipulator.manipulateAsync(
        manipulated.uri,
        [{ rotate: 270 }, { resize: { width: targetWidth } }],
        { compress, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );
    }

    return manipulated;
  };

  const finalizeGradedPaper = useCallback(async (paper: GradedPaper) => {
    const activeExam = examRef.current;
    if (activeExam) {
      const studentMatch = lookupStudentBySbd(activeExam, paper.studentSbd);
      if (studentMatch) {
        paper.studentName = studentMatch.fullName;
      }
    }

    await addGradedPaper(paper);
    setSessionCount((c) => c + 1);
    setEditingSbd(false);
    setSbdDraft(paper.studentSbd);
    setGradedResult(paper);

    if (hapticsEnabledRef.current) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    if (soundEnabledRef.current) {
      speakScoreVietnamese(paper.score, paper.studentName);
    }
  }, []);

  const processImageUri = async (
    uri: string,
    resizeWidth = 1400,
    silentOnUnlock = false,
    fromCamera = true,
    alreadyLocked = false,
    exifOrientation?: unknown
  ) => {
    const activeExam = examRef.current;
    if (!activeExam) {
      if (!silentOnUnlock) {
        Alert.alert('Chưa tải xong kỳ thi', 'Vui lòng chờ một giây rồi thử lại.');
      }
      if (alreadyLocked) {
        processingRef.current = false;
        setProcessing(false);
      }
      return;
    }
    if (!alreadyLocked) {
      if (processingRef.current) return;
      processingRef.current = true;
    }
    if (!silentOnUnlock) setProcessing(true);

    try {
      const manipulated = await prepareImageForOmr(
        uri,
        resizeWidth,
        silentOnUnlock ? 0.85 : 0.9,
        fromCamera,
        exifOrientation
      );

      if (!manipulated.base64) {
        throw new Error('Không thể đọc dữ liệu ảnh JPEG.');
      }

      const bytes = base64ToUint8Array(manipulated.base64);
      const tpl = getTemplateById(activeExam.templateId);
      const { result, width, height } = readSheetFromJpeg(bytes, tpl);

      if (!result.fiducials.isLocked) {
        if (silentOnUnlock) return;
        throw new Error(
          result.fiducials.lockMessage ||
            'Không thể khóa các ô vuông định vị trên phiếu. Vui lòng chụp rõ toàn bộ tờ phiếu.'
        );
      }

      const safeIdx = Math.min(
        selectedCodeIdxRef.current,
        Math.max(0, activeExam.answerKeys.length - 1)
      );
      const matchedKey =
        (result.examCode
          ? activeExam.answerKeys.find((k) => k.examCode === result.examCode)
          : undefined) ||
        activeExam.answerKeys[safeIdx] ||
        activeExam.answerKeys[0];

      if (!matchedKey) {
        if (silentOnUnlock) return;
        throw new Error('Kỳ thi chưa có đáp án. Vui lòng nhập đáp án trước khi chấm.');
      }

      const paper = gradeRawResult(result, activeExam, matchedKey, {
        imageUri: manipulated.uri,
        imageWidth: width,
        imageHeight: height,
      });

      // Layer 2: guarantee 0° upright display + rotated overlays using detected fiducials
      const fixDeg = getUprightRotationFromFiducials(result.fiducials);
      if (fixDeg !== 0) {
        const rotated = await ImageManipulator.manipulateAsync(
          manipulated.uri,
          [{ rotate: fixDeg }],
          { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG }
        );
        const transformed = rotateOverlaysAndDimensions(paper.overlays, width, height, fixDeg);
        paper.imageUri = rotated.uri;
        paper.imageWidth = transformed.width;
        paper.imageHeight = transformed.height;
        paper.overlays = transformed.overlays;
      }

      if (paper.imageUri) {
        paper.imageUri = await persistPaperImage(paper.imageUri, paper.id);
      }

      await finalizeGradedPaper(paper);
    } catch (err) {
      if (!silentOnUnlock) {
        Alert.alert(
          'Không thể nhận diện phiếu',
          err instanceof Error
            ? err.message
            : 'Vui lòng giữ điện thoại thẳng, đủ sáng và thấy rõ các ô vuông định vị.'
        );
      }
    } finally {
      processingRef.current = false;
      if (!silentOnUnlock) setProcessing(false);
    }
  };

  // Live 4-corner fiducial detection + auto-scan loop (900ms)
  useEffect(() => {
    if (
      !autoScan ||
      !isFocused ||
      Boolean(gradedResult) ||
      !permission?.granted ||
      !exam ||
      exam.answerKeys.length === 0
    ) {
      if (!autoScan) {
        setCornerState(EMPTY_CORNERS);
      }
      return;
    }

    const timer = setInterval(async () => {
      if (
        !cameraRef.current ||
        processingRef.current ||
        autoTickBusyRef.current ||
        Boolean(gradedResult)
      ) {
        return;
      }
      autoTickBusyRef.current = true;
      try {
        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.78,
          shutterSound: false,
          skipProcessing: false,
          exif: Platform.OS === 'android',
        });
        if (!photo?.uri || processingRef.current) return;

        const exifOrientation = photo.exif?.Orientation;
        const preview = await prepareImageForOmr(photo.uri, 720, 0.75, true, exifOrientation);
        if (!preview.base64 || processingRef.current) return;

        const corners = detectLiveCornerBoxes(base64ToUint8Array(preview.base64));
        setCornerState(corners);

        if (corners.allLocked && !processingRef.current) {
          await processImageUri(photo.uri, 1400, true, true, false, exifOrientation);
        }
      } catch (err) {
        console.warn('[AutoScan]', err);
      } finally {
        autoTickBusyRef.current = false;
      }
    }, 900);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoScan, isFocused, gradedResult, permission?.granted, exam]);

  const handleCapture = async () => {
    if (!cameraRef.current || processingRef.current || gradedResult) return;
    processingRef.current = true;
    setProcessing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        skipProcessing: false,
        exif: Platform.OS === 'android',
      });
      if (photo?.uri) {
        await processImageUri(photo.uri, 1400, false, true, true, photo.exif?.Orientation);
      } else {
        processingRef.current = false;
        setProcessing(false);
      }
    } catch {
      processingRef.current = false;
      setProcessing(false);
      Alert.alert('Lỗi camera', 'Không thể chụp ảnh, vui lòng thử lại.');
    }
  };

  const handlePickGallery = async () => {
    if (processingRef.current) return;
    if (!examRef.current) {
      Alert.alert('Chưa tải xong kỳ thi', 'Vui lòng thử lại sau giây lát.');
      return;
    }
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      });
      if (!res.canceled && res.assets?.[0]?.uri) {
        await processImageUri(res.assets[0].uri, 1400, false, false, false);
      }
    } catch {
      Alert.alert(
        'Không thể mở thư viện ảnh',
        'Vui lòng kiểm tra quyền truy cập ảnh trong Cài đặt.'
      );
    }
  };

  const handleSaveInlineSbd = async () => {
    if (!gradedResult) return;
    const nextSbd = sbdDraft.trim();
    const matchedStudent = lookupStudentBySbd(examRef.current, nextSbd);
    const nextName =
      matchedStudent?.fullName ||
      (nextSbd === gradedResult.studentSbd ? gradedResult.studentName : undefined);

    try {
      const all = await loadAllPapers();
      const updated = all.map((p) =>
        p.id === gradedResult.id ? { ...p, studentSbd: nextSbd, studentName: nextName } : p
      );
      await saveAllPapers(updated);
      setGradedResult({ ...gradedResult, studentSbd: nextSbd, studentName: nextName });
      setEditingSbd(false);
    } catch {
      Alert.alert('Lỗi', 'Không thể cập nhật SBD.');
    }
  };

  if (!permission) {
    return <View style={styles.darkContainer} />;
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.permissionWrap}>
        <StatusBar style="dark" />
        <View style={styles.permIconCircle}>
          <Ionicons name="camera-outline" size={44} color={COLORS.primary} />
        </View>
        <Text style={styles.permTitle}>Cần quyền truy cập Camera</Text>
        <Text style={styles.permDesc}>
          Cho phép ứng dụng sử dụng camera để quét phiếu trả lời trắc nghiệm nhanh chóng.
        </Text>
        <Button
          mode="contained"
          onPress={requestPermission}
          style={styles.permBtn}
          contentStyle={styles.permBtnContent}
          labelStyle={styles.permBtnLabel}
        >
          Cấp quyền Camera
        </Button>
        <Button mode="text" onPress={handlePickGallery} style={{ marginTop: 8 }}>
          Hoặc chọn ảnh từ thư viện
        </Button>
        <Button mode="text" textColor={COLORS.textSecondary} onPress={() => router.back()}>
          Quay lại
        </Button>
      </SafeAreaView>
    );
  }

  const tpl = exam ? getTemplateById(exam.templateId) : null;
  const torchActive = torch && isFocused && !gradedResult;

  return (
    <View style={styles.darkContainer}>
      <StatusBar style="light" />
      <View style={styles.hudColumn}>
        {/* Top Header Bar (above the 3:4 camera box) */}
        <SafeAreaView style={styles.topHud} edges={['top']}>
          <View style={styles.topBar}>
            <TouchableOpacity
              style={styles.iconCircle}
              onPress={() => router.back()}
              hitSlop={8}
            >
              <Ionicons name="close" size={24} color="#FFFFFF" />
            </TouchableOpacity>

            <View style={styles.hudTitleBox}>
              <Text style={styles.hudTitle} numberOfLines={1}>
                {tpl?.shortName || 'Chấm bài nhanh'}
              </Text>
              <Text style={styles.hudSub}>Đã chấm phiên này: {sessionCount} bài</Text>
            </View>

            <View style={styles.topRightActions}>
              <TouchableOpacity
                style={[styles.iconCircle, soundEnabled && styles.iconCircleSoundOn]}
                onPress={() => setSoundEnabled((s) => !s)}
                hitSlop={8}
              >
                <Ionicons
                  name={soundEnabled ? 'volume-high' : 'volume-mute'}
                  size={20}
                  color="#FFFFFF"
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.iconCircle, torchActive && styles.iconCircleActive]}
                onPress={() => setTorch((t) => !t)}
                hitSlop={8}
              >
                <Ionicons name={torchActive ? 'flash' : 'flash-outline'} size={20} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Auto-scan toggle + Exam Code Selector */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.codeStrip}
          >
            <TouchableOpacity
              style={[styles.autoPill, autoScan && styles.autoPillActive]}
              onPress={() => setAutoScan((a) => !a)}
              activeOpacity={0.75}
            >
              <Ionicons
                name={autoScan ? 'scan-circle' : 'hand-left-outline'}
                size={15}
                color="#FFFFFF"
              />
              <Text style={styles.autoPillText}>
                {autoScan ? 'Tự động quét: BẬT' : 'Tự động quét: TẮT'}
              </Text>
            </TouchableOpacity>

            {exam && exam.answerKeys.length > 0 && (
              <>
                <Text style={styles.codeStripLabel}>Mã đề:</Text>
                {exam.answerKeys.map((k, idx) => {
                  const active = idx === selectedCodeIdx;
                  return (
                    <TouchableOpacity
                      key={k.examCode}
                      style={[styles.codeChip, active && styles.codeChipActive]}
                      onPress={() => setSelectedCodeIdx(idx)}
                      activeOpacity={0.75}
                    >
                      {active && <Ionicons name="checkmark" size={13} color="#FFFFFF" />}
                      <Text style={styles.codeChipText}>{k.examCode}</Text>
                    </TouchableOpacity>
                  );
                })}
              </>
            )}
          </ScrollView>

          {exam && exam.answerKeys.length === 0 && (
            <TouchableOpacity
              style={styles.noKeyBanner}
              onPress={() => router.push({ pathname: '/exam/keys', params: { examId: exam.id } })}
            >
              <Ionicons name="warning-outline" size={16} color={COLORS.warning} />
              <Text style={styles.noKeyText}>Chưa có đáp án — Nhấn để nhập đáp án</Text>
            </TouchableOpacity>
          )}
        </SafeAreaView>

        {/* Tight 3:4 Portrait Camera Box (1-to-1 with captured photo corners like UnT) */}
        <View style={styles.cameraBox}>
          {isFocused && (
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing="back"
              ratio="4:3"
              enableTorch={torchActive}
            />
          )}

          <View
            style={[
              styles.cameraOverlay,
              autoScan && styles.cameraOverlayAuto,
              cornerState.allLocked && styles.cameraOverlayLocked,
            ]}
            pointerEvents="none"
          >
            {/* Top-center live mode & corner lock badge */}
            <View
              style={[
                styles.liveModeBadge,
                cornerState.allLocked && styles.liveModeBadgeLocked,
                !autoScan && styles.liveModeBadgeManual,
              ]}
            >
              <Text style={styles.liveModeBadgeText}>
                {autoScan
                  ? `Chế độ: Tự động • Khóa ${cornerState.lockedCount}/4 góc`
                  : 'Chế độ: Chụp tay'}
              </Text>
            </View>

            {/* 4 Corner Target Boxes (Red when unlocked, Green + snapped inner square when locked) */}
            {(
              [
                { key: 'tl', pos: styles.cornerBoxTL, state: cornerState.tl },
                { key: 'tr', pos: styles.cornerBoxTR, state: cornerState.tr },
                { key: 'bl', pos: styles.cornerBoxBL, state: cornerState.bl },
                { key: 'br', pos: styles.cornerBoxBR, state: cornerState.br },
              ] as const
            ).map(({ key, pos, state }) => {
              const snapLeft = Math.round(((state.rx ?? 0.5) * 74) - 9);
              const snapTop = Math.round(((state.ry ?? 0.5) * 74) - 9);
              const clampedLeft = Math.max(2, Math.min(52, snapLeft));
              const clampedTop = Math.max(2, Math.min(52, snapTop));
              return (
                <View
                  key={key}
                  style={[
                    styles.cornerBox,
                    pos,
                    state.locked ? styles.cornerBoxLocked : styles.cornerBoxUnlocked,
                  ]}
                >
                  {state.locked && (
                    <View
                      style={[
                        styles.cornerSnapSquare,
                        { left: clampedLeft, top: clampedTop },
                      ]}
                    />
                  )}
                </View>
              );
            })}

            <View style={styles.guideBadge}>
              <Text style={styles.guideBadgeText}>
                {processing
                  ? 'Đang chấm bài...'
                  : cornerState.allLocked
                  ? 'Đã khóa 4/4 góc — Đang chấm!'
                  : 'Canh 4 ô vuông đen vào 4 khung góc'}
              </Text>
            </View>
          </View>
        </View>

        {/* Bottom Control Bar (below the 3:4 camera box) */}
        <SafeAreaView style={styles.bottomHud} edges={['bottom']}>
          <View style={styles.bottomControlsRow}>
            <TouchableOpacity
              style={[styles.sideBtn, processing && styles.sideBtnDisabled]}
              onPress={handlePickGallery}
              disabled={processing}
            >
              <Ionicons name="images-outline" size={24} color="#FFFFFF" />
              <Text style={styles.sideBtnLabel}>Thư viện</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.shutterOuter}
              onPress={handleCapture}
              disabled={processing}
              activeOpacity={0.8}
            >
              <View style={styles.shutterInner}>
                {processing ? (
                  <ActivityIndicator color={COLORS.primary} size="large" />
                ) : (
                  <Ionicons name="scan" size={30} color={COLORS.primary} />
                )}
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sideBtn, processing && styles.sideBtnDisabled]}
              onPress={() => exam && router.push(`/exam/${exam.id}`)}
              disabled={processing}
            >
              <Ionicons name="list-outline" size={24} color="#FFFFFF" />
              <Text style={styles.sideBtnLabel}>Bảng điểm</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.bottomTip}>
            Đưa sát phiếu để 4 ô vuông đen nằm gọn trong 4 khung góc
          </Text>
        </SafeAreaView>
      </View>

      {/* Instant Giant Score Overlay directly on camera screen */}
      <Modal
        visible={Boolean(gradedResult)}
        animationType="fade"
        transparent
        onRequestClose={closeResultModal}
      >
        <View style={styles.modalBackdrop}>
          <Surface style={styles.resultSheet} elevation={5}>
            <View style={styles.dragHandle} />
            {gradedResult &&
              (() => {
                const ratio =
                  gradedResult.maxScore > 0 ? gradedResult.score / gradedResult.maxScore : 0;
                const scoreColor =
                  ratio >= 0.8
                    ? COLORS.successDark
                    : ratio >= 0.65
                    ? COLORS.primaryDark
                    : ratio >= 0.5
                    ? COLORS.warningDark
                    : COLORS.dangerDark;
                const scoreBg =
                  ratio >= 0.8
                    ? COLORS.successLight
                    : ratio >= 0.65
                    ? COLORS.primarySoft
                    : ratio >= 0.5
                    ? COLORS.warningLight
                    : COLORS.dangerLight;
                const sbdIncomplete =
                  !gradedResult.studentSbd || gradedResult.studentSbd.length < 6;

                return (
                  <>
                    <ScrollView
                      contentContainerStyle={styles.resultScroll}
                      showsVerticalScrollIndicator={false}
                      keyboardShouldPersistTaps="handled"
                    >
                      {/* Hero Giant Score Card */}
                      <View style={[styles.giantScoreCard, { backgroundColor: scoreBg }]}>
                        <Text style={[styles.giantLabel, { color: scoreColor }]}>
                          ĐIỂM BÀI THI • MÃ ĐỀ {gradedResult.examCode}
                        </Text>
                        <View style={styles.giantScoreRow}>
                          <Text style={[styles.giantScoreNum, { color: scoreColor }]}>
                            {gradedResult.score.toFixed(2)}
                          </Text>
                          <Text style={[styles.giantScoreMax, { color: scoreColor }]}>
                            / {gradedResult.maxScore}
                          </Text>
                        </View>
                        <Text style={styles.giantStudentName} numberOfLines={1}>
                          {gradedResult.studentName ||
                            (gradedResult.studentSbd
                              ? `SBD: ${gradedResult.studentSbd}`
                              : 'Chưa rõ SBD')}
                        </Text>

                        {editingSbd ? (
                          <View style={styles.inlineSbdRow}>
                            <RNTextInput
                              style={styles.inlineSbdInput}
                              value={sbdDraft}
                              onChangeText={setSbdDraft}
                              placeholder="Nhập SBD..."
                              placeholderTextColor={COLORS.textMuted}
                              keyboardType="number-pad"
                              autoFocus
                              returnKeyType="done"
                              onSubmitEditing={handleSaveInlineSbd}
                            />
                            <TouchableOpacity
                              style={styles.inlineSbdSave}
                              onPress={handleSaveInlineSbd}
                            >
                              <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.inlineSbdCancel}
                              onPress={() => setEditingSbd(false)}
                            >
                              <Ionicons name="close" size={18} color={COLORS.textSecondary} />
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <TouchableOpacity
                            style={[
                              styles.sbdPillRow,
                              sbdIncomplete && styles.sbdPillRowWarn,
                            ]}
                            onPress={() => {
                              setSbdDraft(gradedResult.studentSbd);
                              setEditingSbd(true);
                            }}
                            activeOpacity={0.75}
                          >
                            <Text style={styles.giantStudentMeta}>
                              SBD: {gradedResult.studentSbd || 'Chưa nhận diện'}
                              {gradedResult.studentSbd.length > 0 &&
                              gradedResult.studentSbd.length < 6
                                ? ' (thiếu số)'
                                : ''}
                            </Text>
                            <Ionicons name="pencil" size={14} color={scoreColor} />
                            <Text style={[styles.editSbdLabel, { color: scoreColor }]}>
                              Sửa SBD
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>

                      <View style={styles.breakdownRow}>
                        <View style={styles.breakItem}>
                          <Text style={styles.breakLabel}>Phần I</Text>
                          <Text style={styles.breakVal}>{gradedResult.part1Score}đ</Text>
                          <Text style={styles.breakSub}>
                            {gradedResult.part1CorrectCount} đúng
                          </Text>
                        </View>
                        <View style={styles.breakItem}>
                          <Text style={styles.breakLabel}>Phần II</Text>
                          <Text style={styles.breakVal}>{gradedResult.part2Score}đ</Text>
                          <Text style={styles.breakSub}>
                            {gradedResult.part2CorrectSubCount} ý đúng
                          </Text>
                        </View>
                        <View style={styles.breakItem}>
                          <Text style={styles.breakLabel}>Phần III</Text>
                          <Text style={styles.breakVal}>{gradedResult.part3Score}đ</Text>
                          <Text style={styles.breakSub}>
                            {gradedResult.part3CorrectCount} đúng
                          </Text>
                        </View>
                      </View>

                      <AnnotatedSheetView
                        imageUri={gradedResult.imageUri}
                        imageWidth={gradedResult.imageWidth}
                        imageHeight={gradedResult.imageHeight}
                        overlays={gradedResult.overlays}
                      />

                      <View style={styles.legendRow}>
                        <View style={styles.legendItem}>
                          <View style={[styles.legendDot, { backgroundColor: COLORS.success }]} />
                          <Text style={styles.legendText}>Đúng</Text>
                        </View>
                        <View style={styles.legendItem}>
                          <View style={[styles.legendDot, { backgroundColor: COLORS.danger }]} />
                          <Text style={styles.legendText}>Sai</Text>
                        </View>
                        <View style={styles.legendItem}>
                          <View style={[styles.legendDot, { backgroundColor: COLORS.primary }]} />
                          <Text style={styles.legendText}>Đáp án đúng</Text>
                        </View>
                      </View>
                    </ScrollView>

                    <View
                      style={[
                        styles.modalFooter,
                        { paddingBottom: Math.max(insets.bottom, SPACING.md) },
                      ]}
                    >
                      <Button
                        mode="outlined"
                        onPress={() => {
                          const pid = gradedResult.id;
                          setGradedResult(null);
                          router.push(`/paper/${pid}`);
                        }}
                        style={styles.detailBtn}
                        contentStyle={styles.modalBtnContent}
                        labelStyle={styles.modalBtnLabel}
                      >
                        Sửa / Chi tiết
                      </Button>
                      <Button
                        mode="contained"
                        onPress={closeResultModal}
                        style={styles.nextBtn}
                        contentStyle={styles.modalBtnContent}
                        labelStyle={styles.modalBtnLabel}
                        icon={({ size, color }) => (
                          <Ionicons name="camera" size={size} color={color} />
                        )}
                      >
                        Chấm bài tiếp
                      </Button>
                    </View>
                  </>
                );
              })()}
          </Surface>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  darkContainer: { flex: 1, backgroundColor: '#000000' },
  hudColumn: { flex: 1, justifyContent: 'space-between' },
  permissionWrap: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  permIconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permTitle: { fontSize: 20, fontWeight: '800', color: COLORS.text, marginTop: 16 },
  permDesc: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  permBtn: { marginTop: 22, borderRadius: RADIUS.lg, minWidth: 200 },
  permBtnContent: { height: 48 },
  permBtnLabel: { fontSize: 15, fontWeight: '800' },
  topHud: {
    backgroundColor: '#0F172A',
    paddingBottom: 10,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: 6,
  },
  topRightActions: { flexDirection: 'row', gap: 8 },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleSoundOn: { backgroundColor: COLORS.primary },
  iconCircleActive: { backgroundColor: COLORS.warning },
  hudTitleBox: { alignItems: 'center', flex: 1, marginHorizontal: 8 },
  hudTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  hudSub: { color: '#CBD5E1', fontSize: 12, marginTop: 1 },
  codeStrip: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 10,
    gap: 8,
    alignItems: 'center',
  },
  autoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  autoPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: '#60A5FA',
  },
  autoPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  codeStripLabel: { color: '#E2E8F0', fontSize: 12, fontWeight: '700', marginLeft: 2 },
  codeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  codeChipActive: {
    backgroundColor: COLORS.success,
    borderColor: COLORS.success,
  },
  codeChipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  noKeyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 8,
    marginHorizontal: SPACING.lg,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(245, 158, 11, 0.22)',
  },
  noKeyText: { color: '#FEF3C7', fontSize: 12, fontWeight: '700' },
  cameraBox: {
    width: '100%',
    aspectRatio: 3 / 4,
    overflow: 'hidden',
    backgroundColor: '#000000',
    alignSelf: 'center',
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  cameraOverlayAuto: {
    borderColor: 'rgba(239, 68, 68, 0.55)',
  },
  cameraOverlayLocked: {
    borderColor: 'rgba(34, 197, 94, 0.95)',
    borderWidth: 2,
  },
  liveModeBadge: {
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  liveModeBadgeLocked: {
    backgroundColor: '#16A34A',
    borderColor: '#4ADE80',
  },
  liveModeBadgeManual: {
    backgroundColor: 'rgba(37, 99, 235, 0.85)',
    borderColor: '#93C5FD',
  },
  liveModeBadgeText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  cornerBox: {
    position: 'absolute',
    width: 74,
    height: 74,
    borderWidth: 3,
    borderRadius: 6,
  },
  cornerBoxUnlocked: {
    borderColor: '#EF4444',
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
  },
  cornerBoxLocked: {
    borderColor: '#22C55E',
    backgroundColor: 'rgba(34, 197, 94, 0.18)',
  },
  cornerBoxTL: { top: 6, left: 6 },
  cornerBoxTR: { top: 6, right: 6 },
  cornerBoxBL: { bottom: 6, left: 6 },
  cornerBoxBR: { bottom: 6, right: 6 },
  cornerSnapSquare: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderWidth: 2.5,
    borderColor: '#4ADE80',
    backgroundColor: 'rgba(34, 197, 94, 0.25)',
    borderRadius: 2,
  },
  guideBadge: {
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  guideBadgeText: { color: '#F8FAFC', fontSize: 12, fontWeight: '600' },
  bottomHud: {
    flex: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 10,
  },
  bottomControlsRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  bottomTip: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  sideBtn: { alignItems: 'center', gap: 4, width: 76 },
  sideBtnDisabled: { opacity: 0.45 },
  sideBtnLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  shutterOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'flex-end',
  },
  resultSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  resultScroll: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.md, paddingBottom: 16, gap: 12 },
  giantScoreCard: {
    borderRadius: RADIUS.xl,
    paddingVertical: 16,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  giantLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  giantScoreRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 2 },
  giantScoreNum: { fontSize: 56, fontWeight: '900', lineHeight: 62, letterSpacing: -1.5 },
  giantScoreMax: { fontSize: 20, fontWeight: '700', marginLeft: 4, opacity: 0.8 },
  giantStudentName: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.text,
    marginTop: 4,
  },
  sbdPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(255,255,255,0.65)',
  },
  sbdPillRowWarn: {
    borderWidth: 1,
    borderColor: COLORS.warning,
  },
  giantStudentMeta: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  editSbdLabel: { fontSize: 12, fontWeight: '800' },
  inlineSbdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    width: '100%',
    maxWidth: 260,
  },
  inlineSbdInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  inlineSbdSave: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineSbdCancel: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(255,255,255,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownRow: { flexDirection: 'row', gap: 8 },
  breakItem: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    padding: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  breakLabel: { fontSize: 11, color: COLORS.textSecondary, fontWeight: '600' },
  breakVal: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginTop: 2 },
  breakSub: { fontSize: 11, color: COLORS.textMuted },
  legendRow: { flexDirection: 'row', justifyContent: 'center', gap: 18 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 12, color: COLORS.textSecondary, fontWeight: '600' },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  detailBtn: { flex: 1, borderRadius: RADIUS.md },
  nextBtn: { flex: 1.5, borderRadius: RADIUS.md },
  modalBtnContent: { height: 46 },
  modalBtnLabel: { fontSize: 14, fontWeight: '800' },
});
