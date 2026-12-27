import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { deleteGradedPaper, loadExams, loadPapersByExam } from '@/storage/storage';
import { Exam, GradedPaper } from '@/types';
import { getTemplateById } from '@/omr/templates';
import { exportExamResultsCsv } from '@/services/exportService';

export default function ExamDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [exam, setExam] = useState<Exam | null>(null);
  const [papers, setPapers] = useState<GradedPaper[]>([]);
  const [activeTab, setActiveTab] = useState<'papers' | 'stats'>('papers');

  const refresh = useCallback(async () => {
    if (!id) return;
    const allExams = await loadExams();
    const found = allExams.find((e) => e.id === id) || null;
    setExam(found);
    if (found) {
      const list = await loadPapersByExam(found.id);
      setPapers(list);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  if (!exam) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Không tìm thấy kỳ thi.</Text>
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
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const maxS = scores.length ? Math.max(...scores) : 0;
  const minS = scores.length ? Math.min(...scores) : 0;

  const buckets = [
    { label: 'Dưới 5.0', count: scores.filter((s) => s < 5).length, color: COLORS.danger },
    { label: '5.0 – 6.4', count: scores.filter((s) => s >= 5 && s < 6.5).length, color: COLORS.warning },
    { label: '6.5 – 7.9', count: scores.filter((s) => s >= 6.5 && s < 8).length, color: COLORS.primary },
    { label: '8.0 – 10', count: scores.filter((s) => s >= 8).length, color: COLORS.success },
  ];

  return (
    <View style={styles.container}>
      <View style={styles.headerCard}>
        <Text style={styles.examTitle}>{exam.name}</Text>
        <Text style={styles.examMeta}>
          {exam.subject} • Lớp {exam.className || 'Chung'} • {tpl.shortName}
        </Text>

        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnPrimary]}
            onPress={() => router.push(`/scan/${exam.id}`)}
          >
            <Ionicons name="camera" size={18} color="#FFFFFF" />
            <Text style={styles.actionBtnPrimaryText}>Chấm bài</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => router.push({ pathname: '/exam/keys', params: { examId: exam.id } })}
          >
            <Ionicons name="key-outline" size={18} color={COLORS.primary} />
            <Text style={styles.actionBtnText}>Đáp án ({exam.answerKeys.length})</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionBtn} onPress={handleExport}>
            <Ionicons name="share-outline" size={18} color={COLORS.successDark} />
            <Text style={[styles.actionBtnText, { color: COLORS.successDark }]}>Xuất Excel</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'papers' && styles.tabItemActive]}
          onPress={() => setActiveTab('papers')}
        >
          <Text style={[styles.tabText, activeTab === 'papers' && styles.tabTextActive]}>
            Bài đã chấm ({papers.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'stats' && styles.tabItemActive]}
          onPress={() => setActiveTab('stats')}
        >
          <Text style={[styles.tabText, activeTab === 'stats' && styles.tabTextActive]}>
            Thống kê phổ điểm
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'papers' ? (
        <FlatList
          data={papers}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="scan-outline" size={44} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>Chưa có bài nào được chấm</Text>
              <Text style={styles.emptyText}>
                Nhấn "Chấm bài" để quét camera hoặc chọn ảnh phiếu từ thư viện.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.paperRow}
              onPress={() => router.push(`/paper/${item.id}`)}
              onLongPress={() => handleDeletePaper(item)}
            >
              <View style={styles.scoreBadge}>
                <Text style={styles.scoreText}>{item.score.toFixed(2)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.paperSbd}>
                  SBD: {item.studentSbd || 'Chưa nhận diện'}
                  {item.studentName ? ` • ${item.studentName}` : ''}
                </Text>
                <Text style={styles.paperMeta}>
                  Mã đề {item.examCode} • P.I: {item.part1Score}đ • P.II: {item.part2Score}đ • P.III:{' '}
                  {item.part3Score}đ
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          )}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.statsContent}>
          <View style={styles.summaryGrid}>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Điểm trung bình</Text>
              <Text style={[styles.summaryVal, { color: COLORS.primary }]}>{avg.toFixed(2)}</Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Cao nhất</Text>
              <Text style={[styles.summaryVal, { color: COLORS.successDark }]}>
                {maxS.toFixed(2)}
              </Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Thấp nhất</Text>
              <Text style={[styles.summaryVal, { color: COLORS.danger }]}>{minS.toFixed(2)}</Text>
            </View>
          </View>

          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>Phân bố phổ điểm</Text>
            {buckets.map((b) => {
              const pct = papers.length > 0 ? (b.count / papers.length) * 100 : 0;
              return (
                <View key={b.label} style={styles.barRow}>
                  <Text style={styles.barLabel}>{b.label}</Text>
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${Math.max(pct, 2)}%`, backgroundColor: b.color },
                      ]}
                    />
                  </View>
                  <Text style={styles.barValue}>
                    {b.count} ({Math.round(pct)}%)
                  </Text>
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  examTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  examMeta: { fontSize: 13, color: COLORS.textSecondary, marginTop: 4, marginBottom: 14 },
  actionRow: { flexDirection: 'row', gap: 8 },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  actionBtnPrimary: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  actionBtnPrimaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  actionBtnText: { color: COLORS.primary, fontWeight: '700', fontSize: 13 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  tabItem: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabItemActive: { borderBottomWidth: 2.5, borderBottomColor: COLORS.primary },
  tabText: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary },
  tabTextActive: { color: COLORS.primary, fontWeight: '800' },
  listContent: { padding: SPACING.lg, gap: 10, paddingBottom: 32 },
  paperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    padding: 14,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.sm,
  },
  scoreBadge: {
    width: 54,
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreText: { fontSize: 16, fontWeight: '800', color: COLORS.primaryDark },
  paperSbd: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  paperMeta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 3 },
  emptyBox: { alignItems: 'center', paddingVertical: 50, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginTop: 12 },
  emptyText: { fontSize: 13, color: COLORS.textSecondary, textAlign: 'center', marginTop: 6 },
  statsContent: { padding: SPACING.lg, gap: 14 },
  summaryGrid: { flexDirection: 'row', gap: 10 },
  summaryCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  summaryLabel: { fontSize: 12, color: COLORS.textSecondary },
  summaryVal: { fontSize: 22, fontWeight: '800', marginTop: 4 },
  chartCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
  },
  chartTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  barLabel: { width: 68, fontSize: 12, fontWeight: '600', color: COLORS.textSecondary },
  barTrack: {
    flex: 1,
    height: 14,
    backgroundColor: COLORS.borderLight,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: RADIUS.full },
  barValue: { width: 64, fontSize: 12, fontWeight: '700', color: COLORS.text, textAlign: 'right' },
});
