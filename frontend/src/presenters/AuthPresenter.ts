import { UserModel } from '../models/UserModel';
import { getApiErrorMessage } from '../config/axiosClient';
import { User } from '../types';

export interface AuthViewInterface {
  showLoading: (loading: boolean) => void;
  showError: (message: string) => void;
  onLoginSuccess: (user: User) => void;
  onRegisterSuccess: (user: User) => void;
}

export class AuthPresenter {
  private view: AuthViewInterface;

  constructor(view: AuthViewInterface) {
    this.view = view;
  }

  async handleLogin(username: string, password: string):Promise<void> {
    if (!username.trim()) {
      this.view.showError('Vui lòng nhập tên đăng nhập');
      return;
    }
    if (!password.trim()) {
      this.view.showError('Vui lòng nhập mật khẩu');
      return;
    }

    try {
      this.view.showLoading(true);
      const user = await UserModel.login(username, password);
      this.view.showLoading(false);
      this.view.onLoginSuccess(user);
    } catch (err) {
      this.view.showLoading(false);
      this.view.showError(getApiErrorMessage(err, 'Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin.'));
    }
  }

  async handleRegister(data: {
    username: string;
    password: string;
    confirmPassword: string;
    email: string;
    fullName: string;
    phone?: string;
  }): Promise<void> {
    if (!data.username.trim() || !data.password.trim() || !data.email.trim() || !data.fullName.trim()) {
      this.view.showError('Vui lòng điền đầy đủ các trường thông tin bắt buộc');
      return;
    }
    if (data.password !== data.confirmPassword) {
      this.view.showError('Mật khẩu xác nhận không khớp');
      return;
    }

    try {
      this.view.showLoading(true);
      const user = await UserModel.register({
        username: data.username,
        password: data.password,
        email: data.email,
        fullName: data.fullName,
        phone: data.phone,
      });
      this.view.showLoading(false);
      this.view.onRegisterSuccess(user);
    } catch (err) {
      this.view.showLoading(false);
      this.view.showError(
        getApiErrorMessage(err, err instanceof Error ? err.message : 'Đăng ký không thành công.')
      );
    }
  }

  async quickDemoLogin(role: 'manager' | 'customer' | 'admin'): Promise<void> {
    if (role === 'manager' || role === 'admin') {
      await this.handleLogin('manager', 'manager');
    } else {
      await this.handleLogin('customer', 'customer');
    }
  }
}

export default AuthPresenter;

