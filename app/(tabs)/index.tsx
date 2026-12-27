import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { deleteExam, ensureSeedData, loadAllPapers, loadExams } from '@/storage/storage';
import { Exam, GradedPaper } from '@/types';
import { getTemplateById } from '@/omr/templates';

export default function HomeScreen() {
  const router = useRouter();
  const [exams, setExams] = useState<Exam[]>([]);
  const [papers, setPapers] = useState<GradedPaper[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    const [loadedExams, loadedPapers] = await Promise.all([ensureSeedData(), loadAllPapers()]);
    setExams(loadedExams);
    setPapers(loadedPapers);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleDeleteExam = (exam: Exam) => {
    Alert.alert(
      'Xóa kỳ thi?',
      `Bạn có chắc muốn xóa "${exam.name}" và toàn bộ bài đã chấm của kỳ thi này?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xóa',
          style: 'destructive',
          onPress: async () => {
            await deleteExam(exam.id);
            const next = await loadExams();
            const nextPapers = await loadAllPapers();
            setExams(next);
            setPapers(nextPapers);
          },
        },
      ]
    );
  };

  const avgScore =
    papers.length > 0
      ? (papers.reduce((acc, p) => acc + p.score, 0) / papers.length).toFixed(2)
      : '—';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <LinearGradient colors={['#0F172A', '#1E3A8A', '#2563EB']} style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.brandRow}>
            <Image source={require('../../assets/icon.png')} style={styles.logo} />
            <View>
              <Text style={styles.appTitle}>Chấm bài tự động</Text>
              <Text style={styles.appSubtitle}>THPT Lê Hoàng Chiếu • Hệ UnT Pro</Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.addHeaderBtn}
            onPress={() => router.push('/exam/create')}
            activeOpacity={0.85}
          >
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{exams.length}</Text>
            <Text style={styles.statLabel}>Kỳ thi</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{papers.length}</Text>
            <Text style={styles.statLabel}>Bài đã chấm</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{avgScore}</Text>
            <Text style={styles.statLabel}>Điểm TB</Text>
          </View>
        </View>
      </LinearGradient>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Danh sách kỳ thi</Text>
        <TouchableOpacity onPress={() => router.push('/exam/create')}>
          <Text style={styles.sectionAction}>+ Tạo kỳ thi</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={exams}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Ionicons name="document-text-outline" size={44} color={COLORS.textMuted} />
            <Text style={styles.emptyTitle}>Chưa có kỳ thi nào</Text>
            <Text style={styles.emptyDesc}>
              Tạo kỳ thi mới với mẫu phiếu Trường THPT Lê Hoàng Chiếu hoặc kho mẫu UnT.
            </Text>
            <TouchableOpacity
              style={styles.emptyBtn}
              onPress={() => router.push('/exam/create')}
            >
              <Text style={styles.emptyBtnText}>Tạo kỳ thi đầu tiên</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => {
          const tpl = getTemplateById(item.templateId);
          const examPapers = papers.filter((p) => p.examId === item.id);
          const isLhc = tpl.id === 'lhc-thpt-40-8-6';

          return (
            <TouchableOpacity
              style={styles.examCard}
              activeOpacity={0.85}
              onPress={() => router.push(`/exam/${item.id}`)}
              onLongPress={() => handleDeleteExam(item)}
            >
              <View style={styles.cardTopRow}>
                <View style={[styles.templateBadge, isLhc && styles.templateBadgeFeatured]}>
                  <Ionicons
                    name={isLhc ? 'school' : 'grid'}
                    size={12}
                    color={isLhc ? COLORS.primaryDark : COLORS.textSecondary}
                  />
                  <Text
                    style={[
                      styles.templateBadgeText,
                      isLhc && styles.templateBadgeTextFeatured,
                    ]}
                  >
                    {tpl.shortName}
                  </Text>
                </View>
                <Text style={styles.dateText}>{item.date}</Text>
              </View>

              <Text style={styles.examTitle} numberOfLines={2}>
                {item.name}
              </Text>

              <View style={styles.metaRow}>
                <Text style={styles.metaText}>
                  Môn: <Text style={styles.metaBold}>{item.subject}</Text>
                </Text>
                <Text style={styles.metaDot}>•</Text>
                <Text style={styles.metaText}>
                  Lớp: <Text style={styles.metaBold}>{item.className || 'Chung'}</Text>
                </Text>
                <Text style={styles.metaDot}>•</Text>
                <Text style={styles.metaText}>
                  {item.answerKeys.length} mã đề
                </Text>
              </View>

              <View style={styles.cardFooter}>
                <View style={styles.paperCountPill}>
                  <Ionicons name="checkmark-done" size={14} color={COLORS.successDark} />
                  <Text style={styles.paperCountText}>{examPapers.length} bài đã chấm</Text>
                </View>

                <View style={styles.cardActions}>
                  <TouchableOpacity
                    style={styles.keyBtn}
                    onPress={() =>
                      router.push({ pathname: '/exam/keys', params: { examId: item.id } })
                    }
                  >
                    <Ionicons name="key-outline" size={15} color={COLORS.primary} />
                    <Text style={styles.keyBtnText}>Đáp án</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.scanBtn}
                    onPress={() => router.push(`/scan/${item.id}`)}
                  >
                    <Ionicons name="camera" size={15} color="#FFFFFF" />
                    <Text style={styles.scanBtnText}>Chấm ngay</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  hero: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xl,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: {
    width: 46,
    height: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  appTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  appSubtitle: { color: '#BFDBFE', fontSize: 12, fontWeight: '500', marginTop: 2 },
  addHeaderBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: RADIUS.lg,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  statBox: { flex: 1, alignItems: 'center' },
  statValue: { color: '#FFFFFF', fontSize: 19, fontWeight: '800' },
  statLabel: { color: '#DBEAFE', fontSize: 11, marginTop: 2 },
  statDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.2)' },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.sm,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text },
  sectionAction: { fontSize: 14, fontWeight: '700', color: COLORS.primary },
  listContent: { paddingHorizontal: SPACING.lg, paddingBottom: 32, gap: 12 },
  examCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.sm,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  templateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.borderLight,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  templateBadgeFeatured: { backgroundColor: COLORS.primaryLight },
  templateBadgeText: { fontSize: 11, fontWeight: '700', color: COLORS.textSecondary },
  templateBadgeTextFeatured: { color: COLORS.primaryDark },
  dateText: { fontSize: 12, color: COLORS.textMuted },
  examTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginBottom: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  metaText: { fontSize: 13, color: COLORS.textSecondary },
  metaBold: { fontWeight: '600', color: COLORS.text },
  metaDot: { color: COLORS.textMuted },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    paddingTop: 12,
  },
  paperCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.successLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  paperCountText: { fontSize: 12, fontWeight: '700', color: COLORS.successDark },
  cardActions: { flexDirection: 'row', gap: 8 },
  keyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primarySoft,
  },
  keyBtnText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
  },
  scanBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 32,
    alignItems: 'center',
    marginTop: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginTop: 12 },
  emptyDesc: { fontSize: 13, color: COLORS.textSecondary, textAlign: 'center', marginTop: 6 },
  emptyBtn: {
    marginTop: 16,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  emptyBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
});
