import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Button, Surface, Switch, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import { loadAllPapers, saveAllPapers } from '@/storage/storage';
import { GradedPaper, Part1ItemResult, TrueFalseValue } from '@/types';
import { AnnotatedSheetView } from '@/components/AnnotatedSheetView';

function formatTF(val: TrueFalseValue): string {
  if (val === 'T') return 'Đ';
  if (val === 'F') return 'S';
  return '—';
}

function chunkIntoRows<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

export default function PaperDetailScreen() {
  const { paperId } = useLocalSearchParams<{ paperId: string }>();
  const insets = useSafeAreaInsets();
  const [paper, setPaper] = useState<GradedPaper | null>(null);
  const [loading, setLoading] = useState(true);
  const [showOverlays, setShowOverlays] = useState(true);
  const [sbd, setSbd] = useState('');
  const [studentName, setStudentName] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  useEffect(() => {
    if (!paperId) {
      setLoading(false);
      return;
    }
    loadAllPapers()
      .then((all) => {
        const found = all.find((p) => p.id === paperId) || null;
        setPaper(found);
        if (found) {
          setSbd(found.studentSbd);
          setStudentName(found.studentName || '');
        }
      })
      .finally(() => setLoading(false));
  }, [paperId]);

  const part1Rows = useMemo(
    () => (paper ? chunkIntoRows<Part1ItemResult>(paper.part1Details, 4) : []),
    [paper]
  );

  const metaChanged =
    paper !== null &&
    (sbd.trim() !== paper.studentSbd || studentName.trim() !== (paper.studentName || ''));

  const handleSaveMeta = async () => {
    if (!paper || savingMeta) return;
    setSavingMeta(true);
    try {
      const nextSbd = sbd.trim();
      const nextName = studentName.trim();
      const all = await loadAllPapers();
      const updated = all.map((p) =>
        p.id === paper.id ? { ...p, studentSbd: nextSbd, studentName: nextName } : p
      );
      await saveAllPapers(updated);
      setPaper({ ...paper, studentSbd: nextSbd, studentName: nextName });
      Alert.alert('Đã cập nhật', 'Thông tin thí sinh đã được lưu.');
    } catch {
      Alert.alert('Lỗi', 'Không thể lưu thông tin thí sinh.');
    } finally {
      setSavingMeta(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!paper) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Không tìm thấy bài chấm.</Text>
      </View>
    );
  }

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
        <Surface style={styles.scoreCard} elevation={2}>
          <Text style={styles.scoreCaption}>TỔNG ĐIỂM • MÃ ĐỀ {paper.examCode}</Text>
          <Text style={styles.scoreBig}>
            {paper.score.toFixed(2)} <Text style={styles.scoreMax}>/ {paper.maxScore}</Text>
          </Text>
          <View style={styles.breakdownPills}>
            <View style={styles.breakdownPill}>
              <Text style={styles.breakdownPillText}>P.I: {paper.part1Score}đ</Text>
            </View>
            <View style={styles.breakdownPill}>
              <Text style={styles.breakdownPillText}>P.II: {paper.part2Score}đ</Text>
            </View>
            <View style={styles.breakdownPill}>
              <Text style={styles.breakdownPillText}>P.III: {paper.part3Score}đ</Text>
            </View>
          </View>
        </Surface>

        <Surface style={styles.card} elevation={1}>
          <Text style={styles.cardTitle}>Thông tin thí sinh</Text>
          <View style={styles.row2}>
            <TextInput
              mode="outlined"
              dense
              label="Số báo danh"
              value={sbd}
              onChangeText={setSbd}
              keyboardType="number-pad"
              style={[styles.paperInput, { flex: 1 }]}
              outlineStyle={styles.inputOutline}
            />
            <TextInput
              mode="outlined"
              dense
              label="Họ và tên"
              value={studentName}
              onChangeText={setStudentName}
              placeholder="Nhập tên học sinh"
              style={[styles.paperInput, { flex: 1.4 }]}
              outlineStyle={styles.inputOutline}
            />
          </View>
          <Button
            mode="contained"
            onPress={handleSaveMeta}
            disabled={!metaChanged || savingMeta}
            loading={savingMeta}
            style={styles.saveSmallBtn}
            compact
          >
            Lưu thông tin
          </Button>
        </Surface>

        {paper.imageUri && (
          <Surface style={styles.card} elevation={1}>
            <View style={styles.overlayHeader}>
              <Text style={styles.cardTitle}>Ảnh bài làm đã chấm</Text>
              <View style={styles.switchWrap}>
                <Text style={styles.switchLabel}>Đánh dấu ô</Text>
                <Switch
                  value={showOverlays}
                  onValueChange={setShowOverlays}
                  color={COLORS.primary}
                />
              </View>
            </View>
            <AnnotatedSheetView
              imageUri={paper.imageUri}
              imageWidth={paper.imageWidth}
              imageHeight={paper.imageHeight}
              overlays={paper.overlays}
              showOverlays={showOverlays}
            />
          </Surface>
        )}

        {paper.part1Details.length > 0 && (
          <Surface style={styles.card} elevation={1}>
            <Text style={styles.cardTitle}>
              Phần I — Trắc nghiệm ABCD ({paper.part1CorrectCount}/{paper.part1Details.length} đúng)
            </Text>
            <View style={styles.gridRows}>
              {part1Rows.map((row, rowIdx) => (
                <View key={rowIdx} style={styles.gridRow}>
                  {row.map((d) => (
                    <View
                      key={d.question}
                      style={[styles.cell, d.isCorrect ? styles.cellOk : styles.cellWrong]}
                    >
                      <Text style={styles.cellQ}>C{d.question}</Text>
                      <Text
                        style={[
                          styles.cellAns,
                          { color: d.isCorrect ? COLORS.successDark : COLORS.dangerDark },
                        ]}
                        numberOfLines={1}
                      >
                        {d.selected === 'MULTI' ? '2+' : d.selected || '—'} / {d.correct || '?'}
                      </Text>
                    </View>
                  ))}
                  {row.length < 4 &&
                    Array.from({ length: 4 - row.length }).map((_, fillerIdx) => (
                      <View key={`empty-${fillerIdx}`} style={styles.cellSpacer} />
                    ))}
                </View>
              ))}
            </View>
          </Surface>
        )}

        {paper.part2Details.length > 0 && (
          <Surface style={styles.card} elevation={1}>
            <Text style={styles.cardTitle}>Phần II — Đúng / Sai</Text>
            {paper.part2Details.map((d) => (
              <View key={d.question} style={styles.p2Line}>
                <Text style={styles.p2Q}>Câu {d.question}</Text>
                <View style={styles.p2Chips}>
                  {(['a', 'b', 'c', 'd'] as const).map((k) => {
                    const sel = d.selected[k] || '';
                    const cor = d.correct[k] || '';
                    const isOk = Boolean(cor && sel === cor);
                    return (
                      <View
                        key={k}
                        style={[styles.tfMini, isOk ? styles.tfMiniOk : styles.tfMiniWrong]}
                      >
                        <Text
                          style={[
                            styles.tfMiniText,
                            { color: isOk ? COLORS.successDark : COLORS.dangerDark },
                          ]}
                        >
                          {k}:{formatTF(sel)}
                          {!isOk && cor ? `/${formatTF(cor)}` : ''}
                        </Text>
                      </View>
                    );
                  })}
                </View>
                <Text style={styles.p2Pts}>+{d.points}đ</Text>
              </View>
            ))}
          </Surface>
        )}

        {paper.part3Details.length > 0 && (
          <Surface style={styles.card} elevation={1}>
            <Text style={styles.cardTitle}>Phần III — Trả lời ngắn</Text>
            {paper.part3Details.map((d) => (
              <View key={d.question} style={styles.p2Line}>
                <Text style={styles.p2Q}>Câu {d.question}</Text>
                <Text style={styles.p3Ans}>
                  Tô: <Text style={styles.p3AnsBold}>{d.selected || 'Trống'}</Text> • Đáp án:{' '}
                  <Text style={styles.p3AnsBold}>{d.correct || '?'}</Text>
                </Text>
                <Text
                  style={[
                    styles.p2Pts,
                    { color: d.isCorrect ? COLORS.successDark : COLORS.danger },
                  ]}
                >
                  {d.isCorrect ? `+${d.points}đ` : '0đ'}
                </Text>
              </View>
            ))}
          </Surface>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 14, color: COLORS.textSecondary },
  content: { padding: SPACING.lg, gap: 14 },
  scoreCard: {
    backgroundColor: COLORS.darkBg,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
  },
  scoreCaption: { color: '#93C5FD', fontSize: 12, fontWeight: '700', letterSpacing: 0.4 },
  scoreBig: { color: '#FFFFFF', fontSize: 36, fontWeight: '900', marginTop: 4 },
  scoreMax: { fontSize: 18, color: '#94A3B8', fontWeight: '600' },
  breakdownPills: { flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  breakdownPill: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  breakdownPillText: { color: '#E2E8F0', fontSize: 12, fontWeight: '700' },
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
  paperInput: { backgroundColor: COLORS.surface, fontSize: 14 },
  inputOutline: { borderRadius: RADIUS.md },
  saveSmallBtn: { alignSelf: 'flex-end', borderRadius: RADIUS.md },
  gridRows: { gap: 8 },
  gridRow: { flexDirection: 'row', gap: 8 },
  cell: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  cellSpacer: { flex: 1 },
  cellOk: { backgroundColor: COLORS.successLight },
  cellWrong: { backgroundColor: COLORS.dangerLight },
  cellQ: { fontSize: 11, fontWeight: '800', color: COLORS.text },
  cellAns: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  p2Line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  p2Q: { fontSize: 13, fontWeight: '800', color: COLORS.text, width: 48 },
  p2Chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  tfMini: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: RADIUS.xs,
  },
  tfMiniOk: { backgroundColor: COLORS.successLight },
  tfMiniWrong: { backgroundColor: COLORS.dangerLight },
  tfMiniText: { fontSize: 11, fontWeight: '700' },
  p3Ans: { flex: 1, fontSize: 12, color: COLORS.textSecondary },
  p3AnsBold: { fontWeight: '700', color: COLORS.text },
  p2Pts: { fontSize: 13, fontWeight: '800', color: COLORS.successDark, minWidth: 44, textAlign: 'right' },
});
