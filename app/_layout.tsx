import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PaperProvider } from 'react-native-paper';
import { ensureSeedData } from '@/storage/storage';
import { COLORS, PAPER_THEME } from '@/constants/theme';

export default function RootLayout() {
  useEffect(() => {
    ensureSeedData().catch(() => {});
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <SafeAreaProvider>
        <PaperProvider theme={PAPER_THEME}>
          <StatusBar style="dark" translucent backgroundColor="transparent" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: COLORS.bg },
              animation: 'slide_from_right',
              headerTintColor: COLORS.text,
              headerStyle: { backgroundColor: COLORS.surface },
              headerTitleStyle: {
                fontWeight: '700',
                fontSize: 17,
                color: COLORS.text,
              },
              headerShadowVisible: false,
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen
              name="exam/create"
              options={{
                headerShown: true,
                title: 'Tạo kỳ thi mới',
              }}
            />
            <Stack.Screen
              name="exam/[id]"
              options={{
                headerShown: true,
                title: 'Chi tiết kỳ thi',
              }}
            />
            <Stack.Screen
              name="exam/keys"
              options={{
                headerShown: true,
                title: 'Nhập đáp án',
              }}
            />
            <Stack.Screen
              name="scan/[examId]"
              options={{
                headerShown: false,
                presentation: 'fullScreenModal',
              }}
            />
            <Stack.Screen
              name="paper/[paperId]"
              options={{
                headerShown: true,
                title: 'Chi tiết bài đã chấm',
              }}
            />
          </Stack>
        </PaperProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
