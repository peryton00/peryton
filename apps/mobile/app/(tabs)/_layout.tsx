import React, { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Animated, Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, Tabs, usePathname, useRouter } from 'expo-router';
import { BlurTargetView, BlurView } from 'expo-blur';
import { Directions, Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Briefcase,
  ChartLineUp,
  FileText,
  GearSix,
  Plus,
  Receipt,
  UsersThree,
} from 'phosphor-react-native';
import { useAuth } from '@/lib/auth';
import { useBackStep } from '@/components/FadeSwitch';
import { colors } from '@/theme/tokens';

const TAB_ICONS: Record<
  string,
  (color: string, weight: 'fill' | 'regular') => React.ReactNode
> = {
  index: (c, w) => <ChartLineUp size={22} color={c} weight={w} />,
  clients: (c, w) => <UsersThree size={22} color={c} weight={w} />,
  projects: (c, w) => <Briefcase size={22} color={c} weight={w} />,
  invoices: (c, w) => <Receipt size={22} color={c} weight={w} />,
  settings: (c, w) => <GearSix size={22} color={c} weight={w} />,
};

interface GlassTabBarProps {
  state: { index: number; routes: Array<{ key: string; name: string }> };
  descriptors: Record<string, { options?: { title?: string } }>;
  navigation?: {
    emit?: (e: { type: 'tabPress'; target: string; canPreventDefault: boolean }) => {
      defaultPrevented: boolean;
    };
    navigate?: (name: string) => void;
  };
}

function GlassTabBar({
  state,
  descriptors,
  navigation,
  blurTargetRef,
  keyboardOpen,
}: GlassTabBarProps & {
  blurTargetRef: RefObject<ComponentRef<typeof View> | null>;
  keyboardOpen: boolean;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [barWidth, setBarWidth] = useState(0);
  const count = state.routes.length;
  const tabWidth = barWidth > 0 ? (barWidth - 12) / count : 0;

  const translateX = useRef(new Animated.Value(0)).current;
  const iconScales = useRef(state.routes.map((_, i) => new Animated.Value(i === state.index ? 1.08 : 1))).current;

  useEffect(() => {
    if (tabWidth > 0) {
      Animated.spring(translateX, {
        toValue: state.index * tabWidth,
        useNativeDriver: true,
        tension: 130,
        friction: 15,
      }).start();
    }
    iconScales.forEach((anim, idx) => {
      Animated.spring(anim, {
        toValue: idx === state.index ? 1.1 : 1,
        useNativeDriver: true,
        tension: 140,
        friction: 12,
      }).start();
    });
  }, [state.index, tabWidth, translateX, iconScales]);

  if (keyboardOpen) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.dockWrap, { bottom: Math.max(insets.bottom, 12) }]}
    >
      <View
        style={styles.dock}
        onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
      >
        <BlurView
          tint="dark"
          intensity={75}
          blurMethod="dimezisBlurView"
          blurTarget={blurTargetRef}
          style={styles.fill}
        />
        <View style={styles.glassSheen} />

        {tabWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activePill,
              {
                width: Math.min(54, tabWidth - 8),
                left: 6 + (tabWidth - Math.min(54, tabWidth - 8)) / 2,
                transform: [{ translateX }],
              },
            ]}
          />
        )}

        <View style={styles.row}>
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const title = descriptors[route.key]?.options?.title;
            const renderIcon = TAB_ICONS[route.name] ?? TAB_ICONS.index;

            const onPress = () => {
              const event = navigation?.emit?.({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event?.defaultPrevented) {
                if (navigation?.navigate) {
                  navigation.navigate(route.name);
                } else {
                  router.navigate(
                    (route.name === 'index' ? '/(tabs)' : `/(tabs)/${route.name}`) as never
                  );
                }
              }
            };

            return (
              <Pressable
                key={route.key}
                accessibilityRole="button"
                accessibilityState={focused ? { selected: true } : {}}
                accessibilityLabel={title ?? route.name}
                onPress={onPress}
                style={styles.tabBtn}
              >
                <Animated.View style={{ transform: [{ scale: iconScales[index] }] }}>
                  {renderIcon(
                    focused ? '#FFFFFF' : 'rgba(204, 228, 255, 0.72)',
                    focused ? 'fill' : 'regular'
                  )}
                </Animated.View>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

function QuickCreateFab() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;

  const toggle = (next?: boolean) => {
    const target = next ?? !open;
    setOpen(target);
    Animated.spring(anim, {
      toValue: target ? 1 : 0,
      useNativeDriver: true,
      tension: 140,
      friction: 14,
    }).start();
  };

  useBackStep(open, () => toggle(false));

  const launch = (path: string) => {
    toggle(false);
    router.navigate(path as never);
  };

  const bottomOffset = Math.max(insets.bottom, 12) + 74;

  return (
    <>
      {open && (
        <Pressable style={styles.fabBackdrop} onPress={() => toggle(false)} />
      )}
      <View
        pointerEvents="box-none"
        style={[styles.fabCluster, { bottom: bottomOffset }]}
      >
        {open && (
          <Animated.View
            style={[
              styles.fabMenu,
              {
                opacity: anim,
                transform: [
                  {
                    translateY: anim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [14, 0],
                    }),
                  },
                  {
                    scale: anim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.92, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <Pressable
              style={styles.fabItem}
              onPress={() => launch('/(tabs)/invoices?create=1')}
            >
              <Receipt size={17} color={colors.blueAqua} weight="duotone" />
              <Text style={styles.fabItemText}>New Invoice</Text>
            </Pressable>
            <Pressable
              style={styles.fabItem}
              onPress={() => launch('/(tabs)/projects?create=1')}
            >
              <Briefcase size={17} color={colors.blueElectric} weight="duotone" />
              <Text style={styles.fabItemText}>New Project</Text>
            </Pressable>
            <Pressable
              style={styles.fabItem}
              onPress={() => launch('/(tabs)/projects?createDoc=1')}
            >
              <FileText size={17} color={colors.blueSky} weight="duotone" />
              <Text style={styles.fabItemText}>New Document / PRD</Text>
            </Pressable>
            <Pressable
              style={styles.fabItem}
              onPress={() => launch('/(tabs)/clients?create=1')}
            >
              <UsersThree size={17} color={colors.blueArgentina} weight="duotone" />
              <Text style={styles.fabItemText}>New Client</Text>
            </Pressable>
          </Animated.View>
        )}

        <Pressable
          onPress={() => toggle()}
          accessibilityRole="button"
          accessibilityLabel="Quick create"
          style={styles.fabBtn}
        >
          <Animated.View
            style={{
              transform: [
                {
                  rotate: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0deg', '45deg'],
                  }),
                },
              ],
            }}
          >
            <Plus size={22} color="#FFFFFF" weight="bold" />
          </Animated.View>
        </Pressable>
      </View>
    </>
  );
}

const TAB_ORDER = ['index', 'clients', 'projects', 'invoices', 'settings'] as const;

export default function TabsLayout() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const blurTargetRef = useRef<ComponentRef<typeof View> | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s = Keyboard.addListener(showEv, () => setKeyboardOpen(true));
    const h = Keyboard.addListener(hideEv, () => setKeyboardOpen(false));
    return () => {
      s.remove();
      h.remove();
    };
  }, []);

  const currentTabIdx = Math.max(
    0,
    TAB_ORDER.findIndex((name) =>
      name === 'index'
        ? pathname === '/' || pathname === '/(tabs)' || pathname === '/index'
        : pathname.endsWith(`/${name}`)
    )
  );

  const flingLeft = Gesture.Fling()
    .direction(Directions.LEFT)
    .runOnJS(true)
    .onEnd(() => {
      if (currentTabIdx < TAB_ORDER.length - 1) {
        const next = TAB_ORDER[currentTabIdx + 1];
        router.navigate((next === 'index' ? '/(tabs)' : `/(tabs)/${next}`) as never);
      }
    });

  const flingRight = Gesture.Fling()
    .direction(Directions.RIGHT)
    .runOnJS(true)
    .onEnd(() => {
      if (currentTabIdx > 0) {
        const prev = TAB_ORDER[currentTabIdx - 1];
        router.navigate((prev === 'index' ? '/(tabs)' : `/(tabs)/${prev}`) as never);
      }
    });

  const swipeNav = Gesture.Race(flingLeft, flingRight);

  if (!hydrated) return null;

  if (hydrated && !user) {
    return <Redirect href="/login" />;
  }

  return (
    <GestureDetector gesture={swipeNav}>
      <View style={{ flex: 1 }}>
        <BlurTargetView ref={blurTargetRef} style={{ flex: 1 }}>
          <Tabs
            backBehavior="history"
            tabBar={(props) => (
              <GlassTabBar
                {...(props as unknown as GlassTabBarProps)}
                blurTargetRef={blurTargetRef}
                keyboardOpen={keyboardOpen}
              />
            )}
            screenOptions={{
              headerShown: false,
              animation: 'shift',
              transitionSpec: {
                animation: 'timing',
                config: {
                  duration: 240,
                },
              },
            }}
          >
            <Tabs.Screen name="index" options={{ title: 'Dashboard' }} />
            <Tabs.Screen name="clients" options={{ title: 'Clients' }} />
            <Tabs.Screen name="projects" options={{ title: 'Projects' }} />
            <Tabs.Screen name="invoices" options={{ title: 'Invoices' }} />
            <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
          </Tabs>
        </BlurTargetView>
        {!keyboardOpen && <QuickCreateFab />}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  dockWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  dock: {
    width: '100%',
    maxWidth: 400,
    height: 62,
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(153, 204, 255, 0.30)',
    backgroundColor: 'rgba(10, 26, 68, 0.42)',
    shadowColor: '#0015FF',
    shadowOpacity: 0.32,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
    justifyContent: 'center',
  },
  fill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  glassSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(12, 30, 76, 0.36)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.24)',
  },
  activePill: {
    position: 'absolute',
    top: 8,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0, 127, 255, 0.38)',
    borderWidth: 1,
    borderColor: 'rgba(153, 204, 255, 0.50)',
    shadowColor: colors.blueElectric,
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    height: '100%',
  },
  tabBtn: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(4, 6, 13, 0.35)',
  },
  fabCluster: {
    position: 'absolute',
    right: 22,
    alignItems: 'flex-end',
    gap: 10,
  },
  fabMenu: {
    minWidth: 196,
    padding: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(8, 18, 44, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(153, 204, 255, 0.32)',
    shadowColor: '#0015FF',
    shadowOpacity: 0.38,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
    gap: 4,
  },
  fabItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  fabItemText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#F2F7FF',
  },
  fabBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(0, 127, 255, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(173, 255, 255, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#007FFF',
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
});
