import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import { addGradedPaper, loadExams, loadSettings } from '@/storage/storage';
import { getTemplateById } from '@/omr/templates';
import { gradeRawResult, readSheetFromJpeg } from '@/omr/omrEngine';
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

export default function ScanScreen() {
  const { examId } = useLocalSearchParams<{ examId: string }>();
  const router = useRouter();
  const cameraRef = useRef<CameraView>(null);

  const [permission, requestPermission] = useCameraPermissions();
  const [exam, setExam] = useState<Exam | null>(null);
  const [selectedCodeIdx, setSelectedCodeIdx] = useState(0);
  const [torch, setTorch] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [hapticsEnabled, setHapticsEnabled] = useState(true);
  const [gradedResult, setGradedResult] = useState<GradedPaper | null>(null);
  const [sessionCount, setSessionCount] = useState(0);

  useEffect(() => {
    if (!examId) return;
    loadExams().then((list) => {
      setExam(list.find((e) => e.id === examId) || null);
    });
    loadSettings().then((s) => setHapticsEnabled(s.hapticsEnabled));
  }, [examId]);

  const processImageUri = async (uri: string) => {
    if (!exam) return;
    setProcessing(true);
    try {
      const manipulated = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: 900 } }],
        { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );

      if (!manipulated.base64) {
        throw new Error('Không thể đọc dữ liệu ảnh JPEG.');
      }

      const bytes = base64ToUint8Array(manipulated.base64);
      const tpl = getTemplateById(exam.templateId);
      const { result, width, height } = readSheetFromJpeg(bytes, tpl);

      // Pick answer key: prefer auto-detected examCode if template has grid, else selected pill
      const matchedKey =
        (result.examCode
          ? exam.answerKeys.find((k) => k.examCode === result.examCode)
          : undefined) ||
        exam.answerKeys[selectedCodeIdx] ||
        exam.answerKeys[0];

      if (!matchedKey) {
        throw new Error('Kỳ thi chưa có đáp án. Vui lòng nhập đáp án trước khi chấm.');
      }

      const paper = gradeRawResult(result, exam, matchedKey, {
        imageUri: manipulated.uri,
        imageWidth: width,
        imageHeight: height,
      });

      await addGradedPaper(paper);
      setSessionCount((c) => c + 1);
      setGradedResult(paper);

      if (hapticsEnabled) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    } catch (err) {
      Alert.alert(
        'Không thể nhận diện phiếu',
        err instanceof Error
          ? err.message
          : 'Vui lòng giữ điện thoại thẳng, đủ sáng và thấy rõ các ô vuông định vị.'
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleCapture = async () => {
    if (!cameraRef.current || processing) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        skipProcessing: false,
      });
      if (photo?.uri) {
        await processImageUri(photo.uri);
      }
    } catch {
      Alert.alert('Lỗi camera', 'Không thể chụp ảnh, vui lòng thử lại.');
    }
  };

  const handlePickGallery = async () => {
    if (processing) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.9,
    });
    if (!res.canceled && res.assets[0]?.uri) {
      await processImageUri(res.assets[0].uri);
    }
  };

  if (!permission) {
    return <View style={styles.darkContainer} />;
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.permissionWrap}>
        <Ionicons name="camera-outline" size={56} color={COLORS.primary} />
        <Text style={styles.permTitle}>Cần quyền truy cập Camera</Text>
        <Text style={styles.permDesc}>
          Cho phép Chấm bài tự động sử dụng camera để quét phiếu trả lời trắc nghiệm nhanh chóng.
        </Text>
        <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
          <Text style={styles.permBtnText}>Cấp quyền Camera</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.permSecondary} onPress={handlePickGallery}>
          <Text style={styles.permSecondaryText}>Hoặc chọn ảnh từ thư viện</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const tpl = exam ? getTemplateById(exam.templateId) : null;

  return (
    <View style={styles.darkContainer}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
      />

      {/* Top HUD */}
      <SafeAreaView style={styles.topHud} edges={['top']}>
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.iconCircle} onPress={() => router.back()}>
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.hudTitleBox}>
            <Text style={styles.hudTitle} numberOfLines={1}>
              {tpl?.shortName || 'Chấm bài nhanh'}
            </Text>
            <Text style={styles.hudSub}>Đã chấm phiên này: {sessionCount} bài</Text>
          </View>

          <TouchableOpacity
            style={[styles.iconCircle, torch && styles.iconCircleActive]}
            onPress={() => setTorch((t) => !t)}
          >
            <Ionicons name={torch ? 'flash' : 'flash-outline'} size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Quick Exam Code Selector (important for LHC handwritten Mã đề) */}
        {exam && exam.answerKeys.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.codeStrip}
          >
            <Text style={styles.codeStripLabel}>Mã đề:</Text>
            {exam.answerKeys.map((k, idx) => {
              const active = idx === selectedCodeIdx;
              return (
                <TouchableOpacity
                  key={k.examCode}
                  style={[styles.codeChip, active && styles.codeChipActive]}
                  onPress={() => setSelectedCodeIdx(idx)}
                >
                  <Text style={[styles.codeChipText, active && styles.codeChipTextActive]}>
                    {k.examCode}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </SafeAreaView>

      {/* Alignment Viewfinder Guide */}
      <View style={styles.guideOverlay} pointerEvents="none">
        <View style={styles.guideFrame}>
          <View style={[styles.corner, styles.cornerTL]} />
          <View style={[styles.corner, styles.cornerTR]} />
          <View style={[styles.corner, styles.cornerBL]} />
          <View style={[styles.corner, styles.cornerBR]} />
          <View style={styles.guideBadge}>
            <Text style={styles.guideBadgeText}>
              Đưa toàn bộ phiếu vào khung • Thấy rõ các ô vuông đen
            </Text>
          </View>
        </View>
      </View>

      {/* Bottom Controls */}
      <SafeAreaView style={styles.bottomHud} edges={['bottom']}>
        <TouchableOpacity style={styles.galleryBtn} onPress={handlePickGallery}>
          <Ionicons name="images-outline" size={24} color="#FFFFFF" />
          <Text style={styles.galleryLabel}>Thư viện</Text>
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
          style={styles.galleryBtn}
          onPress={() => exam && router.push(`/exam/${exam.id}`)}
        >
          <Ionicons name="list-outline" size={24} color="#FFFFFF" />
          <Text style={styles.galleryLabel}>Bảng điểm</Text>
        </TouchableOpacity>
      </SafeAreaView>

      {/* Instant Graded Result Modal */}
      <Modal
        visible={Boolean(gradedResult)}
        animationType="slide"
        transparent
        onRequestClose={() => setGradedResult(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.resultSheet}>
            {gradedResult && (
              <ScrollView contentContainerStyle={styles.resultScroll}>
                <View style={styles.resultTop}>
                  <View>
                    <Text style={styles.resultLabel}>KẾT QUẢ CHẤM NHANH</Text>
                    <Text style={styles.resultSbd}>
                      SBD: {gradedResult.studentSbd || 'Chưa nhận diện'} • Mã đề{' '}
                      {gradedResult.examCode}
                    </Text>
                  </View>
                  <View style={styles.bigScorePill}>
                    <Text style={styles.bigScoreText}>{gradedResult.score.toFixed(2)}</Text>
                    <Text style={styles.bigScoreMax}>/{gradedResult.maxScore}</Text>
                  </View>
                </View>

                <View style={styles.breakdownRow}>
                  <View style={styles.breakItem}>
                    <Text style={styles.breakLabel}>Phần I</Text>
                    <Text style={styles.breakVal}>{gradedResult.part1Score}đ</Text>
                    <Text style={styles.breakSub}>{gradedResult.part1CorrectCount} đúng</Text>
                  </View>
                  <View style={styles.breakItem}>
                    <Text style={styles.breakLabel}>Phần II</Text>
                    <Text style={styles.breakVal}>{gradedResult.part2Score}đ</Text>
                    <Text style={styles.breakSub}>{gradedResult.part2CorrectSubCount} ý đúng</Text>
                  </View>
                  <View style={styles.breakItem}>
                    <Text style={styles.breakLabel}>Phần III</Text>
                    <Text style={styles.breakVal}>{gradedResult.part3Score}đ</Text>
                    <Text style={styles.breakSub}>{gradedResult.part3CorrectCount} đúng</Text>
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

                <View style={styles.modalActions}>
                  <TouchableOpacity
                    style={styles.detailBtn}
                    onPress={() => {
                      const pid = gradedResult.id;
                      setGradedResult(null);
                      router.push(`/paper/${pid}`);
                    }}
                  >
                    <Text style={styles.detailBtnText}>Xem chi tiết</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.nextBtn}
                    onPress={() => setGradedResult(null)}
                  >
                    <Ionicons name="camera" size={18} color="#FFFFFF" />
                    <Text style={styles.nextBtnText}>Chấm bài tiếp</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  darkContainer: { flex: 1, backgroundColor: '#000000' },
  permissionWrap: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  permTitle: { fontSize: 20, fontWeight: '800', color: COLORS.text, marginTop: 14 },
  permDesc: { fontSize: 14, color: COLORS.textSecondary, textAlign: 'center', marginTop: 8 },
  permBtn: {
    marginTop: 22,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 24,
    paddingVertical: 13,
    borderRadius: RADIUS.lg,
  },
  permBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  permSecondary: { marginTop: 14, padding: 10 },
  permSecondaryText: { color: COLORS.primary, fontWeight: '700', fontSize: 14 },
  topHud: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    paddingBottom: 10,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: 6,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleActive: { backgroundColor: COLORS.warning },
  hudTitleBox: { alignItems: 'center', flex: 1, marginHorizontal: 10 },
  hudTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  hudSub: { color: '#CBD5E1', fontSize: 12, marginTop: 1 },
  codeStrip: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 10,
    gap: 8,
    alignItems: 'center',
  },
  codeStripLabel: { color: '#E2E8F0', fontSize: 12, fontWeight: '700' },
  codeChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  codeChipActive: { backgroundColor: COLORS.success },
  codeChipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  codeChipTextActive: { color: '#FFFFFF' },
  guideOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 118,
  },
  guideFrame: {
    width: '100%',
    height: '100%',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.45)',
    borderRadius: 14,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 14,
  },
  corner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: '#38BDF8',
    borderWidth: 4,
  },
  cornerTL: { top: -2, left: -2, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 14 },
  cornerTR: { top: -2, right: -2, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: 14 },
  cornerBL: { bottom: -2, left: -2, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 14 },
  cornerBR: { bottom: -2, right: -2, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: 14 },
  guideBadge: {
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  guideBadgeText: { color: '#F8FAFC', fontSize: 12, fontWeight: '600' },
  bottomHud: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
  },
  galleryBtn: { alignItems: 'center', gap: 4, width: 72 },
  galleryLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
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
  },
  resultScroll: { padding: SPACING.xl, gap: 14, paddingBottom: 32 },
  resultTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resultLabel: { fontSize: 11, fontWeight: '800', color: COLORS.primary, letterSpacing: 0.6 },
  resultSbd: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginTop: 2 },
  bigScorePill: {
    flexDirection: 'row',
    alignItems: 'baseline',
    backgroundColor: COLORS.successLight,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.lg,
  },
  bigScoreText: { fontSize: 26, fontWeight: '900', color: COLORS.successDark },
  bigScoreMax: { fontSize: 13, fontWeight: '700', color: COLORS.successDark, marginLeft: 2 },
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
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  detailBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  detailBtnText: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  nextBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
  },
  nextBtnText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
});
