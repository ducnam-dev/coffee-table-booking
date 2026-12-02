import { Platform, NativeModules, TurboModuleRegistry } from 'react-native';

const FALLBACK_LAN_HOST = '192.168.1.89';

const ENV_PUBLIC_API_URL = process.env.EXPO_PUBLIC_API_URL;

const resolveConfiguredApiOrigin = (rawUrl?: string): string | null => {
  const cleaned = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!cleaned || !/^https?:\/\//i.test(cleaned)) return null;
  return cleaned.replace(/\/api$/i, '');
};

const extractHost = (raw?: string | null): string | null => {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  const withProto = cleaned.match(/^[a-zA-Z+.-]+:\/\/([^:/]+)/);
  const host = withProto?.[1] ?? cleaned.match(/^([0-9a-zA-Z.-]+):\d+/)?.[1] ?? null;
  if (!host || host.endsWith('.exp.direct') || host.endsWith('.expo.dev')) {
    return null;
  }
  return host;
};

const getDevHost = (): string => {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.hostname) {
      return window.location.hostname === 'localhost' ? '127.0.0.1' : window.location.hostname;
    }
    return '127.0.0.1';
  }

  try {
    // React Native 0.74+ / 0.88 Bridgeless TurboModule dùng getConstants().scriptURL
    const sourceCodeTurbo = TurboModuleRegistry?.get?.('SourceCode') as any;
    const expoConstants = NativeModules?.ExponentConstants?.getConstants?.() ?? NativeModules?.ExponentConstants;
    const candidates: Array<string | undefined> = [
      sourceCodeTurbo?.getConstants?.()?.scriptURL,
      NativeModules?.SourceCode?.getConstants?.()?.scriptURL,
      NativeModules?.SourceCode?.scriptURL,
      expoConstants?.experienceUrl,
      expoConstants?.linkingUri,
      expoConstants?.manifest2?.extra?.expoGo?.debuggerHost,
      expoConstants?.manifest2?.extra?.expoClient?.hostUri,
      expoConstants?.debuggerHost,
    ];

    for (const candidate of candidates) {
      const host = extractHost(candidate);
      if (host) {
        return host;
      }
    }
  } catch {
    // Bỏ qua nếu native module chưa sẵn sàng
  }

  return FALLBACK_LAN_HOST;
};

export const API_CONFIG = {
  get BASE_URL(): string {
    const publicOrigin = resolveConfiguredApiOrigin(ENV_PUBLIC_API_URL);
    if (publicOrigin) return `${publicOrigin}/api`;
    return `http://${getDevHost()}:8080/api`;
  },
  get FASTAPI_DOCS(): string {
    const publicOrigin = resolveConfiguredApiOrigin(ENV_PUBLIC_API_URL);
    if (publicOrigin) return `${publicOrigin}/docs`;
    return `http://${getDevHost()}:8080/docs`;
  },
  TIMEOUT: 8000,
  ENDPOINTS: {
    AUTH_LOGIN: '/auth/login',
    AUTH_SIGNUP: '/auth/signup',
    AUTH_ME: '/auth/me',
    TABLES: '/tables',
    TABLES_AVAILABLE: '/tables/available',
    MENU: '/menu',
    RESERVATIONS: '/reservations',
    USERS: '/users',
    AI_RECOMMEND: '/ai/recommend',
    TRACKING_EVENT: '/tracking/event',
    TRACKING_FAVORITES: '/tracking/favorites',
    TRACKING_RECOMMENDATIONS: '/tracking/recommendations',
    TRACKING_ANALYTICS: '/tracking/analytics',
    PROMOTIONS: '/promotions',
  },
};

export default API_CONFIG;

