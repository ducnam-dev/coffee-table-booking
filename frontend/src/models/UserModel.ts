import AsyncStorage from '@react-native-async-storage/async-storage';
import { axiosClient } from '../config/axiosClient';
import { User } from '../types';

const USER_STORAGE_KEY = 'current_user';
const TOKEN_STORAGE_KEY = 'user_token';

const DEMO_USERS: Record<string, User> = {
  manager: {
    id: 1,
    username: 'manager',
    email: 'manager@pamcoffee.vn',
    fullName: 'Quản Lý Pam Coffee',
    phone: '0901234567',
    role: 'ROLE_MANAGER',
    isActive: true,
  },
  admin: {
    id: 1,
    username: 'manager',
    email: 'manager@pamcoffee.vn',
    fullName: 'Quản Lý Pam Coffee',
    phone: '0901234567',
    role: 'ROLE_MANAGER',
    isActive: true,
  },
  customer: {
    id: 2,
    username: 'customer',
    email: 'customer@pamcoffee.vn',
    fullName: 'Nguyễn Văn Khách',
    phone: '0987654321',
    role: 'ROLE_CUSTOMER',
    isActive: true,
  },
  khachhang: {
    id: 2,
    username: 'customer',
    email: 'customer@pamcoffee.vn',
    fullName: 'Nguyễn Văn Khách',
    phone: '0987654321',
    role: 'ROLE_CUSTOMER',
    isActive: true,
  },
};

export class UserModel {
  static async login(username: string, password: string): Promise<User> {
    const cleanUser = username.trim();
    const cleanPass = password.trim();
    try {
      const response = await axiosClient.post('/auth/login', {
        username: cleanUser,
        password: cleanPass,
      });
      const data = response.data;
      const isManager =
        data.role === 'ROLE_MANAGER' ||
        data.role === 'ROLE_ADMIN' ||
        data.roles?.[0] === 'ROLE_MANAGER' ||
        data.roles?.[0] === 'ROLE_ADMIN';
      const user: User = {
        id: data.id || (isManager ? 1 : 2),
        username: data.username,
        email: data.email,
        fullName: data.fullName || data.username,
        phone: data.phone || '0901234567',
        role: isManager ? 'ROLE_MANAGER' : 'ROLE_CUSTOMER',
        isActive: true,
      };
      const tokenToSave = data.token || `jwt-token-${user.id}-${Date.now()}`;
      await AsyncStorage.setItem(TOKEN_STORAGE_KEY, tokenToSave);
      await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
      return user;
    } catch (err: any) {
      if (err?.response) {
        throw err;
      }
      // Fallback for offline demo
      const isManagerFallback =
        cleanUser.toLowerCase().includes('manager') ||
        cleanUser.toLowerCase().includes('admin');
      const user = DEMO_USERS[cleanUser.toLowerCase()] || {
        id: isManagerFallback ? 1 : 2,
        username: cleanUser,
        email: `${cleanUser}@gmail.com`,
        fullName: cleanUser,
        phone: '0900000000',
        role: isManagerFallback ? 'ROLE_MANAGER' : 'ROLE_CUSTOMER',
        isActive: true,
      };
      await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
      const fallbackToken = `jwt-token-${user.id}-${Date.now()}`;
      await AsyncStorage.setItem(TOKEN_STORAGE_KEY, fallbackToken);
      return user;
    }
  }

  static async register(userData: { username: string; password: string; email: string; fullName: string; phone?: string }): Promise<User> {
    try {
      const response = await axiosClient.post('/auth/signup', userData);
      const data = response.data;
      const newUser: User = {
        id: data.id || Date.now(),
        username: data.username || userData.username,
        email: data.email || userData.email,
        fullName: data.fullName || userData.fullName || userData.username,
        phone: data.phone ?? userData.phone ?? '',
        role: 'ROLE_CUSTOMER',
        isActive: true,
      };
      if (data.token) {
        await AsyncStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      }
      await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(newUser));
      return newUser;
    } catch (err: any) {
      if (err?.response) {
        throw err;
      }
      const newUser: User = {
        id: Date.now(),
        username: userData.username,
        email: userData.email,
        fullName: userData.fullName,
        phone: userData.phone || '',
        role: 'ROLE_CUSTOMER',
        isActive: true,
      };
      await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(newUser));
      await AsyncStorage.setItem(TOKEN_STORAGE_KEY, `jwt-token-${newUser.id}-${Date.now()}`);
      return newUser;
    }
  }

  static async getAllUsers(): Promise<User[]> {
    const res = await axiosClient.get('/users');
    if (Array.isArray(res.data)) {
      return res.data.map((u: any) => ({
        id: u.id,
        username: u.username,
        email: u.email,
        fullName: u.fullName || u.username,
        phone: u.phone || '',
        role: u.role === 'ROLE_MANAGER' || u.role === 'ROLE_ADMIN' ? 'ROLE_MANAGER' : 'ROLE_CUSTOMER',
        isActive: !u.locked,
      }));
    }
    return [];
  }

  static async setUserLockStatus(userId: number, lock: boolean): Promise<User> {
    const res = await axiosClient.put(`/users/${userId}/lock?lock=${lock}`);
    const u = res.data;
    return {
      id: u.id,
      username: u.username,
      email: u.email,
      fullName: u.fullName || u.username,
      phone: u.phone || '',
      role: u.role === 'ROLE_MANAGER' || u.role === 'ROLE_ADMIN' ? 'ROLE_MANAGER' : 'ROLE_CUSTOMER',
      isActive: !u.locked,
    };
  }

  static async getCurrentUser(): Promise<User | null> {
    try {
      const data = await AsyncStorage.getItem(USER_STORAGE_KEY);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  static async logout(): Promise<void> {
    await AsyncStorage.removeItem(USER_STORAGE_KEY);
    await AsyncStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export default UserModel;

