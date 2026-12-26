import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import {
  IBMPlexSans_400Regular,
  IBMPlexSans_500Medium,
  IBMPlexSans_600SemiBold,
  IBMPlexSans_700Bold,
} from '@expo-google-fonts/ibm-plex-sans';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/lib/auth';
import { connectRealtimeEvents } from '@/lib/api';
import { ConfirmDialogHost } from '@/components/ConfirmDialog';
import { DynamicIslandHost } from '@/components/DynamicIsland';
import { PerytonSplash } from '@/components/PerytonSplash';
import { colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { hydrated, user } = useAuth();
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    return connectRealtimeEvents();
  }, [user?.role]);

  const [fontsLoaded, fontError] = useFonts({
    Nevera: require('../assets/fonts/Nevera-Regular.otf'),
    Croparo: require('../assets/fonts/Croparo.otf'),
    IBMPlexSans_400Regular,
    IBMPlexSans_500Medium,
    IBMPlexSans_600SemiBold,
    IBMPlexSans_700Bold,
  });

  const ready = hydrated && (fontsLoaded || Boolean(fontError));

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  const handleSplashFinish = useCallback(() => {
    setSplashDone(true);
  }, []);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bgCanvas },
          animation: 'fade_from_bottom',
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
        <Stack.Screen name="clients/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="projects/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="terms" options={{ presentation: 'modal' }} />
      </Stack>
      <DynamicIslandHost />
      <ConfirmDialogHost />
      {!splashDone ? <PerytonSplash ready={ready} onFinish={handleSplashFinish} /> : null}
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
});
