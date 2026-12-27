import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ensureSeedData } from '@/storage/storage';
import { COLORS } from '@/constants/theme';

export default function RootLayout() {
  useEffect(() => {
    ensureSeedData().catch(() => {});
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: COLORS.bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="exam/create"
          options={{
            headerShown: true,
            title: 'Tạo kỳ thi mới',
            headerTintColor: COLORS.text,
            headerStyle: { backgroundColor: COLORS.surface },
          }}
        />
        <Stack.Screen
          name="exam/[id]"
          options={{
            headerShown: true,
            title: 'Chi tiết kỳ thi',
            headerTintColor: COLORS.text,
            headerStyle: { backgroundColor: COLORS.surface },
          }}
        />
        <Stack.Screen
          name="exam/keys"
          options={{
            headerShown: true,
            title: 'Nhập đáp án',
            headerTintColor: COLORS.text,
            headerStyle: { backgroundColor: COLORS.surface },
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
            headerTintColor: COLORS.text,
            headerStyle: { backgroundColor: COLORS.surface },
          }}
        />
      </Stack>
    </GestureHandlerRootView>
  );
}
