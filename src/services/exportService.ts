import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { AppSettings } from '@/storage/storage';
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

export interface DiagnosticExportProgress {
  done: number;
  total: number;
  copiedImages: number;
  missingImages: number;
}

export interface DiagnosticExportResult {
  directoryUri: string;
  paperCount: number;
  examCount: number;
  copiedImages: number;
  missingImages: number;
  jsonUri: string;
}

function sanitizeSbdForFilename(sbd: string | undefined): string {
  const clean = (sbd || 'no_sbd').replace(/[^a-zA-Z0-9_-]+/g, '');
  return clean || 'no_sbd';
}

/**
 * Exports all exams, settings, and graded papers (full JSON metadata + all existing JPEG photos)
 * into a user-selected directory via Android Storage Access Framework (SAF).
 */
export async function exportDiagnosticBackup(
  exams: Exam[],
  papers: GradedPaper[],
  settings: AppSettings,
  onProgress?: (progress: DiagnosticExportProgress) => void
): Promise<DiagnosticExportResult> {
  const { StorageAccessFramework } = FileSystem;
  const permissions = await StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permissions.granted) {
    throw new Error('CANCELLED');
  }

  const dirUri = permissions.directoryUri;
  const total = papers.length;
  let copiedImages = 0;
  let missingImages = 0;

  const exportedPapers: Array<
    GradedPaper & {
      exportedImageFile: string | null;
      imageExists: boolean;
      imageSizeBytes: number;
    }
  > = [];

  for (let i = 0; i < papers.length; i++) {
    const p = papers[i];
    const seq = String(i + 1).padStart(2, '0');
    const sbdTag = sanitizeSbdForFilename(p.studentSbd);
    let exportedImageFile: string | null = null;
    let imageExists = false;
    let imageSizeBytes = 0;

    if (p.imageUri) {
      try {
        const info = await FileSystem.getInfoAsync(p.imageUri, { size: true });
        if (info.exists && !info.isDirectory) {
          imageExists = true;
          imageSizeBytes = typeof info.size === 'number' ? info.size : 0;
          const baseName = `paper_${seq}_${sbdTag}`;
          const b64 = await FileSystem.readAsStringAsync(p.imageUri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          const destUri = await StorageAccessFramework.createFileAsync(
            dirUri,
            baseName,
            'image/jpeg'
          );
          await FileSystem.writeAsStringAsync(destUri, b64, {
            encoding: FileSystem.EncodingType.Base64,
          });
          exportedImageFile = `${baseName}.jpg`;
          copiedImages++;
        } else {
          missingImages++;
        }
      } catch {
        missingImages++;
      }
    } else {
      missingImages++;
    }

    exportedPapers.push({
      ...p,
      exportedImageFile,
      imageExists,
      imageSizeBytes,
    });

    onProgress?.({
      done: i + 1,
      total,
      copiedImages,
      missingImages,
    });
  }

  const payload = {
    exportedAt: new Date().toISOString(),
    appVersion: '1.0.9',
    summary: {
      examCount: exams.length,
      paperCount: papers.length,
      copiedImages,
      missingImages,
    },
    settings,
    exams,
    papers: exportedPapers,
  };

  const jsonUri = await StorageAccessFramework.createFileAsync(
    dirUri,
    'diagnostic_dump',
    'application/json'
  );
  await FileSystem.writeAsStringAsync(jsonUri, JSON.stringify(payload, null, 2), {
    encoding: FileSystem.EncodingType.UTF8,
  });

  return {
    directoryUri: dirUri,
    paperCount: papers.length,
    examCount: exams.length,
    copiedImages,
    missingImages,
    jsonUri,
  };
}
