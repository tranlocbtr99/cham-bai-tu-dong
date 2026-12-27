import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, SegmentedButtons, Surface, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import { loadExams, regradeExamPapers, upsertExam } from '@/storage/storage';
import { getTemplateById } from '@/omr/templates';
import { extractAnswerKeyFromJpeg } from '@/omr/omrEngine';
import { AnswerKey, Exam, TrueFalseValue } from '@/types';

const SUB_ITEMS: ('a' | 'b' | 'c' | 'd')[] = ['a', 'b', 'c', 'd'];

function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function sanitizePart3Input(raw: string): string {
  // Keep only digits, minus, comma, dot; normalize dot to comma; max 4 chars for 4-col OMR grid
  const cleaned = raw.replace(/\./g, ',').replace(/[^0-9,-]/g, '');
  return cleaned.slice(0, 6);
}

function getPart3Error(val: string): string | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (trimmed.length > 4) return 'Tối đa 4 ký tự trên phiếu tô';
  if (!/^-?\d+(,\d+)?$/.test(trimmed)) {
    return 'Định dạng số không hợp lệ (VD: 7,25 hoặc -1,5)';
  }
  return null;
}

export default function AnswerKeysScreen() {
  const { examId } = useLocalSearchParams<{ examId: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  const [exam, setExam] = useState<Exam | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedCodeIdx, setSelectedCodeIdx] = useState(0);
  const [activePart, setActivePart] = useState<'p1' | 'p2' | 'p3'>('p1');
  const [quickPaste, setQuickPaste] = useState('');
  const [newCodeText, setNewCodeText] = useState('');
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scanningKey, setScanningKey] = useState(false);

  const allowLeaveRef = useRef(false);

  useEffect(() => {
    if (!examId) {
      setLoading(false);
      return;
    }
    loadExams()
      .then((list) => {
        const found = list.find((e) => e.id === examId) || null;
        setExam(found);
        if (found) {
          if (found.scoring.part1ActiveCount > 0) setActivePart('p1');
          else if (found.scoring.part2ActiveCount > 0) setActivePart('p2');
          else if (found.scoring.part3ActiveCount > 0) setActivePart('p3');
        }
      })
      .finally(() => setLoading(false));
  }, [examId]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e) => {
      if (!isDirty || allowLeaveRef.current) return;
      e.preventDefault();
      Alert.alert(
        'Chưa lưu đáp án',
        'Bạn có thay đổi chưa được lưu. Bạn muốn rời khỏi màn hình này?',
        [
          { text: 'Ở lại', style: 'cancel' },
          {
            text: 'Bỏ thay đổi',
            style: 'destructive',
            onPress: () => {
              allowLeaveRef.current = true;
              navigation.dispatch(e.data.action);
            },
          },
        ]
      );
    });
    return unsubscribe;
  }, [navigation, isDirty]);

  const safeIdx = exam ? Math.min(selectedCodeIdx, Math.max(0, exam.answerKeys.length - 1)) : 0;

  const currentKey: AnswerKey = exam?.answerKeys[safeIdx] || {
    examCode: '101',
    part1: {},
    part2: {},
    part3: {},
  };

  const partCounts = useMemo(() => {
    if (!exam) return { p1Filled: 0, p2Filled: 0, p3Filled: 0 };
    let p1Filled = 0;
    for (let q = 1; q <= exam.scoring.part1ActiveCount; q++) {
      if (currentKey.part1[q]) p1Filled++;
    }
    let p2Filled = 0;
    for (let q = 1; q <= exam.scoring.part2ActiveCount; q++) {
      const obj = currentKey.part2[q];
      if (obj && SUB_ITEMS.every((s) => obj[s] === 'T' || obj[s] === 'F')) p2Filled++;
    }
    let p3Filled = 0;
    for (let q = 1; q <= exam.scoring.part3ActiveCount; q++) {
      const val = (currentKey.part3[q] || '').trim();
      if (val && !getPart3Error(val)) p3Filled++;
    }
    return { p1Filled, p2Filled, p3Filled };
  }, [exam, currentKey]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!exam) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Không tìm thấy kỳ thi.</Text>
      </View>
    );
  }

  const updateKey = (updater: (k: AnswerKey) => AnswerKey) => {
    const nextKeys = [...exam.answerKeys];
    nextKeys[safeIdx] = updater({
      ...currentKey,
      part1: { ...currentKey.part1 },
      part2: { ...currentKey.part2 },
      part3: { ...currentKey.part3 },
    });
    setExam({ ...exam, answerKeys: nextKeys });
    setIsDirty(true);
  };

  const handleAddCode = () => {
    const code = newCodeText.trim();
    if (!code) return;
    if (exam.answerKeys.some((k) => k.examCode === code)) {
      Alert.alert('Trùng mã đề', `Mã đề ${code} đã tồn tại.`);
      return;
    }
    const nextKeys: AnswerKey[] = [
      ...exam.answerKeys,
      { examCode: code, part1: {}, part2: {}, part3: {} },
    ];
    setExam({ ...exam, answerKeys: nextKeys });
    setSelectedCodeIdx(nextKeys.length - 1);
    setNewCodeText('');
    setIsDirty(true);
  };

  const handleDeleteCode = (idx: number) => {
    if (exam.answerKeys.length <= 1) {
      Alert.alert('Không thể xóa', 'Kỳ thi cần có ít nhất 1 mã đề.');
      return;
    }
    const target = exam.answerKeys[idx];
    Alert.alert('Xóa mã đề?', `Xóa toàn bộ đáp án của mã đề ${target.examCode}?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: () => {
          const nextKeys = exam.answerKeys.filter((_, i) => i !== idx);
          setExam({ ...exam, answerKeys: nextKeys });
          setSelectedCodeIdx(Math.max(0, Math.min(safeIdx, nextKeys.length - 1)));
          setIsDirty(true);
        },
      },
    ]);
  };

  const processMasterSheetUri = async (uri: string) => {
    setScanningKey(true);
    try {
      const manipulated = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: 1400 } }],
        { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );
      if (!manipulated.base64) {
        throw new Error('Không thể đọc dữ liệu ảnh phiếu đáp án.');
      }
      const bytes = base64ToUint8Array(manipulated.base64);
      const tpl = getTemplateById(exam.templateId);
      const extracted = extractAnswerKeyFromJpeg(bytes, tpl, currentKey.examCode);

      let p1Count = 0;
      let p2Count = 0;
      let p3Count = 0;

      updateKey((k) => {
        for (let q = 1; q <= exam.scoring.part1ActiveCount; q++) {
          if (extracted.part1[q]) {
            k.part1[q] = extracted.part1[q];
            p1Count++;
          }
        }
        for (let q = 1; q <= exam.scoring.part2ActiveCount; q++) {
          if (extracted.part2[q]) {
            k.part2[q] = extracted.part2[q];
            p2Count++;
          }
        }
        for (let q = 1; q <= exam.scoring.part3ActiveCount; q++) {
          if (extracted.part3[q]) {
            k.part3[q] = extracted.part3[q];
            p3Count++;
          }
        }
        return k;
      });

      Alert.alert(
        'Đã quét phiếu đáp án',
        `Mã đề ${currentKey.examCode}: đã điền ${p1Count} câu Phần I, ${p2Count} câu Phần II, ${p3Count} câu Phần III. Hãy kiểm tra lại và nhấn Lưu.`
      );
    } catch (err) {
      Alert.alert(
        'Không thể quét phiếu đáp án',
        err instanceof Error
          ? err.message
          : 'Vui lòng chụp rõ toàn bộ tờ phiếu đáp án đã tô và đủ sáng.'
      );
    } finally {
      setScanningKey(false);
    }
  };

  const handleScanMasterSheet = () => {
    if (scanningKey) return;
    Alert.alert(
      'Quét phiếu đáp án mẫu',
      `Tự động điền đáp án cho Mã đề ${currentKey.examCode} từ tờ phiếu đã tô sẵn:`,
      [
        {
          text: 'Chụp ảnh bằng Camera',
          onPress: async () => {
            try {
              const perm = await ImagePicker.requestCameraPermissionsAsync();
              if (!perm.granted) {
                Alert.alert('Cần quyền Camera', 'Vui lòng cấp quyền Camera để chụp phiếu đáp án.');
                return;
              }
              const res = await ImagePicker.launchCameraAsync({
                mediaTypes: ['images'],
                quality: 0.9,
              });
              if (!res.canceled && res.assets?.[0]?.uri) {
                await processMasterSheetUri(res.assets[0].uri);
              }
            } catch {
              Alert.alert('Lỗi camera', 'Không thể mở camera để chụp phiếu đáp án.');
            }
          },
        },
        {
          text: 'Chọn ảnh từ thư viện',
          onPress: async () => {
            try {
              const res = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                quality: 0.9,
              });
              if (!res.canceled && res.assets?.[0]?.uri) {
                await processMasterSheetUri(res.assets[0].uri);
              }
            } catch {
              Alert.alert('Lỗi thư viện', 'Không thể mở thư viện ảnh.');
            }
          },
        },
        { text: 'Hủy', style: 'cancel' },
      ]
    );
  };

  const handleQuickPasteP1 = () => {
    const letters = quickPaste.toUpperCase().replace(/[^ABCD]/g, '');
    if (!letters) return;
    const applied = Math.min(letters.length, exam.scoring.part1ActiveCount);
    updateKey((k) => {
      for (let i = 0; i < applied; i++) {
        k.part1[i + 1] = letters[i];
      }
      return k;
    });
    setQuickPaste('');
    Alert.alert('Đã điền nhanh', `Đã áp dụng ${applied} đáp án cho Phần I.`);
  };

  const handleSave = async () => {
    if (saving) return;

    // Validate Part III entries across all exam codes
    for (const k of exam.answerKeys) {
      for (let q = 1; q <= exam.scoring.part3ActiveCount; q++) {
        const val = k.part3[q] || '';
        const err = getPart3Error(val);
        if (err) {
          Alert.alert(
            'Đáp án Phần III chưa hợp lệ',
            `Mã đề ${k.examCode} — Câu ${q}: ${err}.`
          );
          return;
        }
      }
    }

    setSaving(true);
    try {
      const normalizedExam: Exam = {
        ...exam,
        answerKeys: exam.answerKeys.map((k) => {
          const cleanP3: Record<number, string> = {};
          for (const [qStr, val] of Object.entries(k.part3)) {
            const trimmed = (val || '').trim();
            if (trimmed) cleanP3[Number(qStr)] = trimmed;
          }
          return { ...k, part3: cleanP3 };
        }),
      };
      await upsertExam(normalizedExam);
      const regraded = await regradeExamPapers(normalizedExam);
      setExam(normalizedExam);
      setIsDirty(false);
      allowLeaveRef.current = true;
      const msg =
        regraded.length > 0
          ? `Đáp án đã được lưu và tự động chấm lại ${regraded.length} bài thi theo đáp án mới.`
          : 'Đáp án các mã đề đã được lưu thành công.';
      Alert.alert('Đã lưu đáp án', msg, [
        { text: 'Chấm bài ngay', onPress: () => router.replace(`/scan/${exam.id}`) },
        { text: 'Đóng', onPress: () => router.back() },
      ]);
    } catch (err) {
      Alert.alert('Lỗi lưu đáp án', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const partButtons = [
    ...(exam.scoring.part1ActiveCount > 0
      ? [
          {
            value: 'p1',
            label: `P.I (${partCounts.p1Filled}/${exam.scoring.part1ActiveCount})`,
          },
        ]
      : []),
    ...(exam.scoring.part2ActiveCount > 0
      ? [
          {
            value: 'p2',
            label: `P.II (${partCounts.p2Filled}/${exam.scoring.part2ActiveCount})`,
          },
        ]
      : []),
    ...(exam.scoring.part3ActiveCount > 0
      ? [
          {
            value: 'p3',
            label: `P.III (${partCounts.p3Filled}/${exam.scoring.part3ActiveCount})`,
          },
        ]
      : []),
  ];

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 80}
    >
      {/* Exam Code Bar */}
      <Surface style={styles.codeBar} elevation={0}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.codeScroll}
          keyboardShouldPersistTaps="handled"
        >
          {exam.answerKeys.map((k, idx) => {
            const active = idx === safeIdx;
            const canDelete = active && exam.answerKeys.length > 1;
            return (
              <Chip
                key={k.examCode}
                selected={active}
                showSelectedCheck={false}
                onPress={() => setSelectedCodeIdx(idx)}
                onClose={canDelete ? () => handleDeleteCode(idx) : undefined}
                style={[styles.codeChip, active && styles.codeChipActive]}
                textStyle={[styles.codeChipText, active && styles.codeChipTextActive]}
              >
                Mã {k.examCode}
              </Chip>
            );
          })}

          <View style={styles.addCodeBox}>
            <RNTextInput
              style={styles.addCodeInput}
              value={newCodeText}
              onChangeText={setNewCodeText}
              placeholder="+ Mã đề"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="number-pad"
              maxLength={6}
              returnKeyType="done"
              onSubmitEditing={handleAddCode}
            />
            {newCodeText.trim().length > 0 && (
              <TouchableOpacity onPress={handleAddCode} hitSlop={8}>
                <Ionicons name="add-circle" size={22} color={COLORS.primary} />
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </Surface>

      {/* Scan Master Answer Sheet Action */}
      <View style={styles.scanKeyBar}>
        <Button
          mode="contained-tonal"
          onPress={handleScanMasterSheet}
          loading={scanningKey}
          disabled={scanningKey}
          style={styles.scanKeyBtn}
          contentStyle={styles.scanKeyBtnContent}
          labelStyle={styles.scanKeyBtnLabel}
          icon={({ size, color }) => <Ionicons name="scan-outline" size={size} color={color} />}
        >
          {scanningKey ? 'Đang quét phiếu đáp án...' : `Quét phiếu đáp án (Mã ${currentKey.examCode})`}
        </Button>
      </View>

      {/* Section Tabs */}
      {partButtons.length > 1 && (
        <View style={styles.partTabsWrap}>
          <SegmentedButtons
            value={activePart}
            onValueChange={(v) => setActivePart(v as 'p1' | 'p2' | 'p3')}
            buttons={partButtons}
            density="small"
          />
        </View>
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {activePart === 'p1' && (
          <>
            <View style={styles.quickBox}>
              <TextInput
                mode="outlined"
                dense
                style={styles.quickInput}
                outlineStyle={styles.inputOutline}
                value={quickPaste}
                onChangeText={setQuickPaste}
                placeholder="Dán nhanh (VD: ABCD...)"
                autoCapitalize="characters"
                autoCorrect={false}
              />
              <Button
                mode="contained-tonal"
                onPress={handleQuickPasteP1}
                disabled={!quickPaste.trim()}
                style={styles.quickBtn}
                contentStyle={styles.quickBtnContent}
                labelStyle={styles.quickBtnLabel}
                compact
              >
                Áp dụng
              </Button>
            </View>

            {Array.from({ length: exam.scoring.part1ActiveCount }, (_, idx) => {
              const q = idx + 1;
              const val = currentKey.part1[q] || '';
              return (
                <Surface key={q} style={styles.p1Row} elevation={0}>
                  <Text style={styles.qNum}>Câu {q}</Text>
                  <View style={styles.optRow}>
                    {['A', 'B', 'C', 'D'].map((opt) => {
                      const active = val === opt;
                      return (
                        <TouchableOpacity
                          key={opt}
                          style={[styles.optCircle, active && styles.optCircleActive]}
                          activeOpacity={0.7}
                          onPress={() =>
                            updateKey((k) => {
                              k.part1[q] = active ? '' : opt;
                              return k;
                            })
                          }
                        >
                          <Text style={[styles.optText, active && styles.optTextActive]}>
                            {opt}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </Surface>
              );
            })}
          </>
        )}

        {activePart === 'p2' &&
          Array.from({ length: exam.scoring.part2ActiveCount }, (_, idx) => {
            const q = idx + 1;
            const qObj = currentKey.part2[q] || { a: '', b: '', c: '', d: '' };
            return (
              <Surface key={q} style={styles.p2Card} elevation={1}>
                <Text style={styles.p2Title}>Câu {q} (Đúng / Sai)</Text>
                {SUB_ITEMS.map((sub) => {
                  const val: TrueFalseValue = qObj[sub] || '';
                  return (
                    <View key={sub} style={styles.p2SubRow}>
                      <Text style={styles.p2SubLabel}>Ý {sub})</Text>
                      <View style={styles.tfGroup}>
                        <TouchableOpacity
                          style={[styles.tfBtn, val === 'T' && styles.tfBtnTrue]}
                          activeOpacity={0.75}
                          onPress={() =>
                            updateKey((k) => {
                              const prev = k.part2[q] || { a: '', b: '', c: '', d: '' };
                              k.part2[q] = { ...prev, [sub]: val === 'T' ? '' : 'T' };
                              return k;
                            })
                          }
                        >
                          <Text style={[styles.tfText, val === 'T' && styles.tfTextActive]}>
                            Đúng
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.tfBtn, val === 'F' && styles.tfBtnFalse]}
                          activeOpacity={0.75}
                          onPress={() =>
                            updateKey((k) => {
                              const prev = k.part2[q] || { a: '', b: '', c: '', d: '' };
                              k.part2[q] = { ...prev, [sub]: val === 'F' ? '' : 'F' };
                              return k;
                            })
                          }
                        >
                          <Text style={[styles.tfText, val === 'F' && styles.tfTextActive]}>
                            Sai
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </Surface>
            );
          })}

        {activePart === 'p3' &&
          Array.from({ length: exam.scoring.part3ActiveCount }, (_, idx) => {
            const q = idx + 1;
            const val = currentKey.part3[q] || '';
            const err = getPart3Error(val);
            return (
              <Surface key={q} style={styles.p3Card} elevation={0}>
                <View style={styles.p3Row}>
                  <Text style={styles.qNum}>Câu {q}</Text>
                  <TextInput
                    mode="outlined"
                    dense
                    style={styles.p3Input}
                    outlineStyle={styles.inputOutline}
                    value={val}
                    error={Boolean(err)}
                    autoCorrect={false}
                    onChangeText={(txt) =>
                      updateKey((k) => {
                        k.part3[q] = sanitizePart3Input(txt);
                        return k;
                      })
                    }
                    placeholder="VD: 7,25 hoặc -1,5"
                  />
                </View>
                {err && <Text style={styles.p3Error}>{err}</Text>}
              </Surface>
            );
          })}
      </ScrollView>

      <Surface
        style={[styles.footer, { paddingBottom: Math.max(insets.bottom, SPACING.md) }]}
        elevation={2}
      >
        <Button
          mode="contained"
          onPress={handleSave}
          loading={saving}
          disabled={saving}
          style={styles.saveBtn}
          contentStyle={styles.saveBtnContent}
          labelStyle={styles.saveBtnLabel}
          icon={({ size, color }) => <Ionicons name="checkmark-circle" size={size} color={color} />}
        >
          {isDirty ? 'Lưu thay đổi đáp án' : 'Lưu đáp án'}
        </Button>
      </Surface>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 14, color: COLORS.textSecondary },
  codeBar: {
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 10,
  },
  codeScroll: { paddingHorizontal: SPACING.lg, gap: 8, alignItems: 'center' },
  codeChip: { backgroundColor: COLORS.surfaceMuted },
  codeChipActive: { backgroundColor: COLORS.primary },
  codeChipText: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary },
  codeChipTextActive: { color: COLORS.textInverse },
  addCodeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: 10,
    height: 34,
    gap: 4,
  },
  addCodeInput: { fontSize: 13, minWidth: 62, color: COLORS.text, paddingVertical: 0 },
  scanKeyBar: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
  },
  scanKeyBtn: { borderRadius: RADIUS.md },
  scanKeyBtnContent: { height: 42 },
  scanKeyBtnLabel: { fontSize: 13, fontWeight: '700' },
  partTabsWrap: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  scroll: { flex: 1 },
  body: { padding: SPACING.lg, gap: 10, paddingBottom: 24 },
  quickBox: { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 4 },
  quickInput: { flex: 1, backgroundColor: COLORS.surface, fontSize: 13 },
  inputOutline: { borderRadius: RADIUS.md },
  quickBtn: { borderRadius: RADIUS.md },
  quickBtnContent: { height: 40 },
  quickBtnLabel: { fontSize: 13, fontWeight: '700' },
  p1Row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  qNum: { fontSize: 14, fontWeight: '700', color: COLORS.text, width: 62 },
  optRow: { flexDirection: 'row', gap: 10 },
  optCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bg,
  },
  optCircleActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  optText: { fontSize: 14, fontWeight: '700', color: COLORS.textSecondary },
  optTextActive: { color: COLORS.textInverse },
  p2Card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  p2Title: { fontSize: 14, fontWeight: '800', color: COLORS.text, marginBottom: 4 },
  p2SubRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  p2SubLabel: { fontSize: 14, fontWeight: '600', color: COLORS.textSecondary },
  tfGroup: { flexDirection: 'row', gap: 8 },
  tfBtn: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  tfBtnTrue: { backgroundColor: COLORS.success, borderColor: COLORS.success },
  tfBtnFalse: { backgroundColor: COLORS.danger, borderColor: COLORS.danger },
  tfText: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary },
  tfTextActive: { color: COLORS.textInverse },
  p3Card: {
    backgroundColor: COLORS.surface,
    padding: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  p3Row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  p3Input: { flex: 1, backgroundColor: COLORS.surface, fontSize: 15, fontWeight: '700' },
  p3Error: { fontSize: 11, color: COLORS.danger, marginLeft: 72, fontWeight: '600' },
  footer: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  saveBtn: { borderRadius: RADIUS.lg },
  saveBtnContent: { height: 48 },
  saveBtnLabel: { fontSize: 15, fontWeight: '800' },
});
