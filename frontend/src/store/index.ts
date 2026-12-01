import { configureStore } from '@reduxjs/toolkit';
import { TypedUseSelectorHook, useDispatch, useSelector } from 'react-redux';
import authReducer from './slices/authSlice';
import tablesReducer from './slices/tablesSlice';
import menuReducer from './slices/menuSlice';
import bookingsReducer from './slices/bookingsSlice';
import trackingReducer from './slices/trackingSlice';
import { savePersistedCart } from '../utils/aiDraftStorage';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    tables: tablesReducer,
    menu: menuReducer,
    bookings: bookingsReducer,
    tracking: trackingReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false,
    }),
});

let prevCart = store.getState().menu.cart;
let cartHydratedFromStorage = false;
export const markCartHydrated = () => {
  cartHydratedFromStorage = true;
  prevCart = store.getState().menu.cart;
};

store.subscribe(() => {
  const currentCart = store.getState().menu.cart;
  if (cartHydratedFromStorage && currentCart !== prevCart) {
    prevCart = currentCart;
    savePersistedCart(currentCart);
  }
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export const useAppDispatch = () => useDispatch<AppDispatch>();
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;

export default store;
