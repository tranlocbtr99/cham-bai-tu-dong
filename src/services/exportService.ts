import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Exam, GradedPaper } from '@/types';

function escapeCsv(val: string | number | null | undefined): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatScore(val: number): string {
  return Number.isFinite(val) ? val.toFixed(2) : '0.00';
}

function formatGradedAt(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('vi-VN');
}

function sanitizeFilenameSegment(name: string): string {
  const cleaned = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return cleaned || 'KyThi';
}

/**
 * Exports exam results to a UTF-8 BOM CSV file that opens cleanly in Microsoft Excel
 * with full Vietnamese diacritics support.
 */
export async function exportExamResultsCsv(exam: Exam, papers: GradedPaper[]): Promise<string> {
  const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!baseDir) {
    throw new Error('Không thể truy cập thư mục lưu trữ trên thiết bị.');
  }

  const headers = [
    'STT',
    'SBD',
    'Họ và tên',
    'Mã đề',
    'Tổng điểm',
    'Điểm Phần I',
    'Đúng Phần I',
    'Điểm Phần II',
    'Đúng ý Phần II',
    'Điểm Phần III',
    'Đúng Phần III',
    'Thời gian chấm',
  ];

  const rows = papers.map((p, idx) => [
    idx + 1,
    p.studentSbd || 'Chưa nhận diện',
    p.studentName || '',
    p.examCode || '',
    formatScore(p.score),
    formatScore(p.part1Score),
    p.part1CorrectCount ?? 0,
    formatScore(p.part2Score),
    p.part2CorrectSubCount ?? 0,
    formatScore(p.part3Score),
    p.part3CorrectCount ?? 0,
    formatGradedAt(p.gradedAt),
  ]);

  const bom = '\uFEFF';
  const csvContent =
    bom +
    [headers, ...rows]
      .map((row) => row.map(escapeCsv).join(','))
      .join('\r\n');

  const safeName = sanitizeFilenameSegment(exam.name);
  const fileUri = `${baseDir}BangDiem_${safeName}_${Date.now()}.csv`;

  await FileSystem.writeAsStringAsync(fileUri, csvContent, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(fileUri, {
      mimeType: 'text/csv',
      dialogTitle: `Xuất bảng điểm - ${exam.name}`,
      UTI: 'public.comma-separated-values-text',
    });
  }

  return fileUri;
}
