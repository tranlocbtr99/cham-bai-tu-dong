import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Exam, GradedPaper } from '@/types';

function escapeCsv(val: string | number | undefined): string {
  const str = val === undefined ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports exam results to a UTF-8 BOM CSV file that opens cleanly in Microsoft Excel
 * with full Vietnamese diacritics support.
 */
export async function exportExamResultsCsv(exam: Exam, papers: GradedPaper[]): Promise<string> {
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
    p.examCode,
    p.score.toFixed(2),
    p.part1Score.toFixed(2),
    p.part1CorrectCount,
    p.part2Score.toFixed(2),
    p.part2CorrectSubCount,
    p.part3Score.toFixed(2),
    p.part3CorrectCount,
    new Date(p.gradedAt).toLocaleString('vi-VN'),
  ]);

  const bom = '\uFEFF';
  const csvContent =
    bom +
    [headers, ...rows]
      .map((row) => row.map(escapeCsv).join(','))
      .join('\r\n');

  const safeName = exam.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  const fileUri = `${FileSystem.cacheDirectory}BangDiem_${safeName}_${Date.now()}.csv`;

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
