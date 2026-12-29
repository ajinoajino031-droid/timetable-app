import { App as CapApp } from '@capacitor/app';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Keyboard } from '@capacitor/keyboard';
import { Network } from '@capacitor/network';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export async function initNativeChrome(isDark: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    // Top app bar is dark navy in both themes, so keep status bar icons light (Style.Dark)
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: isDark ? '#0b1220' : '#0f172a' });
  } catch {
    // Ignore on platforms where status bar styling isn't supported
  }
  try {
    await Keyboard.setScroll({ isDisabled: false });
  } catch {
    // Ignore
  }
}

export async function hideNativeSplash(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await SplashScreen.hide({ fadeOutDuration: 280 });
  } catch {
    // Ignore
  }
}

export async function syncStatusBarTheme(isDark: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: isDark ? '#0b1220' : '#0f172a' });
  } catch {
    // Ignore
  }
}

export async function checkOnlineStatus(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  }
  try {
    const status = await Network.getStatus();
    return status.connected;
  } catch {
    return true;
  }
}

export async function subscribeNetwork(onChange: (online: boolean) => void): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) {
    const onOnline = () => onChange(true);
    const onOffline = () => onChange(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }
  const handle = await Network.addListener('networkStatusChange', (status) => {
    onChange(status.connected);
  });
  return () => {
    void handle.remove();
  };
}

export async function subscribeBackButton(handler: () => void): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }
  const handle = await CapApp.addListener('backButton', () => {
    handler();
  });
  return () => {
    void handle.remove();
  };
}

export async function exitNativeApp(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await CapApp.exitApp();
  }
}

export async function subscribeAppUrlOpen(
  onUrl: (url: string) => void,
): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }
  const handle = await CapApp.addListener('appUrlOpen', (event) => {
    if (event.url) onUrl(event.url);
  });
  return () => {
    void handle.remove();
  };
}

/** Saves CSV natively & opens Android Share Sheet; falls back to browser download on web */
export async function saveAndShareCsv(filename: string, csvContent: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  const writeResult = await Filesystem.writeFile({
    path: filename,
    data: csvContent,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });

  await Share.share({
    title: filename,
    text: 'Shared from Timetable Studio',
    url: writeResult.uri,
    dialogTitle: 'Export or share timetable CSV',
  });
}

/** Pick avatar photo natively on Android via Camera/Gallery; returns Blob + extension */
export async function pickNativeAvatar(): Promise<{ blob: Blob; ext: string } | null> {
  if (!Capacitor.isNativePlatform()) return null;

  const photo = await Camera.getPhoto({
    quality: 80,
    allowEditing: true,
    resultType: CameraResultType.DataUrl,
    source: CameraSource.Prompt,
    width: 512,
    height: 512,
  });

  if (!photo.dataUrl) return null;
  const res = await fetch(photo.dataUrl);
  const blob = await res.blob();
  return { blob, ext: photo.format || 'jpeg' };
}
