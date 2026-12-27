import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  RefreshControl,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivityIndicator, Button, Card, Divider, FAB, IconButton } from 'react-native-paper';
import { COLORS, LAYOUT, RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { deleteExam, ensureSeedData, loadAllPapers, loadExams } from '@/storage/storage';
import { Exam, GradedPaper } from '@/types';
import { getTemplateById } from '@/omr/templates';

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [exams, setExams] = useState<Exam[]>([]);
  const [papers, setPapers] = useState<GradedPaper[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async (isActive?: () => boolean) => {
    try {
      const [loadedExams, loadedPapers] = await Promise.all([ensureSeedData(), loadAllPapers()]);
      if (isActive && !isActive()) return;
      setExams(loadedExams);
      setPapers(loadedPapers);
    } catch {
      // Keep existing state if storage temporarily fails
    } finally {
      if (!isActive || isActive()) {
        setLoading(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      RNStatusBar.setBarStyle('light-content', true);
      loadData(() => active);
      return () => {
        active = false;
        RNStatusBar.setBarStyle('dark-content', true);
      };
    }, [loadData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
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
            try {
              await deleteExam(exam.id);
              const [next, nextPapers] = await Promise.all([loadExams(), loadAllPapers()]);
              setExams(next);
              setPapers(nextPapers);
            } catch {
              Alert.alert('Không thể xóa', 'Đã xảy ra lỗi khi xóa kỳ thi. Vui lòng thử lại.');
            }
          },
        },
      ]
    );
  };

  const examIdSet = new Set(exams.map((e) => e.id));
  const validPapers = papers.filter((p) => examIdSet.has(p.examId));
  const avgScore =
    validPapers.length > 0
      ? (
          validPapers.reduce((acc, p) => acc + (Number.isFinite(p.score) ? p.score : 0), 0) /
          validPapers.length
        ).toFixed(2)
      : '—';

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={COLORS.heroGradient}
        style={[styles.hero, { paddingTop: insets.top + SPACING.md }]}
      >
        <View style={styles.brandRow}>
          <Image source={require('../../assets/icon.png')} style={styles.logo} />
          <View style={styles.brandTextWrap}>
            <Text style={styles.appTitle} numberOfLines={1}>
              Chấm bài tự động
            </Text>
            <Text style={styles.appSubtitle} numberOfLines={1}>
              THPT Lê Hoàng Chiếu • Hệ UnT Pro
            </Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
              {exams.length}
            </Text>
            <Text style={styles.statLabel} numberOfLines={1}>
              Kỳ thi
            </Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
              {validPapers.length}
            </Text>
            <Text style={styles.statLabel} numberOfLines={1}>
              Bài đã chấm
            </Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
              {avgScore}
            </Text>
            <Text style={styles.statLabel} numberOfLines={1}>
              Điểm TB
            </Text>
          </View>
        </View>
      </LinearGradient>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Danh sách kỳ thi</Text>
        <Text style={styles.sectionCount}>{exams.length} kỳ thi</Text>
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Đang tải danh sách kỳ thi...</Text>
        </View>
      ) : (
        <FlatList
          data={exams}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={COLORS.primary}
              colors={[COLORS.primary]}
            />
          }
          ListEmptyComponent={
            <Card mode="outlined" style={styles.emptyCard}>
              <Card.Content style={styles.emptyContent}>
                <View style={styles.emptyIconWrap}>
                  <Ionicons name="document-text-outline" size={34} color={COLORS.primary} />
                </View>
                <Text style={styles.emptyTitle}>Chưa có kỳ thi nào</Text>
                <Text style={styles.emptyDesc}>
                  Tạo kỳ thi mới với mẫu phiếu THPT Lê Hoàng Chiếu hoặc kho mẫu UnT.
                </Text>
                <Button
                  mode="contained"
                  icon="plus"
                  style={styles.emptyBtn}
                  onPress={() => router.push('/exam/create')}
                >
                  Tạo kỳ thi đầu tiên
                </Button>
              </Card.Content>
            </Card>
          }
          renderItem={({ item }) => {
            const tpl = getTemplateById(item.templateId);
            const examPapers = papers.filter((p) => p.examId === item.id);
            const isLhc = tpl.id === 'lhc-thpt-40-8-6';

            return (
              <Card
                mode="elevated"
                elevation={1}
                style={styles.examCard}
                onPress={() => router.push(`/exam/${item.id}`)}
                onLongPress={() => handleDeleteExam(item)}
              >
                <Card.Content style={styles.cardContent}>
                  <View style={styles.cardTopRow}>
                    <View style={styles.templateLabelRow}>
                      <Ionicons
                        name={isLhc ? 'school-outline' : 'grid-outline'}
                        size={14}
                        color={isLhc ? COLORS.primary : COLORS.textSecondary}
                      />
                      <Text
                        style={[
                          styles.templateLabelText,
                          isLhc && styles.templateLabelFeatured,
                        ]}
                        numberOfLines={1}
                      >
                        {tpl.shortName}
                      </Text>
                    </View>

                    <View style={styles.cardTopRight}>
                      <Text style={styles.dateText}>{item.date}</Text>
                      <IconButton
                        icon="trash-can-outline"
                        size={18}
                        iconColor={COLORS.textMuted}
                        style={styles.deleteBtn}
                        onPress={() => handleDeleteExam(item)}
                        accessibilityLabel={`Xóa kỳ thi ${item.name}`}
                      />
                    </View>
                  </View>

                  <Text style={styles.examTitle} numberOfLines={2}>
                    {item.name}
                  </Text>

                  <Text style={styles.metaLine} numberOfLines={1}>
                    {item.subject} • Lớp {item.className || 'Chung'} • {item.answerKeys.length} mã
                    đề •{' '}
                    <Text style={styles.paperCountInline}>
                      {examPapers.length} bài đã chấm
                    </Text>
                  </Text>

                  <Divider style={styles.cardDivider} />

                  <View style={styles.cardActions}>
                    <Button
                      mode="contained-tonal"
                      icon="key-outline"
                      compact
                      style={styles.actionBtn}
                      contentStyle={styles.actionBtnContent}
                      labelStyle={styles.actionBtnLabel}
                      onPress={() =>
                        router.push({ pathname: '/exam/keys', params: { examId: item.id } })
                      }
                    >
                      Đáp án
                    </Button>
                    <Button
                      mode="contained"
                      icon="camera-outline"
                      compact
                      style={styles.actionBtn}
                      contentStyle={styles.actionBtnContent}
                      labelStyle={styles.actionBtnLabel}
                      onPress={() => router.push(`/scan/${item.id}`)}
                    >
                      Chấm ngay
                    </Button>
                  </View>
                </Card.Content>
              </Card>
            );
          }}
        />
      )}

      <FAB
        icon="plus"
        label="Tạo kỳ thi"
        color={COLORS.textInverse}
        style={styles.fab}
        onPress={() => router.push('/exam/create')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  hero: {
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.xl,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.lg,
  },
  brandTextWrap: { flex: 1 },
  logo: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  appTitle: { color: COLORS.textInverse, ...TYPOGRAPHY.heroTitle },
  appSubtitle: {
    color: COLORS.heroTextMuted,
    ...TYPOGRAPHY.caption,
    marginTop: 2,
  },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  statBox: { flex: 1, alignItems: 'center', paddingHorizontal: SPACING.xs },
  statValue: { color: COLORS.textInverse, fontSize: 19, fontWeight: '800' },
  statLabel: { color: COLORS.heroTextSubtle, fontSize: 11, fontWeight: '500', marginTop: 2 },
  statDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.2)', marginVertical: 2 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.sm,
  },
  sectionTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.text },
  sectionCount: { ...TYPOGRAPHY.caption, color: COLORS.textMuted },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  loadingText: { ...TYPOGRAPHY.bodySmall, color: COLORS.textSecondary },
  listContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: SPACING.xs,
    paddingBottom: 96,
    gap: SPACING.md,
  },
  examCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardContent: {
    paddingVertical: 14,
    paddingHorizontal: LAYOUT.cardPadding,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: 4,
  },
  templateLabelRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  templateLabelText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: COLORS.textSecondary,
    flexShrink: 1,
  },
  templateLabelFeatured: { color: COLORS.primary },
  cardTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  dateText: { ...TYPOGRAPHY.caption, color: COLORS.textMuted },
  deleteBtn: { margin: 0, marginLeft: 2, width: 30, height: 30 },
  examTitle: { ...TYPOGRAPHY.cardTitle, color: COLORS.text, marginBottom: 4 },
  metaLine: { ...TYPOGRAPHY.bodySmall, color: COLORS.textSecondary },
  paperCountInline: { color: COLORS.successDark, fontWeight: '700' },
  cardDivider: {
    marginVertical: SPACING.md,
    backgroundColor: COLORS.borderLight,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionBtn: {
    flex: 1,
    borderRadius: RADIUS.md,
  },
  actionBtnContent: {
    height: 40,
  },
  actionBtnLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    marginVertical: 0,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderColor: COLORS.border,
    marginTop: SPACING.md,
  },
  emptyContent: {
    alignItems: 'center',
    paddingVertical: SPACING.xl,
  },
  emptyIconWrap: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { ...TYPOGRAPHY.cardTitle, color: COLORS.text, marginTop: SPACING.md },
  emptyDesc: {
    ...TYPOGRAPHY.bodySmall,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
  emptyBtn: {
    marginTop: SPACING.lg,
    borderRadius: RADIUS.md,
  },
  fab: {
    position: 'absolute',
    right: SPACING.lg,
    bottom: SPACING.lg,
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
  },
});
