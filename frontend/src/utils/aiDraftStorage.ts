import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppliedPromotion, CoffeeTable, OrderItem } from '../types';

const AI_CART_KEY = 'pam_ai_cart_v1';
const AI_BOOKING_DRAFT_KEY = 'pam_ai_booking_draft_v1';

export type AIBookingStep = 'time' | 'suggest_prompt' | 'pick_table' | 'account_promo' | 'confirm' | 'result';

export interface AIBookingDraft {
  step: AIBookingStep;
  reservationDate: string;
  reservationTime: string;
  guestCount: number;
  note: string;
  wantsSuggestion: boolean | null;
  selectedTable: (CoffeeTable & { suggestReason?: string; areaLabel?: string }) | null;
  promoCode: string;
  appliedPromo: AppliedPromotion | null;
  supplementPhone: string;
  idempotencyKey: string;
  resumeAfterLogin?: boolean;
}

export async function savePersistedCart(cart: OrderItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(AI_CART_KEY, JSON.stringify(cart));
  } catch {
    // Ignore storage error
  }
}

export async function loadPersistedCart(): Promise<OrderItem[]> {
  try {
    const raw = await AsyncStorage.getItem(AI_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveAIBookingDraft(draft: AIBookingDraft | null): Promise<void> {
  try {
    if (!draft) {
      await AsyncStorage.removeItem(AI_BOOKING_DRAFT_KEY);
      return;
    }
    await AsyncStorage.setItem(AI_BOOKING_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage error
  }
}

export async function loadAIBookingDraft(): Promise<AIBookingDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(AI_BOOKING_DRAFT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AIBookingDraft;
  } catch {
    return null;
  }
}

