import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle, Info, Trash, WarningCircle } from 'phosphor-react-native';
import { fonts } from '@/theme/tokens';

export type IslandTone = 'success' | 'error' | 'info' | 'delete';

interface ToastPayload {
  id: number;
  message: string;
  tone: IslandTone;
}

type Listener = (payload: ToastPayload) => void;
const listeners = new Set<Listener>();
let seq = 0;

export function notify(message: string, tone: IslandTone = 'info') {
  const payload: ToastPayload = { id: ++seq, message, tone };
  listeners.forEach((fn) => fn(payload));
}

const TONE_STYLE: Record<IslandTone, { bg: string; border: string; accent: string }> = {
  success: { bg: 'rgba(6, 26, 22, 0.94)', border: 'rgba(52, 211, 153, 0.48)', accent: '#34D399' },
  error: { bg: 'rgba(34, 10, 18, 0.94)', border: 'rgba(255, 92, 122, 0.52)', accent: '#FF708D' },
  delete: { bg: 'rgba(34, 16, 10, 0.94)', border: 'rgba(251, 146, 60, 0.52)', accent: '#FB923C' },
  info: { bg: 'rgba(6, 14, 36, 0.94)', border: 'rgba(82, 232, 255, 0.45)', accent: '#52E8FF' },
};

export function DynamicIslandHost() {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastPayload | null>(null);
  const anim = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onToast: Listener = (payload) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      setToast(payload);
      anim.setValue(0);
      Animated.spring(anim, {
        toValue: 1,
        useNativeDriver: true,
        tension: 120,
        friction: 14,
      }).start();
      timerRef.current = setTimeout(() => {
        Animated.timing(anim, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }).start(() => setToast(null));
      }, 3200);
    };
    listeners.add(onToast);
    return () => {
      listeners.delete(onToast);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [anim]);

  if (!toast) return null;
  const palette = TONE_STYLE[toast.tone];
  const Icon =
    toast.tone === 'success'
      ? CheckCircle
      : toast.tone === 'error'
        ? WarningCircle
        : toast.tone === 'delete'
          ? Trash
          : Info;

  return (
    <View pointerEvents="none" style={[styles.wrap, { top: Math.max(insets.top + 8, 16) }]}>
      <Animated.View
        style={[
          styles.pill,
          {
            backgroundColor: palette.bg,
            borderColor: palette.border,
            opacity: anim,
            transform: [
              {
                translateY: anim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-18, 0],
                }),
              },
              {
                scale: anim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.9, 1],
                }),
              },
            ],
          },
        ]}
      >
        <Icon size={17} color={palette.accent} weight="fill" />
        <Text style={styles.text} numberOfLines={2}>
          {toast.message}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: 420,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  text: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: '#F1F6FF',
    flexShrink: 1,
  },
});
