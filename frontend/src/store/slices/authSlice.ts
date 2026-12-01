import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { User } from '../../types';

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  guestBrowsing: boolean;
  pendingReturnScreen: string | null;
  isLoading: boolean;
}

const initialState: AuthState = {
  user: null,
  isAuthenticated: false,
  guestBrowsing: false,
  pendingReturnScreen: null,
  isLoading: false,
};

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setUser: (state, action: PayloadAction<User | null>) => {
      state.user = action.payload;
      state.isAuthenticated = !!action.payload;
      state.guestBrowsing = false;
      state.isLoading = false;
    },
    updateUser: (state, action: PayloadAction<Partial<User>>) => {
      if (state.user) {
        state.user = { ...state.user, ...action.payload };
      }
    },
    enterGuestBrowse: (state) => {
      state.guestBrowsing = true;
    },
    exitGuestBrowse: (state) => {
      state.guestBrowsing = false;
    },
    setPendingReturnScreen: (state, action: PayloadAction<string | null>) => {
      state.pendingReturnScreen = action.payload;
    },
    setLoading: (state, action: PayloadAction<boolean>) => {
      state.isLoading = action.payload;
    },
    logout: (state) => {
      state.user = null;
      state.isAuthenticated = false;
      state.guestBrowsing = false;
      state.isLoading = false;
    },
  },
});

export const {
  setUser,
  updateUser,
  enterGuestBrowse,
  exitGuestBrowse,
  setPendingReturnScreen,
  setLoading,
  logout,
} = authSlice.actions;
export default authSlice.reducer;
