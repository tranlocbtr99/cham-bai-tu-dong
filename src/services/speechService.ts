import * as Speech from 'expo-speech';

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function readTwoDigitNumber(n: number): string {
  if (n < 0) return `âm ${readTwoDigitNumber(-n)}`;
  if (n < 10) return DIGITS[n] ?? String(n);
  if (n === 10) return 'mười';
  if (n < 20) {
    const unit = n % 10;
    if (unit === 5) return 'mười lăm';
    return `mười ${DIGITS[unit]}`;
  }
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const unit = n % 10;
    if (unit === 0) return `${DIGITS[tens]} mươi`;
    if (unit === 1) return `${DIGITS[tens]} mốt`;
    if (unit === 4) return `${DIGITS[tens]} tư`;
    if (unit === 5) return `${DIGITS[tens]} lăm`;
    return `${DIGITS[tens]} ${DIGITS[unit]}`;
  }
  return String(n);
}

function readFractionDigits(frac: string): string {
  if (frac.length === 1) {
    return DIGITS[Number(frac)] ?? frac;
  }
  if (frac.length === 2) {
    if (frac[0] === '0') {
      return `không ${DIGITS[Number(frac[1])] ?? frac[1]}`;
    }
    return readTwoDigitNumber(Number(frac));
  }
  return frac
    .split('')
    .map((d) => DIGITS[Number(d)] ?? d)
    .join(' ');
}

/**
 * Formats a numeric score into natural Vietnamese speech text.
 * Examples:
 * - 10   -> "Mười điểm"
 * - 8.5  -> "Tám phẩy năm điểm"
 * - 7.25 -> "Bảy phẩy hai lăm điểm"
 * - 6.05 -> "Sáu phẩy không năm điểm"
 */
export function formatScoreVietnamese(score: number): string {
  const safe = Number.isFinite(score) ? Math.max(0, Math.round(score * 100) / 100) : 0;
  const fixed = safe.toFixed(2).replace(/\.?0+$/, '');
  const [intStr, fracStr] = fixed.split('.');

  const intWords = readTwoDigitNumber(Number(intStr));
  const rawPhrase = fracStr
    ? `${intWords} phẩy ${readFractionDigits(fracStr)} điểm`
    : `${intWords} điểm`;

  return rawPhrase.charAt(0).toUpperCase() + rawPhrase.slice(1);
}

/**
 * Speaks a graded score aloud in Vietnamese using expo-speech.
 * Stops any ongoing speech first so rapid consecutive scans never queue up.
 */
export function speakScoreVietnamese(score: number, studentName?: string): void {
  const scorePhrase = formatScoreVietnamese(score);
  const cleanName = studentName?.trim();
  const utterance = cleanName
    ? `${cleanName}, ${scorePhrase.charAt(0).toLowerCase()}${scorePhrase.slice(1)}`
    : scorePhrase;

  try {
    Speech.stop();
    Speech.speak(utterance, {
      language: 'vi-VN',
      rate: 1.05,
    });
  } catch {
    // Ignore TTS errors on devices without a speech engine
  }
}
