import Constants from 'expo-constants';
import * as Updates from 'expo-updates';

export interface OtaCheckResult {
  status: 'up_to_date' | 'update_available' | 'updated' | 'dev_mode' | 'error';
  message: string;
  currentVersion: string;
  updateId?: string;
  channel?: string;
  latestReleaseUrl?: string;
  latestReleaseTag?: string;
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
 * Checks for OTA updates via Expo Updates (EAS Update) and optionally falls back
 * to checking the latest GitHub Release tag for native APK updates.
 */
export async function checkForOtaUpdate(): Promise<OtaCheckResult> {
  const info = getAppVersionInfo();

  // In Expo Go or development builds, expo-updates is disabled
  if (__DEV__ || !Updates.isEnabled) {
    // Still check GitHub Releases so users can see if a newer APK exists
    try {
      const res = await fetch(`https://api.github.com/repos/${info.githubRepo}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (res.ok) {
        const data = await res.json();
        const latestTag: string = data.tag_name || '';
        const cleanLatest = latestTag.replace(/^v/i, '');
        if (cleanLatest && cleanLatest !== info.version) {
          return {
            status: 'update_available',
            message: `Có bản phát hành mới ${latestTag} trên GitHub!`,
            currentVersion: info.version,
            channel: info.channel,
            latestReleaseTag: latestTag,
            latestReleaseUrl: data.html_url,
          };
        }
      }
    } catch {
      // Ignore offline errors
    }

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
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Không thể kiểm tra cập nhật OTA.',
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
