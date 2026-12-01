import AsyncStorage from '@react-native-async-storage/async-storage';
import { axiosClient, getApiErrorMessage, isOfflineError } from '../config/axiosClient';
import { User } from '../types';

const USER_STORAGE_KEY = 'current_user';
const TOKEN_STORAGE_KEY = 'user_token';

const mapAuthUser = (data: any, fallbackUsername = ''): User => {
  const isManager =
    data.role === 'ROLE_MANAGER' ||
    data.role === 'ROLE_ADMIN' ||
    data.roles?.[0] === 'ROLE_MANAGER' ||
    data.roles?.[0] === 'ROLE_ADMIN';

  return {
    id: data.id,
    username: data.username || fallbackUsername,
    email: data.email || '',
    fullName: data.fullName || data.username || fallbackUsername,
    phone: data.phone || '',
    role: isManager ? 'ROLE_MANAGER' : 'ROLE_CUSTOMER',
    isActive: true,
  };
};

export class UserModel {
  static async login(username: string, password: string): Promise<User> {
    try {
      const response = await axiosClient.post('/auth/login', { username, password });
      const data = response.data;
      const user = mapAuthUser(data, username);
      if (data.token) {
        await AsyncStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      }
      await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
      return user;
    } catch (err) {
      if (isOfflineError(err)) {
        throw new Error('Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.');
      }
      throw new Error(getApiErrorMessage(err, 'Sai tài khoản hoặc mật khẩu.'));
    }
  }

  static async register(userData: {
    username: string;
    password: string;
    email: string;
    fullName: string;
    phone?: string;
  }): Promise<User> {
    try {
      const response = await axiosClient.post('/auth/signup', userData);
      const data = response.data;
      const user = mapAuthUser(data, userData.username);
      if (data.token) {
        await AsyncStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      }
      await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
      return user;
    } catch (err) {
      if (isOfflineError(err)) {
        throw new Error('Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.');
      }
      throw new Error(getApiErrorMessage(err, 'Đăng ký không thành công. Vui lòng kiểm tra lại thông tin.'));
    }
  }

  static async fetchMe(): Promise<User> {
    const res = await axiosClient.get('/auth/me');
    const user = mapAuthUser(res.data);
    await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    return user;
  }

  static async updateMyPhone(phone: string): Promise<User> {
    const res = await axiosClient.put('/auth/me', { phone });
    const user = mapAuthUser(res.data);
    await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    return user;
  }

  /** Danh sách tài khoản (chỉ Quản lý). */
  static async getAllUsers(): Promise<User[]> {
    const res = await axiosClient.get('/users');
    return (res.data || []).map((u: any) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      fullName: u.fullName || u.username,
      phone: u.phone || '',
      role: u.role,
      isActive: !u.locked,
    }));
  }

  /** Khóa / mở khóa tài khoản (chỉ Quản lý). */
  static async setLocked(userId: number, locked: boolean): Promise<void> {
    await axiosClient.put(`/users/${userId}/lock`, null, { params: { lock: locked } });
  }

  static async getCurrentUser(): Promise<User | null> {
    try {
      const data = await AsyncStorage.getItem(USER_STORAGE_KEY);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  static async hasToken(): Promise<boolean> {
    try {
      const token = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
      return Boolean(token && token.trim());
    } catch {
      return false;
    }
  }

  static async logout(): Promise<void> {
    await AsyncStorage.removeItem(USER_STORAGE_KEY);
    await AsyncStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export default UserModel;
