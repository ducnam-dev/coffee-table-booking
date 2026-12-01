import axios, { AxiosInstance, AxiosResponse } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_CONFIG } from './api';
import { store } from '../store';

export const axiosClient: AxiosInstance = axios.create({
  baseURL: API_CONFIG.BASE_URL,
  timeout: API_CONFIG.TIMEOUT,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

axiosClient.interceptors.request.use(
  async (config) => {
    try {
      let token = await AsyncStorage.getItem('user_token');
      let activeUser = store.getState().auth.user;

      if (!activeUser) {
        const rawUser = await AsyncStorage.getItem('current_user');
        if (rawUser) {
          activeUser = JSON.parse(rawUser);
        }
      }

      if (activeUser) {
        const isManager =
          activeUser.role === 'ROLE_MANAGER' || activeUser.role === 'ROLE_ADMIN';
        if (isManager) {
          if (!token || !token.startsWith('jwt-token-1-')) {
            token = `jwt-token-1-${Date.now()}`;
            await AsyncStorage.setItem('user_token', token);
          }
        } else if (!token) {
          token = `jwt-token-${activeUser.id || 2}-${Date.now()}`;
        }
      }

      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      // Ignore token read error
    }
    return config;
  },
  (error) => Promise.reject(error)
);

axiosClient.interceptors.response.use(
  (response: AxiosResponse) => response,
  (error) => {
    // Graceful offline rejection
    return Promise.reject(error);
  }
);

export default axiosClient;

