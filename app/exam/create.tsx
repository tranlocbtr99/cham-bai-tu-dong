import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, Divider, RadioButton, Surface, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import { getTemplateById, SHEET_TEMPLATES } from '@/omr/templates';
import { upsertExam } from '@/storage/storage';
import { Exam } from '@/types';

function parseDecimal(raw: string, fallback: number): number {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return fallback;
  const val = parseFloat(normalized);
  return Number.isFinite(val) && val >= 0 ? val : fallback;
}

function getDefaultCounts(templateId: string) {
  const tpl = getTemplateById(templateId);
  if (tpl.id === 'lhc-thpt-40-8-6') {
    return { p1: 12, p2: 4, p3: 6 };
  }
  return {
    p1: tpl.part1.totalQuestions,
    p2: tpl.part2.totalQuestions,
    p3: tpl.part3.totalQuestions,
  };
}

export default function CreateExamScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ templateId?: string }>();
  const initialTpl = getTemplateById(params.templateId || 'lhc-thpt-40-8-6');
  const initialCounts = getDefaultCounts(initialTpl.id);

  const [name, setName] = useState('');
  const [subject, setSubject] = useState('Toán học');
  const [className, setClassName] = useState('11A1');
  const [templateId, setTemplateId] = useState(initialTpl.id);

  const tpl = getTemplateById(templateId);

  const [p1Count, setP1Count] = useState(String(initialCounts.p1));
  const [p1Pts, setP1Pts] = useState(String(tpl.part1.defaultPointsPerQuestion));
  const [p2Count, setP2Count] = useState(String(initialCounts.p2));
  const [p2Pts1, setP2Pts1] = useState(String(tpl.part2.progressivePoints[0]));
  const [p2Pts2, setP2Pts2] = useState(String(tpl.part2.progressivePoints[1]));
  const [p2Pts3, setP2Pts3] = useState(String(tpl.part2.progressivePoints[2]));
  const [p2Pts4, setP2Pts4] = useState(String(tpl.part2.progressivePoints[3]));
  const [p3Count, setP3Count] = useState(String(initialCounts.p3));
  const [p3Pts, setP3Pts] = useState(String(tpl.part3.defaultPointsPerQuestion));
  const [defaultExamCode, setDefaultExamCode] = useState('440');
  const [submitting, setSubmitting] = useState(false);

  const handleSelectTemplate = (id: string) => {
    const next = getTemplateById(id);
    const counts = getDefaultCounts(id);
    setTemplateId(id);
    setP1Count(String(counts.p1));
    setP1Pts(String(next.part1.defaultPointsPerQuestion));
    setP2Count(String(counts.p2));
    setP2Pts1(String(next.part2.progressivePoints[0]));
    setP2Pts2(String(next.part2.progressivePoints[1]));
    setP2Pts3(String(next.part2.progressivePoints[2]));
    setP2Pts4(String(next.part2.progressivePoints[3]));
    setP3Count(String(counts.p3));
    setP3Pts(String(next.part3.defaultPointsPerQuestion));
  };

  const scorePreview = useMemo(() => {
    const c1 = tpl.part1.enabled
      ? Math.min(tpl.part1.totalQuestions, Math.max(0, parseInt(p1Count, 10) || 0))
      : 0;
    const c2 = tpl.part2.enabled
      ? Math.min(tpl.part2.totalQuestions, Math.max(0, parseInt(p2Count, 10) || 0))
      : 0;
    const c3 = tpl.part3.enabled
      ? Math.min(tpl.part3.totalQuestions, Math.max(0, parseInt(p3Count, 10) || 0))
      : 0;
    const pts1 = parseDecimal(p1Pts, tpl.part1.defaultPointsPerQuestion);
    const pts2: [number, number, number, number] = [
      parseDecimal(p2Pts1, tpl.part2.progressivePoints[0]),
      parseDecimal(p2Pts2, tpl.part2.progressivePoints[1]),
      parseDecimal(p2Pts3, tpl.part2.progressivePoints[2]),
      parseDecimal(p2Pts4, tpl.part2.progressivePoints[3]),
    ];
    const pts3 = parseDecimal(p3Pts, tpl.part3.defaultPointsPerQuestion);
    const maxScore = Math.round((c1 * pts1 + c2 * pts2[3] + c3 * pts3) * 100) / 100;
    return { c1, c2, c3, pts1, pts2, pts3, maxScore, totalQuestions: c1 + c2 + c3 };
  }, [tpl, p1Count, p1Pts, p2Count, p2Pts1, p2Pts2, p2Pts3, p2Pts4, p3Count, p3Pts]);

  const handleCreate = async () => {
    if (submitting) return;
    if (!name.trim()) {
      Alert.alert('Thiếu tên kỳ thi', 'Vui lòng nhập tên kỳ thi (ví dụ: Kiểm tra giữa kỳ I).');
      return;
    }
    if (scorePreview.totalQuestions <= 0) {
      Alert.alert('Chưa có câu hỏi', 'Vui lòng nhập ít nhất 1 câu hỏi cho một trong các phần.');
      return;
    }

    setSubmitting(true);
    try {
      const now = new Date().toISOString();
      const newExam: Exam = {
        id: `exam-${Date.now()}`,
        name: name.trim(),
        subject: subject.trim() || 'Chung',
        className: className.trim(),
        date: new Date().toLocaleDateString('vi-VN'),
        templateId: tpl.id,
        scoring: {
          part1PointsPerQuestion: scorePreview.pts1,
          part1ActiveCount: scorePreview.c1,
          part2ProgressivePoints: scorePreview.pts2,
          part2ActiveCount: scorePreview.c2,
          part3PointsPerQuestion: scorePreview.pts3,
          part3ActiveCount: scorePreview.c3,
          maxScore: scorePreview.maxScore > 0 ? scorePreview.maxScore : 10,
        },
        answerKeys: [
          {
            examCode: defaultExamCode.trim() || '101',
            part1: {},
            part2: {},
            part3: {},
          },
        ],
        createdAt: now,
        updatedAt: now,
      };

      await upsertExam(newExam);
      router.replace({ pathname: '/exam/keys', params: { examId: newExam.id } });
    } catch (err) {
      Alert.alert('Không thể tạo kỳ thi', err instanceof Error ? err.message : 'Vui lòng thử lại.');
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 80}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Surface style={styles.card} elevation={1}>
          <Text style={styles.sectionTitle}>1. Thông tin kỳ thi</Text>

          <TextInput
            mode="outlined"
            label="Tên kỳ thi *"
            value={name}
            onChangeText={setName}
            placeholder="VD: Kiểm tra cuối kỳ I - Toán 11"
            returnKeyType="next"
            style={styles.paperInput}
            outlineStyle={styles.inputOutline}
          />

          <View style={styles.row2}>
            <TextInput
              mode="outlined"
              label="Môn học"
              value={subject}
              onChangeText={setSubject}
              placeholder="Toán, Lý, Hóa..."
              style={[styles.paperInput, { flex: 1 }]}
              outlineStyle={styles.inputOutline}
            />
            <TextInput
              mode="outlined"
              label="Lớp / Khối"
              value={className}
              onChangeText={setClassName}
              placeholder="11A1, Khối 12..."
              style={[styles.paperInput, { flex: 1 }]}
              outlineStyle={styles.inputOutline}
            />
          </View>

          <TextInput
            mode="outlined"
            label="Mã đề đầu tiên"
            value={defaultExamCode}
            onChangeText={setDefaultExamCode}
            placeholder="440"
            keyboardType="number-pad"
            maxLength={6}
            style={styles.paperInput}
            outlineStyle={styles.inputOutline}
          />
        </Surface>

        <Surface style={styles.card} elevation={1}>
          <Text style={styles.sectionTitle}>2. Chọn mẫu phiếu</Text>
          <View style={styles.templateList}>
            {SHEET_TEMPLATES.map((t) => {
              const active = t.id === templateId;
              return (
                <TouchableOpacity
                  key={t.id}
                  style={[styles.tplItem, active && styles.tplItemActive]}
                  onPress={() => handleSelectTemplate(t.id)}
                  activeOpacity={0.75}
                >
                  <View style={{ flex: 1 }}>
                    <View style={styles.tplTitleRow}>
                      <Text style={[styles.tplName, active && styles.tplNameActive]}>
                        {t.shortName}
                      </Text>
                      {t.featured && (
                        <Chip
                          compact
                          style={styles.defaultChip}
                          textStyle={styles.defaultChipText}
                        >
                          Mặc định
                        </Chip>
                      )}
                    </View>
                    <Text style={styles.tplSub} numberOfLines={1}>
                      {t.name}
                    </Text>
                  </View>
                  <RadioButton
                    value={t.id}
                    status={active ? 'checked' : 'unchecked'}
                    onPress={() => handleSelectTemplate(t.id)}
                    color={COLORS.primary}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </Surface>

        <Surface style={styles.card} elevation={1}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>3. Số câu & thang điểm</Text>
            <Chip
              compact
              style={scorePreview.maxScore === 10 ? styles.totalChipOk : styles.totalChipWarn}
              textStyle={
                scorePreview.maxScore === 10 ? styles.totalChipTextOk : styles.totalChipTextWarn
              }
            >
              Tổng: {scorePreview.maxScore.toFixed(2)}đ
            </Chip>
          </View>

          {tpl.part1.enabled && (
            <View style={styles.partGroup}>
              <Text style={styles.partGroupTitle}>Phần I — Trắc nghiệm ABCD</Text>
              <View style={styles.row2}>
                <TextInput
                  mode="outlined"
                  dense
                  label={`Số câu (tối đa ${tpl.part1.totalQuestions})`}
                  value={p1Count}
                  onChangeText={setP1Count}
                  keyboardType="number-pad"
                  style={[styles.paperInput, { flex: 1 }]}
                  outlineStyle={styles.inputOutline}
                />
                <TextInput
                  mode="outlined"
                  dense
                  label="Điểm / câu"
                  value={p1Pts}
                  onChangeText={setP1Pts}
                  keyboardType="decimal-pad"
                  style={[styles.paperInput, { flex: 1 }]}
                  outlineStyle={styles.inputOutline}
                />
              </View>
            </View>
          )}

          {tpl.part2.enabled && (
            <>
              <Divider style={styles.divider} />
              <View style={styles.partGroup}>
                <View style={styles.partHeaderRow}>
                  <Text style={styles.partGroupTitle}>Phần II — Đúng / Sai</Text>
                  <TouchableOpacity
                    onPress={() => {
                      setP2Pts1(String(tpl.part2.progressivePoints[0]));
                      setP2Pts2(String(tpl.part2.progressivePoints[1]));
                      setP2Pts3(String(tpl.part2.progressivePoints[2]));
                      setP2Pts4(String(tpl.part2.progressivePoints[3]));
                    }}
                  >
                    <Text style={styles.resetLink}>Đặt lại mặc định</Text>
                  </TouchableOpacity>
                </View>
                <TextInput
                  mode="outlined"
                  dense
                  label={`Số câu (tối đa ${tpl.part2.totalQuestions})`}
                  value={p2Count}
                  onChangeText={setP2Count}
                  keyboardType="number-pad"
                  style={styles.paperInput}
                  outlineStyle={styles.inputOutline}
                />
                <Text style={styles.subLabel}>Điểm theo số ý đúng mỗi câu:</Text>
                <View style={styles.row2}>
                  <TextInput
                    mode="outlined"
                    dense
                    label="Đúng 1 ý"
                    value={p2Pts1}
                    onChangeText={setP2Pts1}
                    keyboardType="decimal-pad"
                    style={[styles.paperInput, { flex: 1 }]}
                    outlineStyle={styles.inputOutline}
                  />
                  <TextInput
                    mode="outlined"
                    dense
                    label="Đúng 2 ý"
                    value={p2Pts2}
                    onChangeText={setP2Pts2}
                    keyboardType="decimal-pad"
                    style={[styles.paperInput, { flex: 1 }]}
                    outlineStyle={styles.inputOutline}
                  />
                </View>
                <View style={styles.row2}>
                  <TextInput
                    mode="outlined"
                    dense
                    label="Đúng 3 ý"
                    value={p2Pts3}
                    onChangeText={setP2Pts3}
                    keyboardType="decimal-pad"
                    style={[styles.paperInput, { flex: 1 }]}
                    outlineStyle={styles.inputOutline}
                  />
                  <TextInput
                    mode="outlined"
                    dense
                    label="Đúng 4 ý"
                    value={p2Pts4}
                    onChangeText={setP2Pts4}
                    keyboardType="decimal-pad"
                    style={[styles.paperInput, { flex: 1 }]}
                    outlineStyle={styles.inputOutline}
                  />
                </View>
                <Text style={styles.hint}>
                  Mặc định Bộ GD&ĐT: 1 ý = 0.1đ • 2 ý = 0.25đ • 3 ý = 0.5đ • 4 ý = 1.0đ (bạn có thể tùy chỉnh, VD: mỗi ý 0.25 → 0.25 / 0.5 / 0.75 / 1.0)
                </Text>
              </View>
            </>
          )}

          {tpl.part3.enabled && (
            <>
              <Divider style={styles.divider} />
              <View style={styles.partGroup}>
                <Text style={styles.partGroupTitle}>Phần III — Trả lời ngắn</Text>
                <View style={styles.row2}>
                  <TextInput
                    mode="outlined"
                    dense
                    label={`Số câu (tối đa ${tpl.part3.totalQuestions})`}
                    value={p3Count}
                    onChangeText={setP3Count}
                    keyboardType="number-pad"
                    style={[styles.paperInput, { flex: 1 }]}
                    outlineStyle={styles.inputOutline}
                  />
                  <TextInput
                    mode="outlined"
                    dense
                    label="Điểm / câu"
                    value={p3Pts}
                    onChangeText={setP3Pts}
                    keyboardType="decimal-pad"
                    style={[styles.paperInput, { flex: 1 }]}
                    outlineStyle={styles.inputOutline}
                  />
                </View>
              </View>
            </>
          )}
        </Surface>

        <Button
          mode="contained"
          onPress={handleCreate}
          loading={submitting}
          disabled={submitting}
          contentStyle={styles.submitBtnContent}
          style={styles.submitBtn}
          labelStyle={styles.submitBtnLabel}
          icon={({ size, color }) => <Ionicons name="arrow-forward" size={size} color={color} />}
        >
          Tạo kỳ thi & Nhập đáp án
        </Button>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: SPACING.lg, gap: 14 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text, marginBottom: 2 },
  paperInput: { backgroundColor: COLORS.surface, fontSize: 14 },
  inputOutline: { borderRadius: RADIUS.md },
  row2: { flexDirection: 'row', gap: 10 },
  templateList: { gap: 8 },
  tplItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 6,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    gap: 8,
  },
  tplItemActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  tplTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  tplName: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  tplNameActive: { color: COLORS.primaryDark },
  tplSub: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  defaultChip: { backgroundColor: COLORS.primaryLight, height: 24 },
  defaultChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
    marginVertical: 0,
    marginHorizontal: 4,
  },
  totalChipOk: { backgroundColor: COLORS.successLight },
  totalChipWarn: { backgroundColor: COLORS.warningLight },
  totalChipTextOk: { color: COLORS.successDark, fontSize: 12, fontWeight: '800' },
  totalChipTextWarn: { color: COLORS.warningDark, fontSize: 12, fontWeight: '800' },
  partGroup: { gap: 8 },
  partHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  partGroupTitle: { fontSize: 13, fontWeight: '700', color: COLORS.primaryDark },
  resetLink: { fontSize: 12, fontWeight: '600', color: COLORS.primary },
  subLabel: { fontSize: 12, fontWeight: '600', color: COLORS.textSecondary, marginTop: 2 },
  divider: { backgroundColor: COLORS.borderLight },
  hint: { fontSize: 11, color: COLORS.textMuted, lineHeight: 16 },
  submitBtn: { borderRadius: RADIUS.lg, marginTop: 2 },
  submitBtnContent: { height: 50, flexDirection: 'row-reverse' },
  submitBtnLabel: { fontSize: 15, fontWeight: '800' },
});
