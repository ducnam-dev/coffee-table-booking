import { Platform, NativeModules, TurboModuleRegistry } from 'react-native';

const getScriptURL = (): string | undefined => {
  try {
    const turboSourceCode = TurboModuleRegistry.get<{
      getConstants?: () => { scriptURL?: string };
    }>('SourceCode');
    const turboUrl = turboSourceCode?.getConstants?.()?.scriptURL;
    if (turboUrl) return turboUrl;
  } catch {
    // Ignore if TurboModule is unavailable
  }

  return (
    NativeModules.SourceCode?.getConstants?.()?.scriptURL ||
    NativeModules.SourceCode?.scriptURL
  );
};

const getDevHost = (): string => {
  if (Platform.OS === 'web') {
    return typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'localhost';
  }
  // Tự động lấy IP máy tính từ URL gói JS của Expo (tương thích cả New Architecture / TurboModule)
  const scriptURL = getScriptURL();
  if (scriptURL) {
    const match = scriptURL.match(/^https?:\/\/([^:/]+)/);
    if (match && match[1]) {
      return match[1];
    }
  }
  // Dự phòng theo IP Wi-Fi hiện tại của máy tính
  return '192.168.88.184';
};

export const API_CONFIG = {
  BASE_URL: `http://${getDevHost()}:8080/api`,
  FASTAPI_DOCS: `http://${getDevHost()}:8080/docs`,
  TIMEOUT: 3500,
  ENDPOINTS: {
    AUTH_LOGIN: '/auth/login',
    AUTH_SIGNUP: '/auth/signup',
    TABLES: '/tables',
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

