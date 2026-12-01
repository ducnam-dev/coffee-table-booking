import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider as ReduxProvider } from 'react-redux';
import { TamaguiProvider } from 'tamagui';
import { store, markCartHydrated } from './src/store';
import { hydrateCart } from './src/store/slices/menuSlice';
import { loadPersistedCart } from './src/utils/aiDraftStorage';
import { tamaguiConfig } from './src/theme/tamagui.config';
import { AppNavigator } from './src/navigation/AppNavigator';

export default function App() {
  useEffect(() => {
    loadPersistedCart().then((saved) => {
      if (saved.length > 0) {
        store.dispatch(hydrateCart(saved));
      }
      markCartHydrated();
    });
  }, []);

  return (
    <ReduxProvider store={store}>
      <TamaguiProvider config={tamaguiConfig} defaultTheme="light">
        <SafeAreaProvider>
          <StatusBar style="dark" />
          <AppNavigator />
        </SafeAreaProvider>
      </TamaguiProvider>
    </ReduxProvider>
  );
}
