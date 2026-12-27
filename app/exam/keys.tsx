import React, { useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import { loadExams, upsertExam } from '@/storage/storage';
import { AnswerKey, Exam, TrueFalseValue } from '@/types';

const SUB_ITEMS: ('a' | 'b' | 'c' | 'd')[] = ['a', 'b', 'c', 'd'];

export default function AnswerKeysScreen() {
  const { examId } = useLocalSearchParams<{ examId: string }>();
  const router = useRouter();
  const [exam, setExam] = useState<Exam | null>(null);
  const [selectedCodeIdx, setSelectedCodeIdx] = useState(0);
  const [activePart, setActivePart] = useState<'p1' | 'p2' | 'p3'>('p1');
  const [quickPaste, setQuickPaste] = useState('');
  const [newCodeText, setNewCodeText] = useState('');

  useEffect(() => {
    if (!examId) return;
    loadExams().then((list) => {
      const found = list.find((e) => e.id === examId) || null;
      setExam(found);
    });
  }, [examId]);

  if (!exam) {
    return (
      <View style={styles.centered}>
        <Text>Đang tải đáp án...</Text>
      </View>
    );
  }

  const currentKey: AnswerKey = exam.answerKeys[selectedCodeIdx] || {
    examCode: '101',
    part1: {},
    part2: {},
    part3: {},
  };

  const updateKey = (updater: (k: AnswerKey) => AnswerKey) => {
    const nextKeys = [...exam.answerKeys];
    nextKeys[selectedCodeIdx] = updater({
      ...currentKey,
      part1: { ...currentKey.part1 },
      part2: { ...currentKey.part2 },
      part3: { ...currentKey.part3 },
    });
    setExam({ ...exam, answerKeys: nextKeys });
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
  };

  const handleQuickPasteP1 = () => {
    const letters = quickPaste.toUpperCase().replace(/[^ABCD]/g, '');
    if (!letters) return;
    updateKey((k) => {
      for (let i = 0; i < Math.min(letters.length, exam.scoring.part1ActiveCount); i++) {
        k.part1[i + 1] = letters[i];
      }
      return k;
    });
    setQuickPaste('');
    Alert.alert('Đã điền nhanh', `Đã áp dụng ${letters.length} đáp án cho Phần I.`);
  };

  const handleSave = async () => {
    await upsertExam(exam);
    Alert.alert('Đã lưu đáp án', 'Đáp án các mã đề đã được lưu thành công.', [
      { text: 'Chấm bài ngay', onPress: () => router.replace(`/scan/${exam.id}`) },
      { text: 'Đóng', onPress: () => router.back() },
    ]);
  };

  return (
    <View style={styles.container}>
      {/* Exam Code Bar */}
      <View style={styles.codeBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.codeScroll}>
          {exam.answerKeys.map((k, idx) => {
            const active = idx === selectedCodeIdx;
            return (
              <TouchableOpacity
                key={k.examCode}
                style={[styles.codePill, active && styles.codePillActive]}
                onPress={() => setSelectedCodeIdx(idx)}
              >
                <Text style={[styles.codePillText, active && styles.codePillTextActive]}>
                  Mã {k.examCode}
                </Text>
              </TouchableOpacity>
            );
          })}
          <View style={styles.addCodeBox}>
            <TextInput
              style={styles.addCodeInput}
              value={newCodeText}
              onChangeText={setNewCodeText}
              placeholder="+ Mã đề"
              keyboardType="number-pad"
              onSubmitEditing={handleAddCode}
            />
            {newCodeText.length > 0 && (
              <TouchableOpacity onPress={handleAddCode}>
                <Ionicons name="add-circle" size={22} color={COLORS.primary} />
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </View>

      {/* Section Tabs */}
      <View style={styles.partTabs}>
        {exam.scoring.part1ActiveCount > 0 && (
          <TouchableOpacity
            style={[styles.partTab, activePart === 'p1' && styles.partTabActive]}
            onPress={() => setActivePart('p1')}
          >
            <Text style={[styles.partTabText, activePart === 'p1' && styles.partTabTextActive]}>
              Phần I ({exam.scoring.part1ActiveCount})
            </Text>
          </TouchableOpacity>
        )}
        {exam.scoring.part2ActiveCount > 0 && (
          <TouchableOpacity
            style={[styles.partTab, activePart === 'p2' && styles.partTabActive]}
            onPress={() => setActivePart('p2')}
          >
            <Text style={[styles.partTabText, activePart === 'p2' && styles.partTabTextActive]}>
              Phần II ({exam.scoring.part2ActiveCount})
            </Text>
          </TouchableOpacity>
        )}
        {exam.scoring.part3ActiveCount > 0 && (
          <TouchableOpacity
            style={[styles.partTab, activePart === 'p3' && styles.partTabActive]}
            onPress={() => setActivePart('p3')}
          >
            <Text style={[styles.partTabText, activePart === 'p3' && styles.partTabTextActive]}>
              Phần III ({exam.scoring.part3ActiveCount})
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {activePart === 'p1' && (
          <>
            <View style={styles.quickBox}>
              <TextInput
                style={styles.quickInput}
                value={quickPaste}
                onChangeText={setQuickPaste}
                placeholder="Dán chuỗi đáp án nhanh (VD: BCBCCADAACAA)"
                autoCapitalize="characters"
              />
              <TouchableOpacity style={styles.quickBtn} onPress={handleQuickPasteP1}>
                <Text style={styles.quickBtnText}>Áp dụng</Text>
              </TouchableOpacity>
            </View>

            {Array.from({ length: exam.scoring.part1ActiveCount }, (_, idx) => {
              const q = idx + 1;
              const val = currentKey.part1[q] || '';
              return (
                <View key={q} style={styles.p1Row}>
                  <Text style={styles.qNum}>Câu {q}</Text>
                  <View style={styles.optRow}>
                    {['A', 'B', 'C', 'D'].map((opt) => {
                      const active = val === opt;
                      return (
                        <TouchableOpacity
                          key={opt}
                          style={[styles.optCircle, active && styles.optCircleActive]}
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
                </View>
              );
            })}
          </>
        )}

        {activePart === 'p2' &&
          Array.from({ length: exam.scoring.part2ActiveCount }, (_, idx) => {
            const q = idx + 1;
            const qObj = currentKey.part2[q] || { a: '', b: '', c: '', d: '' };
            return (
              <View key={q} style={styles.p2Card}>
                <Text style={styles.p2Title}>Câu {q} (Đúng / Sai)</Text>
                {SUB_ITEMS.map((sub) => {
                  const val: TrueFalseValue = qObj[sub] || '';
                  return (
                    <View key={sub} style={styles.p2SubRow}>
                      <Text style={styles.p2SubLabel}>Ý {sub})</Text>
                      <View style={styles.tfGroup}>
                        <TouchableOpacity
                          style={[styles.tfBtn, val === 'T' && styles.tfBtnTrue]}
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
              </View>
            );
          })}

        {activePart === 'p3' &&
          Array.from({ length: exam.scoring.part3ActiveCount }, (_, idx) => {
            const q = idx + 1;
            return (
              <View key={q} style={styles.p3Row}>
                <Text style={styles.qNum}>Câu {q}</Text>
                <TextInput
                  style={styles.p3Input}
                  value={currentKey.part3[q] || ''}
                  onChangeText={(txt) =>
                    updateKey((k) => {
                      k.part3[q] = txt;
                      return k;
                    })
                  }
                  placeholder="VD: 7,25 hoặc -1,5 hoặc 88"
                />
              </View>
            );
          })}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
          <Ionicons name="checkmark-circle" size={20} color="#FFFFFF" />
          <Text style={styles.saveBtnText}>Lưu đáp án</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  codeBar: {
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 10,
  },
  codeScroll: { paddingHorizontal: SPACING.lg, gap: 8, alignItems: 'center' },
  codePill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.borderLight,
  },
  codePillActive: { backgroundColor: COLORS.primary },
  codePillText: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary },
  codePillTextActive: { color: '#FFFFFF' },
  addCodeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: 10,
    height: 34,
  },
  addCodeInput: { fontSize: 13, minWidth: 62, color: COLORS.text },
  partTabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  partTab: { flex: 1, paddingVertical: 11, alignItems: 'center' },
  partTabActive: { borderBottomWidth: 2.5, borderBottomColor: COLORS.primary },
  partTabText: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary },
  partTabTextActive: { color: COLORS.primary, fontWeight: '800' },
  body: { padding: SPACING.lg, gap: 10, paddingBottom: 100 },
  quickBox: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  quickInput: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  quickBtn: {
    backgroundColor: COLORS.darkSurface,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
  },
  quickBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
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
  qNum: { fontSize: 14, fontWeight: '700', color: COLORS.text, width: 64 },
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
  optTextActive: { color: '#FFFFFF' },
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
  tfTextActive: { color: '#FFFFFF' },
  p3Row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    padding: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  p3Input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: RADIUS.lg,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
