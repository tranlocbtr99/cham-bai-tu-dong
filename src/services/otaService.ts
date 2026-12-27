import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

export interface OtaCheckResult {
  status: 'up_to_date' | 'update_available' | 'updated' | 'dev_mode' | 'error';
  message: string;
  currentVersion: string;
  updateId?: string;
  channel?: string;
  latestReleaseUrl?: string;
  latestReleaseTag?: string;
  apkDownloadUrl?: string;
  releaseNotes?: string;
}

export function getAppVersionInfo() {
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const runtimeVersion =
    typeof Updates.runtimeVersion === 'string' ? Updates.runtimeVersion : version;
  const channel = Updates.channel || (Constants.expoConfig?.extra?.otaChannel as string) || 'production';
  const updateId = Updates.updateId ? Updates.updateId.slice(0, 8) : 'embedded';
  const isEmbedded = Updates.isEmbeddedLaunch;

  return {
    version,
    runtimeVersion,
    channel,
    updateId,
    isEmbedded,
    githubRepo: (Constants.expoConfig?.extra?.githubRepo as string) || 'tranlocbtr99/cham-bai-tu-dong',
  };
}

/**
 * Compares two semantic version strings (e.g. "1.2.0" vs "v1.1.9").
 * Returns > 0 if a > b, < 0 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split(/[-+]/)[0]
      .split('.')
      .map((n) => {
        const parsed = Number.parseInt(n, 10);
        return Number.isFinite(parsed) ? parsed : 0;
      });

  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da !== db) return da > db ? 1 : -1;
  }
  return 0;
}

async function checkGithubReleaseFallback(
  githubRepo: string,
  currentVersion: string,
  channel: string
): Promise<OtaCheckResult | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`https://api.github.com/repos/${githubRepo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (res.ok) {
      const data = await res.json();
      const latestTag: string = typeof data?.tag_name === 'string' ? data.tag_name : '';
      if (latestTag && compareSemver(latestTag, currentVersion) > 0) {
        const assets: { name?: string; browser_download_url?: string }[] = Array.isArray(data?.assets)
          ? data.assets
          : [];
        const apkAsset = assets.find(
          (a) =>
            typeof a?.name === 'string' &&
            a.name.toLowerCase().endsWith('.apk') &&
            typeof a?.browser_download_url === 'string'
        );
        return {
          status: 'update_available',
          message: `Có phiên bản mới ${latestTag} trên GitHub!`,
          currentVersion,
          channel,
          latestReleaseTag: latestTag,
          latestReleaseUrl: typeof data?.html_url === 'string' ? data.html_url : undefined,
          apkDownloadUrl: apkAsset?.browser_download_url,
          releaseNotes: typeof data?.body === 'string' ? data.body : undefined,
        };
      }
    }
  } catch {
    // Ignore offline or timeout errors
  } finally {
    clearTimeout(timeoutId);
  }
  return null;
}

function localizeOtaError(err: unknown): string {
  const raw = err instanceof Error ? err.message.toLowerCase() : '';
  if (
    raw.includes('network') ||
    raw.includes('offline') ||
    raw.includes('timeout') ||
    raw.includes('connect') ||
    raw.includes('host')
  ) {
    return 'Không có kết nối mạng hoặc không thể kết nối máy chủ cập nhật. Vui lòng kiểm tra mạng và thử lại.';
  }
  if (raw.includes('fetch') && raw.includes('update')) {
    return 'Không thể tải gói cập nhật OTA lúc này. Vui lòng thử lại sau.';
  }
  return 'Chưa thể kiểm tra cập nhật OTA lúc này. Vui lòng kiểm tra kết nối mạng hoặc thử lại sau.';
}

/**
 * Checks for OTA updates via Expo Updates (EAS Update) and optionally falls back
 * to checking the latest GitHub Release tag for native APK updates.
 */
export async function checkForOtaUpdate(): Promise<OtaCheckResult> {
  const info = getAppVersionInfo();

  // In Expo Go or development builds, expo-updates is disabled
  if (__DEV__ || !Updates.isEnabled) {
    const ghRelease = await checkGithubReleaseFallback(info.githubRepo, info.version, info.channel);
    if (ghRelease) return ghRelease;

    return {
      status: 'dev_mode',
      message: 'Đang chạy ở chế độ phát triển. Bản cài đặt APK/EAS sẽ tự động cập nhật OTA.',
      currentVersion: info.version,
      channel: info.channel,
    };
  }

  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) {
      const ghRelease = await checkGithubReleaseFallback(info.githubRepo, info.version, info.channel);
      if (ghRelease) return ghRelease;

      return {
        status: 'up_to_date',
        message: 'Ứng dụng đã ở phiên bản mới nhất.',
        currentVersion: info.version,
        updateId: info.updateId,
        channel: info.channel,
      };
    }

    await Updates.fetchUpdateAsync();
    return {
      status: 'updated',
      message: 'Đã tải xong bản cập nhật OTA mới! Khởi động lại ứng dụng để áp dụng.',
      currentVersion: info.version,
      channel: info.channel,
    };
  } catch (err) {
    // Gracefully fall back to GitHub Releases check (e.g., local release APK without EAS remote URL)
    const ghRelease = await checkGithubReleaseFallback(info.githubRepo, info.version, info.channel);
    if (ghRelease) return ghRelease;

    return {
      status: 'error',
      message: localizeOtaError(err),
      currentVersion: info.version,
      channel: info.channel,
    };
  }
}

export async function applyOtaUpdateNow(): Promise<void> {
  if (!__DEV__ && Updates.isEnabled) {
    await Updates.reloadAsync();
  }
}

/**
 * Downloads the latest APK directly inside the app and launches Android's package installer.
 */
export async function downloadAndInstallApk(
  apkUrl: string,
  versionTag: string,
  onProgress?: (percent: number) => void
): Promise<void> {
  if (Platform.OS !== 'android') {
    throw new Error('Cài đặt APK trực tiếp chỉ hỗ trợ trên thiết bị Android.');
  }

  const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!baseDir) {
    throw new Error('Không thể truy cập bộ nhớ tạm để tải bản cập nhật.');
  }

  const safeTag = versionTag.replace(/[^a-zA-Z0-9._-]/g, '_');
  const destUri = `${baseDir}ChamBaiTuDong-${safeTag}.apk`;

  // Remove old cached APK with same name if present
  try {
    const info = await FileSystem.getInfoAsync(destUri);
    if (info.exists) {
      await FileSystem.deleteAsync(destUri, { idempotent: true });
    }
  } catch {
    // Ignore cleanup errors
  }

  const downloadResumable = FileSystem.createDownloadResumable(
    apkUrl,
    destUri,
    {},
    (progress) => {
      if (onProgress && progress.totalBytesExpectedToWrite > 0) {
        const pct = Math.min(
          100,
          Math.max(0, Math.round((progress.totalBytesWritten / progress.totalBytesExpectedToWrite) * 100))
        );
        onProgress(pct);
      }
    }
  );

  const result = await downloadResumable.downloadAsync();
  if (!result || result.status !== 200) {
    throw new Error('Tải file cài đặt thất bại. Vui lòng kiểm tra mạng và thử lại.');
  }

  onProgress?.(100);
  const contentUri = await FileSystem.getContentUriAsync(result.uri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    // FLAG_GRANT_READ_URI_PERMISSION (1)
    flags: 1,
    type: 'application/vnd.android.package-archive',
  });
}
