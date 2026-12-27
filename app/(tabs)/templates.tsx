import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { SHEET_TEMPLATES } from '@/omr/templates';
import { SheetCategory } from '@/types';

const FILTERS: { id: 'all' | SheetCategory; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'school_custom', label: 'THPT Lê Hoàng Chiếu' },
  { id: 'moet_2025', label: 'Bộ GD&ĐT 2025' },
  { id: 'unt_standard', label: 'Hệ mẫu UnT' },
];

export default function TemplatesScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<'all' | SheetCategory>('all');

  const filtered =
    filter === 'all' ? SHEET_TEMPLATES : SHEET_TEMPLATES.filter((t) => t.category === filter);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Kho mẫu phiếu OMR</Text>
        <Text style={styles.subtitle}>
          Tích hợp mẫu riêng THPT Lê Hoàng Chiếu & đầy đủ mẫu phổ biến của UnT Chấm Bài
        </Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filterRow}
      >
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <TouchableOpacity
              key={f.id}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setFilter(f.id)}
            >
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.list}>
        {filtered.map((tpl) => {
          const isFeatured = Boolean(tpl.featured);
          return (
            <View
              key={tpl.id}
              style={[styles.card, isFeatured && styles.cardFeatured]}
            >
              <View style={styles.cardHeader}>
                <View style={{ flex: 1 }}>
                  {isFeatured && (
                    <View style={styles.featuredTag}>
                      <Ionicons name="star" size={11} color="#FFFFFF" />
                      <Text style={styles.featuredTagText}>MẪU RIÊNG NHÀ TRƯỜNG</Text>
                    </View>
                  )}
                  <Text style={styles.cardTitle}>{tpl.name}</Text>
                  <Text style={styles.cardSource}>{tpl.schoolOrSource}</Text>
                </View>
              </View>

              <Text style={styles.cardDesc}>{tpl.description}</Text>

              <View style={styles.specRow}>
                {tpl.sbdGrid && (
                  <View style={styles.specPill}>
                    <Text style={styles.specText}>SBD {tpl.sbdGrid.digits} số</Text>
                  </View>
                )}
                {tpl.hasHandwrittenExamCode ? (
                  <View style={styles.specPill}>
                    <Text style={styles.specText}>Mã đề chọn nhanh</Text>
                  </View>
                ) : tpl.examCodeGrid ? (
                  <View style={styles.specPill}>
                    <Text style={styles.specText}>Mã đề {tpl.examCodeGrid.digits} số</Text>
                  </View>
                ) : null}
                {tpl.part1.enabled && (
                  <View style={[styles.specPill, styles.specPillBlue]}>
                    <Text style={[styles.specText, styles.specTextBlue]}>
                      P.I: {tpl.part1.totalQuestions} ABCD
                    </Text>
                  </View>
                )}
                {tpl.part2.enabled && (
                  <View style={[styles.specPill, styles.specPillGreen]}>
                    <Text style={[styles.specText, styles.specTextGreen]}>
                      P.II: {tpl.part2.totalQuestions} Đ/S
                    </Text>
                  </View>
                )}
                {tpl.part3.enabled && (
                  <View style={[styles.specPill, styles.specPillAmber]}>
                    <Text style={[styles.specText, styles.specTextAmber]}>
                      P.III: {tpl.part3.totalQuestions} TLN
                    </Text>
                  </View>
                )}
              </View>

              <TouchableOpacity
                style={[styles.useBtn, isFeatured && styles.useBtnFeatured]}
                onPress={() =>
                  router.push({ pathname: '/exam/create', params: { templateId: tpl.id } })
                }
              >
                <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
                <Text style={styles.useBtnText}>Dùng mẫu này tạo kỳ thi</Text>
              </TouchableOpacity>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.sm,
  },
  title: { fontSize: 22, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 13, color: COLORS.textSecondary, marginTop: 4, lineHeight: 18 },
  filterScroll: { maxHeight: 50, marginVertical: 8 },
  filterRow: { paddingHorizontal: SPACING.xl, gap: 8, alignItems: 'center' },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterChipText: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary },
  filterChipTextActive: { color: '#FFFFFF' },
  list: { paddingHorizontal: SPACING.lg, paddingBottom: 32, gap: 14 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.sm,
  },
  cardFeatured: {
    borderColor: COLORS.primary,
    borderWidth: 1.5,
    backgroundColor: '#F8FBFF',
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  featuredTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    marginBottom: 6,
  },
  featuredTagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  cardSource: { fontSize: 12, color: COLORS.primaryDark, fontWeight: '600', marginTop: 2 },
  cardDesc: { fontSize: 13, color: COLORS.textSecondary, lineHeight: 19, marginBottom: 12 },
  specRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  specPill: {
    backgroundColor: COLORS.borderLight,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  specPillBlue: { backgroundColor: COLORS.primaryLight },
  specPillGreen: { backgroundColor: COLORS.successLight },
  specPillAmber: { backgroundColor: COLORS.warningLight },
  specText: { fontSize: 11, fontWeight: '700', color: COLORS.textSecondary },
  specTextBlue: { color: COLORS.primaryDark },
  specTextGreen: { color: COLORS.successDark },
  specTextAmber: { color: '#B45309' },
  useBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.darkSurface,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
  },
  useBtnFeatured: { backgroundColor: COLORS.primary },
  useBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
});
