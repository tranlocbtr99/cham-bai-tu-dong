import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Button, Card, Chip } from 'react-native-paper';
import { COLORS, LAYOUT, RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { SHEET_TEMPLATES } from '@/omr/templates';
import { SheetCategory, SheetTemplate } from '@/types';

const FILTERS: { id: 'all' | SheetCategory; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'school_custom', label: 'THPT Lê Hoàng Chiếu' },
  { id: 'moet_2025', label: 'Bộ GD&ĐT 2025' },
  { id: 'unt_standard', label: 'Hệ mẫu UnT' },
];

function buildPartSummary(tpl: SheetTemplate): string {
  const parts: string[] = [];
  if (tpl.part1.enabled) parts.push(`${tpl.part1.totalQuestions} ABCD`);
  if (tpl.part2.enabled) parts.push(`${tpl.part2.totalQuestions} Đ/S`);
  if (tpl.part3.enabled) parts.push(`${tpl.part3.totalQuestions} TLN`);
  return parts.join(' • ');
}

function buildMetaSummary(tpl: SheetTemplate): string {
  const meta: string[] = [];
  if (tpl.sbdGrid) meta.push(`SBD ${tpl.sbdGrid.digits} số`);
  if (tpl.hasHandwrittenExamCode) {
    meta.push('Mã đề chọn nhanh');
  } else if (tpl.examCodeGrid) {
    meta.push(`Mã đề ${tpl.examCodeGrid.digits} số`);
  }
  return meta.join(' • ');
}

export default function TemplatesScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<'all' | SheetCategory>('all');

  const filtered =
    filter === 'all' ? SHEET_TEMPLATES : SHEET_TEMPLATES.filter((t) => t.category === filter);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <Text style={styles.title}>Kho mẫu phiếu OMR</Text>
          <Text style={styles.countText}>{filtered.length} mẫu</Text>
        </View>
        <Text style={styles.subtitle}>
          Mẫu riêng THPT Lê Hoàng Chiếu & các mẫu phổ biến hệ UnT
        </Text>
      </View>

      <View style={styles.filterWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <Chip
                key={f.id}
                mode={active ? 'flat' : 'outlined'}
                selected={active}
                showSelectedCheck={false}
                onPress={() => setFilter(f.id)}
                style={[styles.filterChip, active && styles.filterChipActive]}
                textStyle={[styles.filterChipText, active && styles.filterChipTextActive]}
              >
                {f.label}
              </Chip>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
      >
        {filtered.length === 0 ? (
          <Card mode="outlined" style={styles.emptyCard}>
            <Card.Content style={styles.emptyContent}>
              <Ionicons name="grid-outline" size={34} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>Chưa có mẫu phiếu trong nhóm này</Text>
              <Button
                mode="contained-tonal"
                style={styles.resetBtn}
                onPress={() => setFilter('all')}
              >
                Xem tất cả mẫu
              </Button>
            </Card.Content>
          </Card>
        ) : (
          filtered.map((tpl) => {
            const isFeatured = Boolean(tpl.featured);
            const partSummary = buildPartSummary(tpl);
            const metaSummary = buildMetaSummary(tpl);

            return (
              <Card
                key={tpl.id}
                mode="elevated"
                elevation={1}
                style={[styles.card, isFeatured && styles.cardFeatured]}
              >
                <Card.Content style={styles.cardContent}>
                  {isFeatured && (
                    <View style={styles.featuredTag}>
                      <Ionicons name="star" size={11} color={COLORS.primaryDark} />
                      <Text style={styles.featuredTagText}>Mẫu riêng nhà trường</Text>
                    </View>
                  )}

                  <Text style={styles.cardTitle}>{tpl.name}</Text>
                  <Text style={styles.cardSource}>{tpl.schoolOrSource}</Text>

                  <Text style={styles.cardDesc} numberOfLines={3}>
                    {tpl.description}
                  </Text>

                  <View style={styles.summaryBox}>
                    {!!partSummary && (
                      <View style={styles.summaryRow}>
                        <Ionicons name="list-outline" size={14} color={COLORS.primary} />
                        <Text style={styles.summaryPrimary}>{partSummary}</Text>
                      </View>
                    )}
                    {!!metaSummary && (
                      <View style={styles.summaryRow}>
                        <Ionicons name="id-card-outline" size={14} color={COLORS.textSecondary} />
                        <Text style={styles.summarySecondary}>{metaSummary}</Text>
                      </View>
                    )}
                  </View>

                  <Button
                    mode={isFeatured ? 'contained' : 'contained-tonal'}
                    icon="plus-circle-outline"
                    style={styles.useBtn}
                    contentStyle={styles.useBtnContent}
                    labelStyle={styles.useBtnLabel}
                    onPress={() =>
                      router.push({ pathname: '/exam/create', params: { templateId: tpl.id } })
                    }
                  >
                    Dùng mẫu này tạo kỳ thi
                  </Button>
                </Card.Content>
              </Card>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xs,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  title: { ...TYPOGRAPHY.screenTitle, color: COLORS.text, flexShrink: 1 },
  countText: { ...TYPOGRAPHY.caption, color: COLORS.textMuted },
  subtitle: { ...TYPOGRAPHY.bodySmall, color: COLORS.textSecondary, marginTop: 3 },
  filterWrap: {
    flexGrow: 0,
    paddingVertical: SPACING.sm,
  },
  filterRow: {
    paddingHorizontal: SPACING.xl,
    gap: SPACING.sm,
    alignItems: 'center',
  },
  filterChip: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
  },
  filterChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  filterChipTextActive: {
    color: COLORS.textInverse,
  },
  list: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.xxl,
    gap: SPACING.md,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardFeatured: {
    borderColor: COLORS.primary,
    borderWidth: 1.5,
    backgroundColor: COLORS.featuredBg,
  },
  cardContent: {
    paddingVertical: LAYOUT.cardPadding,
    paddingHorizontal: LAYOUT.cardPadding,
  },
  featuredTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    marginBottom: SPACING.sm,
  },
  featuredTagText: {
    color: COLORS.primaryDark,
    fontSize: 11,
    fontWeight: '700',
  },
  cardTitle: { ...TYPOGRAPHY.cardTitle, fontWeight: '800', color: COLORS.text },
  cardSource: {
    ...TYPOGRAPHY.caption,
    color: COLORS.primaryDark,
    fontWeight: '600',
    marginTop: 2,
  },
  cardDesc: {
    ...TYPOGRAPHY.bodySmall,
    color: COLORS.textSecondary,
    marginTop: SPACING.sm,
    marginBottom: SPACING.md,
  },
  summaryBox: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    gap: 6,
    marginBottom: 14,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  summaryPrimary: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: COLORS.text,
  },
  summarySecondary: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  useBtn: {
    borderRadius: RADIUS.md,
  },
  useBtnContent: {
    height: 42,
  },
  useBtnLabel: {
    fontSize: 14,
    fontWeight: '700',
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
  emptyTitle: { ...TYPOGRAPHY.cardTitle, color: COLORS.text, marginTop: SPACING.sm },
  resetBtn: {
    marginTop: SPACING.md,
    borderRadius: RADIUS.md,
  },
});
