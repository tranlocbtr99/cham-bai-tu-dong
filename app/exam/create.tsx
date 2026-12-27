import React, { useState } from 'react';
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
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { getTemplateById, SHEET_TEMPLATES } from '@/omr/templates';
import { upsertExam } from '@/storage/storage';
import { Exam } from '@/types';

export default function CreateExamScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ templateId?: string }>();
  const initialTpl = getTemplateById(params.templateId || 'lhc-thpt-40-8-6');

  const [name, setName] = useState('');
  const [subject, setSubject] = useState('Toán học');
  const [className, setClassName] = useState('11A1');
  const [templateId, setTemplateId] = useState(initialTpl.id);

  const tpl = getTemplateById(templateId);

  const [p1Count, setP1Count] = useState(
    String(tpl.id === 'lhc-thpt-40-8-6' ? 12 : tpl.part1.totalQuestions)
  );
  const [p1Pts, setP1Pts] = useState(String(tpl.part1.defaultPointsPerQuestion));
  const [p2Count, setP2Count] = useState(
    String(tpl.id === 'lhc-thpt-40-8-6' ? 4 : tpl.part2.totalQuestions)
  );
  const [p3Count, setP3Count] = useState(
    String(tpl.id === 'lhc-thpt-40-8-6' ? 6 : tpl.part3.totalQuestions)
  );
  const [p3Pts, setP3Pts] = useState(String(tpl.part3.defaultPointsPerQuestion));
  const [defaultExamCode, setDefaultExamCode] = useState('440');

  const handleSelectTemplate = (id: string) => {
    const next = getTemplateById(id);
    setTemplateId(id);
    setP1Count(String(next.part1.totalQuestions));
    setP1Pts(String(next.part1.defaultPointsPerQuestion));
    setP2Count(String(next.part2.totalQuestions));
    setP3Count(String(next.part3.totalQuestions));
    setP3Pts(String(next.part3.defaultPointsPerQuestion));
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      Alert.alert('Thiếu tên kỳ thi', 'Vui lòng nhập tên kỳ thi (ví dụ: Kiểm tra giữa kỳ I).');
      return;
    }

    const now = new Date().toISOString();
    const part1ActiveCount = tpl.part1.enabled
      ? Math.min(tpl.part1.totalQuestions, Math.max(0, parseInt(p1Count, 10) || 0))
      : 0;
    const part2ActiveCount = tpl.part2.enabled
      ? Math.min(tpl.part2.totalQuestions, Math.max(0, parseInt(p2Count, 10) || 0))
      : 0;
    const part3ActiveCount = tpl.part3.enabled
      ? Math.min(tpl.part3.totalQuestions, Math.max(0, parseInt(p3Count, 10) || 0))
      : 0;

    const part1PointsPerQuestion = parseFloat(p1Pts) || 0.25;
    const part3PointsPerQuestion = parseFloat(p3Pts) || 0.5;
    const maxScore =
      Math.round(
        (part1ActiveCount * part1PointsPerQuestion +
          part2ActiveCount * 1.0 +
          part3ActiveCount * part3PointsPerQuestion) *
          100
      ) / 100;

    const newExam: Exam = {
      id: `exam-${Date.now()}`,
      name: name.trim(),
      subject: subject.trim() || 'Chung',
      className: className.trim(),
      date: new Date().toLocaleDateString('vi-VN'),
      templateId: tpl.id,
      scoring: {
        part1PointsPerQuestion,
        part1ActiveCount,
        part2ProgressivePoints: tpl.part2.progressivePoints,
        part2ActiveCount,
        part3PointsPerQuestion,
        part3ActiveCount,
        maxScore: maxScore > 0 ? maxScore : 10,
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
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>1. Thông tin kỳ thi</Text>

        <Text style={styles.label}>Tên kỳ thi *</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="VD: Kiểm tra cuối kỳ I - Toán 11"
        />

        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Môn học</Text>
            <TextInput
              style={styles.input}
              value={subject}
              onChangeText={setSubject}
              placeholder="Toán, Lý, Hóa..."
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Lớp / Khối</Text>
            <TextInput
              style={styles.input}
              value={className}
              onChangeText={setClassName}
              placeholder="11A1, Khối 12..."
            />
          </View>
        </View>

        <Text style={styles.label}>Mã đề đầu tiên</Text>
        <TextInput
          style={styles.input}
          value={defaultExamCode}
          onChangeText={setDefaultExamCode}
          placeholder="440"
          keyboardType="number-pad"
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>2. Chọn mẫu phiếu trả lời</Text>
        <View style={styles.templateList}>
          {SHEET_TEMPLATES.map((t) => {
            const active = t.id === templateId;
            return (
              <TouchableOpacity
                key={t.id}
                style={[styles.tplItem, active && styles.tplItemActive]}
                onPress={() => handleSelectTemplate(t.id)}
              >
                <View style={{ flex: 1 }}>
                  <View style={styles.tplTitleRow}>
                    <Text style={[styles.tplName, active && styles.tplNameActive]}>
                      {t.shortName}
                    </Text>
                    {t.featured && (
                      <View style={styles.starBadge}>
                        <Text style={styles.starBadgeText}>Lê Hoàng Chiếu</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.tplSub} numberOfLines={1}>
                    {t.name}
                  </Text>
                </View>
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={22}
                  color={active ? COLORS.primary : COLORS.textMuted}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>3. Cấu hình số câu & thang điểm</Text>
        {tpl.part1.enabled && (
          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Phần I - Số câu ABCD (tối đa {tpl.part1.totalQuestions})</Text>
              <TextInput
                style={styles.input}
                value={p1Count}
                onChangeText={setP1Count}
                keyboardType="number-pad"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Điểm / câu</Text>
              <TextInput
                style={styles.input}
                value={p1Pts}
                onChangeText={setP1Pts}
                keyboardType="decimal-pad"
              />
            </View>
          </View>
        )}

        {tpl.part2.enabled && (
          <View style={{ marginTop: 10 }}>
            <Text style={styles.label}>
              Phần II - Số câu Đúng/Sai (tối đa {tpl.part2.totalQuestions})
            </Text>
            <TextInput
              style={styles.input}
              value={p2Count}
              onChangeText={setP2Count}
              keyboardType="number-pad"
            />
            <Text style={styles.hint}>
              Thang điểm lũy tiến chuẩn Bộ GD&ĐT: đúng 1 ý = 0.1đ • 2 ý = 0.25đ • 3 ý = 0.5đ • 4 ý = 1.0đ
            </Text>
          </View>
        )}

        {tpl.part3.enabled && (
          <View style={[styles.row2, { marginTop: 10 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Phần III - Số câu TLN (tối đa {tpl.part3.totalQuestions})</Text>
              <TextInput
                style={styles.input}
                value={p3Count}
                onChangeText={setP3Count}
                keyboardType="number-pad"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Điểm / câu</Text>
              <TextInput
                style={styles.input}
                value={p3Pts}
                onChangeText={setP3Pts}
                keyboardType="decimal-pad"
              />
            </View>
          </View>
        )}
      </View>

      <TouchableOpacity style={styles.submitBtn} onPress={handleCreate}>
        <Text style={styles.submitBtnText}>Tạo kỳ thi & Nhập đáp án</Text>
        <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: SPACING.lg, gap: 14, paddingBottom: 40 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.sm,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text, marginBottom: 10 },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary, marginTop: 8, marginBottom: 5 },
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
  hint: { fontSize: 11, color: COLORS.textMuted, marginTop: 5 },
  row2: { flexDirection: 'row', gap: 10 },
  templateList: { gap: 8 },
  tplItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    gap: 10,
  },
  tplItemActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  tplTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tplName: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  tplNameActive: { color: COLORS.primaryDark },
  tplSub: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  starBadge: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  starBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 15,
    borderRadius: RADIUS.lg,
    ...SHADOWS.md,
  },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
