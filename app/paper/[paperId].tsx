import React, { useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import { loadAllPapers, saveAllPapers } from '@/storage/storage';
import { GradedPaper } from '@/types';
import { AnnotatedSheetView } from '@/components/AnnotatedSheetView';

export default function PaperDetailScreen() {
  const { paperId } = useLocalSearchParams<{ paperId: string }>();
  const [paper, setPaper] = useState<GradedPaper | null>(null);
  const [showOverlays, setShowOverlays] = useState(true);
  const [sbd, setSbd] = useState('');
  const [studentName, setStudentName] = useState('');

  useEffect(() => {
    if (!paperId) return;
    loadAllPapers().then((all) => {
      const found = all.find((p) => p.id === paperId) || null;
      setPaper(found);
      if (found) {
        setSbd(found.studentSbd);
        setStudentName(found.studentName || '');
      }
    });
  }, [paperId]);

  const handleSaveMeta = async () => {
    if (!paper) return;
    const all = await loadAllPapers();
    const updated = all.map((p) =>
      p.id === paper.id ? { ...p, studentSbd: sbd.trim(), studentName: studentName.trim() } : p
    );
    await saveAllPapers(updated);
    setPaper({ ...paper, studentSbd: sbd.trim(), studentName: studentName.trim() });
    Alert.alert('Đã cập nhật', 'Thông tin thí sinh đã được lưu.');
  };

  if (!paper) {
    return (
      <View style={styles.centered}>
        <Text>Không tìm thấy bài chấm.</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.scoreCard}>
        <View>
          <Text style={styles.scoreCaption}>TỔNG ĐIỂM • MÃ ĐỀ {paper.examCode}</Text>
          <Text style={styles.scoreBig}>
            {paper.score.toFixed(2)} <Text style={styles.scoreMax}>/ {paper.maxScore}</Text>
          </Text>
          <Text style={styles.subBreakdown}>
            P.I: {paper.part1Score}đ • P.II: {paper.part2Score}đ • P.III: {paper.part3Score}đ
          </Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Thông tin thí sinh</Text>
        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Số báo danh</Text>
            <TextInput style={styles.input} value={sbd} onChangeText={setSbd} />
          </View>
          <View style={{ flex: 1.4 }}>
            <Text style={styles.label}>Họ và tên</Text>
            <TextInput
              style={styles.input}
              value={studentName}
              onChangeText={setStudentName}
              placeholder="Nhập tên học sinh"
            />
          </View>
        </View>
        <TouchableOpacity style={styles.saveSmallBtn} onPress={handleSaveMeta}>
          <Text style={styles.saveSmallText}>Lưu thông tin</Text>
        </TouchableOpacity>
      </View>

      {paper.imageUri && (
        <View style={styles.card}>
          <View style={styles.overlayHeader}>
            <Text style={styles.cardTitle}>Ảnh bài làm đã chấm</Text>
            <View style={styles.switchWrap}>
              <Text style={styles.switchLabel}>Đánh dấu ô</Text>
              <Switch value={showOverlays} onValueChange={setShowOverlays} />
            </View>
          </View>
          <AnnotatedSheetView
            imageUri={paper.imageUri}
            imageWidth={paper.imageWidth}
            imageHeight={paper.imageHeight}
            overlays={paper.overlays}
            showOverlays={showOverlays}
          />
        </View>
      )}

      {paper.part1Details.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Chi tiết Phần I (Trắc nghiệm ABCD)</Text>
          <View style={styles.grid}>
            {paper.part1Details.map((d) => (
              <View
                key={d.question}
                style={[styles.cell, d.isCorrect ? styles.cellOk : styles.cellWrong]}
              >
                <Text style={styles.cellQ}>C{d.question}</Text>
                <Text style={styles.cellAns}>
                  {d.selected || '—'} / {d.correct || '?'}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {paper.part2Details.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Chi tiết Phần II (Đúng / Sai)</Text>
          {paper.part2Details.map((d) => (
            <View key={d.question} style={styles.p2Line}>
              <Text style={styles.p2Q}>Câu {d.question}</Text>
              <Text style={styles.p2Ans}>
                HS: {(['a', 'b', 'c', 'd'] as const).map((k) => `${k}:${d.selected[k] || '-'}`).join(' ')}
              </Text>
              <Text style={styles.p2Pts}>+{d.points}đ</Text>
            </View>
          ))}
        </View>
      )}

      {paper.part3Details.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Chi tiết Phần III (Trả lời ngắn)</Text>
          {paper.part3Details.map((d) => (
            <View key={d.question} style={styles.p2Line}>
              <Text style={styles.p2Q}>Câu {d.question}</Text>
              <Text style={styles.p2Ans}>
                Tô: {d.selected || 'Trống'} • Đáp án: {d.correct || '?'}
              </Text>
              <Text style={[styles.p2Pts, { color: d.isCorrect ? COLORS.successDark : COLORS.danger }]}>
                {d.isCorrect ? `+${d.points}đ` : '0đ'}
              </Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: SPACING.lg, gap: 14, paddingBottom: 40 },
  scoreCard: {
    backgroundColor: COLORS.darkBg,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
  },
  scoreCaption: { color: '#93C5FD', fontSize: 12, fontWeight: '700' },
  scoreBig: { color: '#FFFFFF', fontSize: 34, fontWeight: '900', marginTop: 4 },
  scoreMax: { fontSize: 18, color: '#94A3B8', fontWeight: '600' },
  subBreakdown: { color: '#CBD5E1', fontSize: 13, marginTop: 6 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  cardTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  overlayHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  switchWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  switchLabel: { fontSize: 12, color: COLORS.textSecondary, fontWeight: '600' },
  row2: { flexDirection: 'row', gap: 10 },
  label: { fontSize: 12, fontWeight: '600', color: COLORS.textSecondary, marginBottom: 4 },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  saveSmallBtn: {
    alignSelf: 'flex-end',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
  },
  saveSmallText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: {
    width: '23%',
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  cellOk: { backgroundColor: COLORS.successLight },
  cellWrong: { backgroundColor: COLORS.dangerLight },
  cellQ: { fontSize: 11, fontWeight: '800', color: COLORS.text },
  cellAns: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary, marginTop: 2 },
  p2Line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  p2Q: { fontSize: 13, fontWeight: '800', color: COLORS.text, width: 52 },
  p2Ans: { flex: 1, fontSize: 12, color: COLORS.textSecondary },
  p2Pts: { fontSize: 13, fontWeight: '800', color: COLORS.successDark },
});
