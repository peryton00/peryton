import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CaretDoubleRight, ShieldWarning, Trash } from 'phosphor-react-native';
import { GlassCard } from '@/components/GlassCard';
import { colors, fonts, radii } from '@/theme/tokens';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  kind?: 'delete' | 'action';
  onConfirm: () => void | Promise<void>;
}

type Listener = (opts: ConfirmOptions) => void;
const listeners = new Set<Listener>();

export function confirmAction(opts: ConfirmOptions) {
  listeners.forEach((fn) => fn(opts));
}

const THUMB_SIZE = 44;
const TRACK_PAD = 4;

export function ConfirmDialogHost() {
  const [req, setReq] = useState<ConfirmOptions | null>(null);
  const [busy, setBusy] = useState(false);
  const [trackWidth, setTrackWidth] = useState(0);
  const slideX = useRef(new Animated.Value(0)).current;
  const maxSlideRef = useRef(0);
  const reqRef = useRef<ConfirmOptions | null>(null);
  reqRef.current = req;

  useEffect(() => {
    const onReq: Listener = (opts) => {
      slideX.setValue(0);
      setBusy(false);
      setReq(opts);
    };
    listeners.add(onReq);
    return () => {
      listeners.delete(onReq);
    };
  }, [slideX]);

  const maxSlide = Math.max(0, trackWidth - THUMB_SIZE - TRACK_PAD * 2);
  maxSlideRef.current = maxSlide;

  const executeConfirm = async () => {
    const current = reqRef.current;
    if (!current || busy) return;
    setBusy(true);
    try {
      await current.onConfirm();
    } finally {
      setBusy(false);
      setReq(null);
      slideX.setValue(0);
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (_, g) => {
        const limit = maxSlideRef.current;
        if (limit <= 0) return;
        const clamped = Math.max(0, Math.min(limit, g.dx));
        slideX.setValue(clamped);
      },
      onPanResponderRelease: (_, g) => {
        const limit = maxSlideRef.current;
        if (limit > 0 && g.dx >= limit * 0.88) {
          Animated.timing(slideX, {
            toValue: limit,
            duration: 90,
            useNativeDriver: true,
          }).start(() => {
            void executeConfirm();
          });
        } else {
          // Released halfway or short: spring back and do NOT delete
          Animated.spring(slideX, {
            toValue: 0,
            useNativeDriver: true,
            tension: 150,
            friction: 14,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(slideX, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
      },
    })
  ).current;

  if (!req) return null;
  const isDelete = req.kind === 'delete';

  return (
    <Modal
      visible={Boolean(req)}
      transparent
      animationType="fade"
      onRequestClose={() => { if (!busy) setReq(null); }}
    >
      <View style={styles.backdrop}>
        <GlassCard variant="frosted" style={styles.card}>
          <View style={styles.iconHead}>
            <View style={[styles.iconBadge, isDelete ? styles.badgeDanger : styles.badgeAction]}>
              {isDelete ? (
                <Trash size={20} color={colors.alertText} weight="duotone" />
              ) : (
                <ShieldWarning size={20} color={colors.blueAqua} weight="duotone" />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{req.title}</Text>
              <Text style={styles.message}>{req.message}</Text>
            </View>
          </View>

          {isDelete ? (
            <View style={styles.actionsCol}>
              <View
                style={styles.slideTrack}
                onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
              >
                <View pointerEvents="none" style={styles.slideLabelWrap}>
                  <Text style={styles.slideLabel}>
                    {busy ? 'Deleting...' : req.confirmLabel || 'Slide right to delete'}
                  </Text>
                  {!busy && <CaretDoubleRight size={15} color="rgba(255, 130, 150, 0.75)" />}
                </View>
                <Animated.View
                  {...panResponder.panHandlers}
                  style={[
                    styles.slideThumb,
                    { transform: [{ translateX: slideX }] },
                  ]}
                >
                  <Trash size={18} color="#FFFFFF" weight="bold" />
                </Animated.View>
              </View>

              <Pressable
                disabled={busy}
                onPress={() => setReq(null)}
                style={styles.cancelBtn}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.actionsRow}>
              <Pressable
                disabled={busy}
                onPress={() => setReq(null)}
                style={[styles.cancelBtn, { flex: 1 }]}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                disabled={busy}
                onPress={() => void executeConfirm()}
                style={[styles.confirmBtn, { flex: 1 }]}
              >
                <Text style={styles.confirmText}>
                  {busy ? 'Working...' : req.confirmLabel || 'Confirm'}
                </Text>
              </Pressable>
            </View>
          )}
        </GlassCard>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 6, 13, 0.78)',
    justifyContent: 'center',
    padding: 20,
  },
  card: { width: '100%', gap: 16 },
  iconHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDanger: {
    backgroundColor: colors.alertBg,
    borderWidth: 1,
    borderColor: 'rgba(255, 77, 109, 0.4)',
  },
  badgeAction: {
    backgroundColor: 'rgba(0, 127, 255, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(82, 232, 255, 0.35)',
  },
  title: { fontFamily: fonts.sansSemiBold, fontSize: 16, color: colors.textPrimary },
  message: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSecondary, marginTop: 4, lineHeight: 19 },
  actionsCol: { gap: 10 },
  actionsRow: { flexDirection: 'row', gap: 10 },
  slideTrack: {
    height: 52,
    borderRadius: 26,
    padding: TRACK_PAD,
    backgroundColor: 'rgba(255, 77, 109, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 77, 109, 0.42)',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  slideLabelWrap: {
    position: 'absolute',
    left: 54,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  slideLabel: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 13,
    color: '#FF9EB0',
  },
  slideThumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: '#E11D48',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF4D6D',
    shadowOpacity: 0.45,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  cancelBtn: {
    paddingVertical: 12,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    alignItems: 'center',
  },
  cancelText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textPrimary },
  confirmBtn: {
    paddingVertical: 12,
    borderRadius: radii.pill,
    backgroundColor: colors.blueAzure,
    alignItems: 'center',
  },
  confirmText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: '#FFFFFF' },
});
