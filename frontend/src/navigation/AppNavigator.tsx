import React, { useEffect } from 'react';
import { StyleSheet, View, Platform, Text, Pressable } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, LinkingOptions } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, typography, shadows, spacing } from '../theme/designTokens';
import { useAppDispatch, useAppSelector } from '../store';
import { setPendingReturnScreen } from '../store/slices/authSlice';
import { AdminBookingNotifier } from '../components/AdminBookingNotifier';

// Auth Views
import { LoginView } from '../views/auth/LoginView';
import { RegisterView } from '../views/auth/RegisterView';

// Customer Views
import { HomeView } from '../views/customer/HomeView';
import { MenuView } from '../views/customer/MenuView';
import { DrinkDetailView } from '../views/customer/DrinkDetailView';
import { TablesView } from '../views/customer/TablesView';
import { BookingView } from '../views/customer/BookingView';
import { BookingDetailView } from '../views/customer/BookingDetailView';
import { MyBookingsView } from '../views/customer/MyBookingsView';
import { ProfileView } from '../views/customer/ProfileView';
import { NotificationsView } from '../views/customer/NotificationsView';
import { AICoffeeAssistantView } from '../views/customer/AICoffeeAssistantView';
import { FavoritesView } from '../views/customer/FavoritesView';

// Admin Views
import { AdminDashboardView } from '../views/admin/AdminDashboardView';
import { AdminBookingsView } from '../views/admin/AdminBookingsView';
import { AdminTablesView } from '../views/admin/AdminTablesView';
import { AdminMenuView } from '../views/admin/AdminMenuView';
import { AdminUsersView } from '../views/admin/AdminUsersView';
import { AdminUserTrackingView } from '../views/admin/AdminUserTrackingView';
import { AdminPromotionsView } from '../views/admin/AdminPromotionsView';

const Stack = createNativeStackNavigator();
export const navigationRef = createNavigationContainerRef<any>();
const Tab = createBottomTabNavigator();

function CustomerTabs() {
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'ios' ? 24 : 8);

  return (
    <Tab.Navigator
      id="customer-tabs"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primaryDark,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          height: 54 + bottomInset,
          paddingBottom: bottomInset,
          paddingTop: 6,
          ...shadows.soft,
        },
        tabBarLabelStyle: styles.tabBarLabel,
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeView}
        options={{
          tabBarLabel: 'Trang chủ',
          tabBarAccessibilityLabel: 'Trang chủ',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'cafe' : 'cafe-outline'} size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Menu"
        component={MenuView}
        options={{
          tabBarLabel: 'Thực đơn',
          tabBarAccessibilityLabel: 'Thực đơn đồ uống',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'book' : 'book-outline'} size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="AICoffeeAssistant"
        component={AICoffeeAssistantView}
        options={{
          tabBarLabel: 'Pam AI',
          tabBarAccessibilityLabel: 'Trợ lý chọn đồ uống Pam AI',
          tabBarIcon: ({ color, size, focused }) => (
            <View style={focused ? styles.aiIconFocused : undefined}>
              <Ionicons name={focused ? 'sparkles' : 'sparkles-outline'} size={size} color={focused ? colors.primary : color} />
            </View>
          ),
        }}
      />
      <Tab.Screen
        name="Booking"
        component={BookingView}
        options={{
          tabBarLabel: 'Đặt bàn',
          tabBarAccessibilityLabel: 'Đặt bàn giữ chỗ',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'calendar' : 'calendar-outline'} size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileView}
        options={{
          tabBarLabel: 'Cá nhân',
          tabBarAccessibilityLabel: 'Tài khoản cá nhân',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} size={size} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

const linking: LinkingOptions<any> = {
  prefixes: [],
  config: {
    screens: {
      Login: 'login',
      Register: 'register',
      CustomerTabs: {
        path: '',
        screens: {
          Home: '',
          Menu: 'menu',
          AICoffeeAssistant: 'ai-sommelier',
          Booking: 'booking',
          Profile: 'profile',
        },
      },
      DrinkDetail: 'drink-detail',
      Tables: 'tables',
      BookingDetail: 'booking-ticket',
      MyBookings: 'my-bookings',
      Notifications: 'notifications',
      Favorites: 'favorites',
      AdminDashboard: 'admin',
      AdminBookings: 'admin/bookings',
      AdminTables: 'admin/tables',
      AdminMenu: 'admin/menu',
      AdminUsers: 'admin/users',
      AdminUserTracking: 'admin/tracking',
      AdminPromotions: 'admin/promotions',
    },
  },
};

export function AppNavigator() {
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector((state) => state.auth.isAuthenticated);
  const guestBrowsing = useAppSelector((state) => state.auth.guestBrowsing);
  const pendingReturnScreen = useAppSelector((state) => state.auth.pendingReturnScreen);
  const user = useAppSelector((state) => state.auth.user);
  const isManager = user?.role === 'ROLE_MANAGER' || user?.role === 'ROLE_ADMIN';
  const [skipFocused, setSkipFocused] = React.useState(false);

  useEffect(() => {
    if (
      isAuthenticated &&
      !isManager &&
      (pendingReturnScreen === 'AICoffeeAssistant' || pendingReturnScreen === 'Booking')
    ) {
      const target = pendingReturnScreen;
      dispatch(setPendingReturnScreen(null));
      setTimeout(() => {
        if (navigationRef.isReady()) {
          navigationRef.navigate('CustomerTabs', { screen: target });
        }
      }, 60);
    }
  }, [dispatch, isAuthenticated, isManager, pendingReturnScreen]);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const styleId = 'pam-a11y-global-styles';
      if (!document.getElementById(styleId)) {
        const styleEl = document.createElement('style');
        styleEl.id = styleId;
        styleEl.textContent = `
          html, body { overflow-x: hidden; min-height: 100dvh; background-color: ${colors.background}; }
          #root { min-height: 100dvh; display: flex; flex-direction: column; }
          *:focus-visible { outline: 2px solid ${colors.borderActive} !important; outline-offset: 2px !important; }
          button, [role="button"], a { cursor: pointer; }
        `;
        document.head.appendChild(styleEl);
      }
    }
  }, []);

  const handleSkipToContent = () => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const mainEl = document.getElementById('main-content');
      mainEl?.focus?.();
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {Platform.OS === 'web' && (
        <Pressable
          onPress={handleSkipToContent}
          onFocus={() => setSkipFocused(true)}
          onBlur={() => setSkipFocused(false)}
          accessibilityRole="link"
          accessibilityLabel="Bỏ qua đến nội dung chính"
          style={skipFocused ? styles.skipLinkVisible : styles.skipLinkHidden}
        >
          <Text style={styles.skipLinkText}>Bỏ qua đến nội dung chính</Text>
        </Pressable>
      )}
      <View nativeID="main-content" style={{ flex: 1 }}>
        <NavigationContainer ref={navigationRef} linking={linking}>
          <Stack.Navigator id="root-stack" screenOptions={{ headerShown: false }}>
            {!isAuthenticated && !guestBrowsing ? (
              <>
                <Stack.Screen name="Login" component={LoginView} />
                <Stack.Screen name="Register" component={RegisterView} />
              </>
            ) : isManager ? (
              <>
                <Stack.Screen name="AdminDashboard" component={AdminDashboardView} />
                <Stack.Screen name="AdminBookings" component={AdminBookingsView} />
                <Stack.Screen name="AdminTables" component={AdminTablesView} />
                <Stack.Screen name="AdminMenu" component={AdminMenuView} />
                <Stack.Screen name="AdminUsers" component={AdminUsersView} />
                <Stack.Screen name="AdminUserTracking" component={AdminUserTrackingView} />
                <Stack.Screen name="AdminPromotions" component={AdminPromotionsView} />
                <Stack.Screen name="CustomerTabs" component={CustomerTabs} />
                <Stack.Screen name="DrinkDetail" component={DrinkDetailView} />
                <Stack.Screen name="Tables" component={TablesView} />
                <Stack.Screen name="BookingDetail" component={BookingDetailView} />
                <Stack.Screen name="MyBookings" component={MyBookingsView} />
                <Stack.Screen name="Notifications" component={NotificationsView} />
                <Stack.Screen name="Favorites" component={FavoritesView} />
              </>
            ) : (
              <>
                <Stack.Screen name="CustomerTabs" component={CustomerTabs} />
                <Stack.Screen name="DrinkDetail" component={DrinkDetailView} />
                <Stack.Screen name="Tables" component={TablesView} />
                <Stack.Screen name="BookingDetail" component={BookingDetailView} />
                <Stack.Screen name="MyBookings" component={MyBookingsView} />
                <Stack.Screen name="Notifications" component={NotificationsView} />
                <Stack.Screen name="Favorites" component={FavoritesView} />
                <Stack.Screen name="AdminDashboard" component={AdminDashboardView} />
                <Stack.Screen name="AdminBookings" component={AdminBookingsView} />
                <Stack.Screen name="AdminTables" component={AdminTablesView} />
                <Stack.Screen name="AdminMenu" component={AdminMenuView} />
                <Stack.Screen name="AdminUsers" component={AdminUsersView} />
                <Stack.Screen name="AdminUserTracking" component={AdminUserTrackingView} />
                <Stack.Screen name="AdminPromotions" component={AdminPromotionsView} />
              </>
            )}
          </Stack.Navigator>
        </NavigationContainer>
      </View>
      {isAuthenticated && isManager && <AdminBookingNotifier navigationRef={navigationRef} />}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    height: 64,
    paddingBottom: 8,
    paddingTop: 8,
    ...shadows.soft,
  },
  tabBarLabel: {
    ...typography.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  aiIconFocused: {
    backgroundColor: colors.primarySubtle,
    borderRadius: 16,
    padding: 2,
  },
  skipLinkHidden: {
    position: 'absolute',
    top: -100,
    left: spacing.lg,
    zIndex: 2000,
  },
  skipLinkVisible: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.lg,
    zIndex: 2000,
    backgroundColor: colors.espresso,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    minHeight: 44,
    justifyContent: 'center',
    ...shadows.medium,
  },
  skipLinkText: {
    ...typography.bodySmall,
    color: colors.textInverse,
    fontWeight: '700',
  },
});

export default AppNavigator;
