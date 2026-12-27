import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, SegmentedButtons, Surface, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import {
  deleteGradedPaper,
  loadAllPapers,
  loadExams,
  loadPapersByExam,
  parseRosterText,
  saveAllPapers,
  upsertExam,
} from '@/storage/storage';
import { Exam, GradedPaper } from '@/types';
import { getTemplateById } from '@/omr/templates';
import { exportExamResultsCsv } from '@/services/exportService';

function getScoreBadgeColors(score: number, maxScore: number) {
  const ratio = maxScore > 0 ? score / maxScore : 0;
  if (ratio >= 0.8) return { bg: COLORS.successLight, fg: COLORS.successDark };
  if (ratio >= 0.65) return { bg: COLORS.primarySoft, fg: COLORS.primaryDark };
  if (ratio >= 0.5) return { bg: COLORS.warningLight, fg: COLORS.warningDark };
  return { bg: COLORS.dangerLight, fg: COLORS.dangerDark };
}

export default function ExamDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [exam, setExam] = useState<Exam | null>(null);
  const [papers, setPapers] = useState<GradedPaper[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'papers' | 'stats'>('papers');
  const [rosterOpen, setRosterOpen] = useState(false);
  const [rosterDraft, setRosterDraft] = useState('');

  const refresh = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }
    try {
      const allExams = await loadExams();
      const found = allExams.find((e) => e.id === id) || null;
      setExam(found);
      if (found) {
        const list = await loadPapersByExam(found.id);
        setPapers(list);
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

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
        <Ionicons name="alert-circle-outline" size={44} color={COLORS.textMuted} />
        <Text style={styles.emptyTitle}>Không tìm thấy kỳ thi</Text>
      </View>
    );
  }

  const tpl = getTemplateById(exam.templateId);

  const handleExport = async () => {
    if (papers.length === 0) {
      Alert.alert('Chưa có dữ liệu', 'Hãy chấm ít nhất 1 bài trước khi xuất file Excel.');
      return;
    }
    try {
      await exportExamResultsCsv(exam, papers);
    } catch (err) {
      Alert.alert('Lỗi xuất file', err instanceof Error ? err.message : 'Không thể xuất CSV.');
    }
  };

  const handleOpenRoster = () => {
    const lines = (exam.roster || [])
      .map((r) => (r.className ? `${r.sbd}, ${r.fullName}, ${r.className}` : `${r.sbd}, ${r.fullName}`))
      .join('\n');
    setRosterDraft(lines);
    setRosterOpen(true);
  };

  const handleSaveRoster = async () => {
    const parsed = parseRosterText(rosterDraft);
    const updatedExam: Exam = { ...exam, roster: parsed };
    await upsertExam(updatedExam);
    setExam(updatedExam);

    if (parsed.length > 0) {
      const map = new Map(parsed.map((r) => [r.sbd, r.fullName]));
      const allPapers = await loadAllPapers();
      let changed = 0;
      const nextAll = allPapers.map((p) => {
        if (p.examId === exam.id && p.studentSbd && map.has(p.studentSbd.trim())) {
          changed++;
          return { ...p, studentName: map.get(p.studentSbd.trim())! };
        }
        return p;
      });
      if (changed > 0) {
        await saveAllPapers(nextAll);
        setPapers(nextAll.filter((p) => p.examId === exam.id));
      }
    }

    setRosterOpen(false);
    Alert.alert(
      'Đã lưu danh sách lớp',
      `Đã nhập ${parsed.length} học sinh. Khi quét ra SBD, tên học sinh sẽ tự hiện ngay trên màn hình chấm điểm!`
    );
  };

  const handleDeletePaper = (paper: GradedPaper) => {
    Alert.alert('Xóa bài đã chấm?', `Xóa kết quả của SBD ${paper.studentSbd || 'chưa rõ'}?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          await deleteGradedPaper(paper.id);
          refresh();
        },
      },
    ]);
  };

  // Statistics
  const scores = papers.map((p) => p.score);
  const hasPapers = scores.length > 0;
  const avg = hasPapers ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const maxS = hasPapers ? Math.max(...scores) : 0;
  const minS = hasPapers ? Math.min(...scores) : 0;

  const buckets = [
    { label: 'Dưới 5.0', count: scores.filter((s) => s < 5).length, color: COLORS.danger },
    {
      label: '5.0 – 6.4',
      count: scores.filter((s) => s >= 5 && s < 6.5).length,
      color: COLORS.warning,
    },
    {
      label: '6.5 – 7.9',
      count: scores.filter((s) => s >= 6.5 && s < 8).length,
      color: COLORS.primary,
    },
    { label: '8.0 – 10', count: scores.filter((s) => s >= 8).length, color: COLORS.success },
  ];

  const bottomPad = Math.max(insets.bottom, 16) + 20;

  return (
    <View style={styles.container}>
      <Surface style={styles.headerCard} elevation={1}>
        <Text style={styles.examTitle} numberOfLines={2}>
          {exam.name}
        </Text>
        <Text style={styles.examMeta} numberOfLines={1}>
          {exam.subject} • Lớp {exam.className || 'Chung'} • {tpl.shortName}
        </Text>

        <View style={styles.actionRow}>
          <Button
            mode="contained"
            onPress={() => router.push(`/scan/${exam.id}`)}
            style={styles.actionBtn}
            contentStyle={styles.actionBtnContent}
            labelStyle={styles.actionBtnLabel}
            compact
            icon={({ size, color }) => <Ionicons name="camera" size={size} color={color} />}
          >
            Chấm bài
          </Button>
          <Button
            mode="contained-tonal"
            onPress={() => router.push({ pathname: '/exam/keys', params: { examId: exam.id } })}
            style={styles.actionBtn}
            contentStyle={styles.actionBtnContent}
            labelStyle={styles.actionBtnLabel}
            compact
            icon={({ size, color }) => <Ionicons name="key-outline" size={size} color={color} />}
          >
            Đáp án ({exam.answerKeys.length})
          </Button>
          <Button
            mode="outlined"
            onPress={handleExport}
            disabled={!hasPapers}
            style={[styles.actionBtn, !hasPapers && styles.exportBtnDisabled]}
            contentStyle={styles.actionBtnContent}
            labelStyle={[
              styles.actionBtnLabel,
              hasPapers ? { color: COLORS.successDark } : undefined,
            ]}
            compact
            icon={({ size, color }) => (
              <Ionicons
                name="share-outline"
                size={size}
                color={hasPapers ? COLORS.successDark : color}
              />
            )}
          >
            Excel
          </Button>
        </View>
        <TouchableOpacity style={styles.rosterBar} onPress={handleOpenRoster} activeOpacity={0.75}>
          <Ionicons name="people-outline" size={16} color={COLORS.primary} />
          <Text style={styles.rosterBarText}>
            Danh sách HS (SBD → Tên): {exam.roster?.length || 0} học sinh — Chạm để nhập từ Excel
          </Text>
          <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
        </TouchableOpacity>
      </Surface>

      <Modal
        visible={rosterOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setRosterOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Surface style={styles.rosterModal} elevation={4}>
            <Text style={styles.rosterTitle}>Danh sách học sinh (SBD → Họ tên)</Text>
            <Text style={styles.rosterHint}>
              Dán từ Excel hoặc nhập mỗi dòng 1 học sinh theo dạng: SBD, Họ và tên
            </Text>
            <TextInput
              mode="outlined"
              multiline
              numberOfLines={8}
              value={rosterDraft}
              onChangeText={setRosterDraft}
              placeholder={'111203, Ng. Phan Hồng Thắm, 11A1\n114200, Nguyễn Thanh Thảo, 11A1'}
              style={styles.rosterInput}
            />
            <View style={styles.rosterActions}>
              <Button mode="outlined" onPress={() => setRosterOpen(false)} style={{ flex: 1 }}>
                Đóng
              </Button>
              <Button mode="contained" onPress={handleSaveRoster} style={{ flex: 1.4 }}>
                Lưu danh sách
              </Button>
            </View>
          </Surface>
        </View>
      </Modal>

      <View style={styles.segmentedWrap}>
        <SegmentedButtons
          value={activeTab}
          onValueChange={(val) => setActiveTab(val as 'papers' | 'stats')}
          buttons={[
            { value: 'papers', label: `Bài đã chấm (${papers.length})` },
            { value: 'stats', label: 'Phổ điểm' },
          ]}
        />
      </View>

      {activeTab === 'papers' ? (
        <FlatList
          data={papers}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <View style={styles.emptyIconWrap}>
                <Ionicons name="scan-outline" size={36} color={COLORS.primary} />
              </View>
              <Text style={styles.emptyTitle}>Chưa có bài nào được chấm</Text>
              <Text style={styles.emptyText}>
                Nhấn "Chấm bài" để quét camera hoặc chọn ảnh phiếu từ thư viện.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const badge = getScoreBadgeColors(item.score, item.maxScore);
            return (
              <Surface style={styles.paperSurface} elevation={1}>
                <TouchableOpacity
                  style={styles.paperRow}
                  onPress={() => router.push(`/paper/${item.id}`)}
                  onLongPress={() => handleDeletePaper(item)}
                  activeOpacity={0.75}
                >
                  <View style={[styles.scoreBadge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.scoreText, { color: badge.fg }]}>
                      {item.score.toFixed(2)}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.paperSbd} numberOfLines={1}>
                      SBD: {item.studentSbd || 'Chưa nhận diện'}
                      {item.studentName ? ` • ${item.studentName}` : ''}
                    </Text>
                    <Text style={styles.paperMeta} numberOfLines={1}>
                      Mã {item.examCode} • P.I: {item.part1Score}đ • P.II: {item.part2Score}đ • P.III:{' '}
                      {item.part3Score}đ
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
                </TouchableOpacity>
              </Surface>
            );
          }}
        />
      ) : (
        <ScrollView
          contentContainerStyle={[styles.statsContent, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.summaryGrid}>
            <Surface style={styles.summaryCard} elevation={1}>
              <Text style={styles.summaryLabel}>Trung bình</Text>
              <Text style={[styles.summaryVal, { color: COLORS.primary }]}>
                {hasPapers ? avg.toFixed(2) : '—'}
              </Text>
            </Surface>
            <Surface style={styles.summaryCard} elevation={1}>
              <Text style={styles.summaryLabel}>Cao nhất</Text>
              <Text style={[styles.summaryVal, { color: COLORS.successDark }]}>
                {hasPapers ? maxS.toFixed(2) : '—'}
              </Text>
            </Surface>
            <Surface style={styles.summaryCard} elevation={1}>
              <Text style={styles.summaryLabel}>Thấp nhất</Text>
              <Text style={[styles.summaryVal, { color: COLORS.danger }]}>
                {hasPapers ? minS.toFixed(2) : '—'}
              </Text>
            </Surface>
          </View>

          <Surface style={styles.chartCard} elevation={1}>
            <Text style={styles.chartTitle}>Phân bố phổ điểm</Text>
            {buckets.map((b) => {
              const pct = hasPapers ? (b.count / papers.length) * 100 : 0;
              const barWidth = b.count > 0 ? Math.max(pct, 4) : 0;
              return (
                <View key={b.label} style={styles.barRow}>
                  <Text style={styles.barLabel}>{b.label}</Text>
                  <View style={styles.barTrack}>
                    {barWidth > 0 && (
                      <View
                        style={[
                          styles.barFill,
                          { width: `${barWidth}%`, backgroundColor: b.color },
                        ]}
                      />
                    )}
                  </View>
                  <Text style={styles.barValue}>
                    {b.count} ({Math.round(pct)}%)
                  </Text>
                </View>
              );
            })}
          </Surface>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  headerCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  examTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  examMeta: { fontSize: 13, color: COLORS.textSecondary, marginTop: 4, marginBottom: 14 },
  actionRow: { flexDirection: 'row', gap: 8 },
  actionBtn: { flex: 1, borderRadius: RADIUS.md },
  actionBtnContent: { height: 42 },
  actionBtnLabel: { fontSize: 13, fontWeight: '700', marginHorizontal: 4 },
  exportBtnDisabled: { borderColor: COLORS.borderLight },
  rosterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primarySoft,
  },
  rosterBarText: { flex: 1, fontSize: 12, fontWeight: '700', color: COLORS.primaryDark },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  rosterModal: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    gap: 10,
  },
  rosterTitle: { fontSize: 17, fontWeight: '800', color: COLORS.text },
  rosterHint: { fontSize: 12, color: COLORS.textSecondary, lineHeight: 17 },
  rosterInput: { backgroundColor: COLORS.surface, minHeight: 180, textAlignVertical: 'top' },
  rosterActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  segmentedWrap: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xs,
  },
  listContent: { padding: SPACING.lg, gap: 10 },
  paperSurface: {
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  paperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  scoreBadge: {
    width: 56,
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreText: { fontSize: 16, fontWeight: '800' },
  paperSbd: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  paperMeta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 3 },
  emptyBox: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  emptyIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginTop: 10 },
  emptyText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  statsContent: { padding: SPACING.lg, gap: 14 },
  summaryGrid: { flexDirection: 'row', gap: 10 },
  summaryCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  summaryLabel: { fontSize: 12, fontWeight: '600', color: COLORS.textSecondary },
  summaryVal: { fontSize: 22, fontWeight: '800', marginTop: 4 },
  chartCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 14,
  },
  chartTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  barLabel: { width: 68, fontSize: 12, fontWeight: '600', color: COLORS.textSecondary },
  barTrack: {
    flex: 1,
    height: 12,
    backgroundColor: COLORS.borderLight,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: RADIUS.full },
  barValue: {
    width: 66,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
    textAlign: 'right',
  },
});
