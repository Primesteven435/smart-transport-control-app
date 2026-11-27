import React, { useCallback, useEffect, useRef, memo } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors, FontSize, Radii, SharedStyles, Spacing } from '@/constants/theme';

interface AutonomousPanelProps {
  sendJSON: (obj: object) => void;
  connected: boolean;
  mode: 'manual' | 'auto';
  autoState: string;
  distance: number;
}

const STATES_STEPPER = [
  { label: 'Search Object', keys: ['MOVE_FORWARD_SEARCH'], desc: 'Driving forward searching for object' },
  { label: 'Stop & Align', keys: ['STOP_PICK', 'PICK_PREPARE'], desc: 'Object detected! Halting and lowering arm' },
  { label: 'Pick Object', keys: ['PICK_GRAP', 'PICK_LIFT'], desc: 'Closing gripper and lifting object up' },
  { label: 'Drive to Drop Zone', keys: ['MOVE_FORWARD_DROP'], desc: 'Driving forward towards the drop zone' },
  { label: 'Release Object', keys: ['STOP_DROP', 'DROP_RELEASE'], desc: 'Arrived at drop zone, opening gripper' },
  { label: 'Reset Robot', keys: ['RETURN_HOME'], desc: 'Returning arm to starting position' },
];

function PulsingIndicator() {
  const anim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 0.3, duration: 700, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);

  return <Animated.Text style={[styles.pulseIcon, { opacity: anim }]}>🔴</Animated.Text>;
}

function AutonomousPanel({
  sendJSON,
  connected,
  mode,
  autoState,
  distance,
}: AutonomousPanelProps) {
  const isAuto = mode === 'auto';

  const handleStartAuto = useCallback(() => {
    if (connected) sendJSON({ type: 'set_mode', mode: 'auto' });
  }, [connected, sendJSON]);

  const handleAbort = useCallback(() => {
    if (connected) sendJSON({ type: 'set_mode', mode: 'manual' });
  }, [connected, sendJSON]);

  const handleVirtualTrigger = useCallback(() => {
    if (connected) sendJSON({ type: 'trigger_object' });
  }, [connected, sendJSON]);

  const handleDropZoneTrigger = useCallback(() => {
    if (connected) sendJSON({ type: 'trigger_drop_zone' });
  }, [connected, sendJSON]);

  const getActiveStep = () => {
    if (autoState === 'IDLE') return -1;
    return STATES_STEPPER.findIndex((step) => step.keys.includes(autoState));
  };

  const activeStepIdx = getActiveStep();

  const formatDistance = () => {
    if (distance < 0) return 'N/A (No Object)';
    return `${distance.toFixed(1)} cm`;
  };

  return (
    <View
      style={[
        SharedStyles.card,
        styles.container,
        isAuto && styles.containerAuto,
      ]}
    >
      {/* Header */}
      <View style={SharedStyles.cardHeader}>
        <Text style={styles.icon}>🤖</Text>
        <Text style={SharedStyles.cardTitle}>Autonomous Control</Text>
        <View style={[styles.modeBadge, isAuto && styles.modeBadgeAuto]}>
          <Text style={[styles.modeBadgeText, isAuto && styles.modeBadgeTextAuto]}>
            {isAuto ? 'Auto Mode' : 'Manual Mode'}
          </Text>
        </View>
      </View>

      {!isAuto ? (
        /* ── Manual mode ── */
        <View style={styles.manualContent}>
          <Text style={styles.manualDesc}>
            The robot is currently in <Text style={styles.bold}>Manual Mode</Text>. You can
            drive the car using the buttons or control the arm joint sliders directly.
          </Text>
          <Pressable
            onPress={handleStartAuto}
            disabled={!connected}
            style={({ pressed }) => [
              styles.startAutoBtn,
              !connected && SharedStyles.disabledOpacity,
              pressed && { opacity: 0.8 },
            ]}
          >
            <Text style={styles.startAutoBtnText}>🚀 Start Auto Pick & Place</Text>
          </Pressable>
        </View>
      ) : (
        /* ── Auto mode ── */
        <View style={styles.autoContent}>
          {/* Running banner + abort */}
          <View style={styles.runningBanner}>
            <View style={styles.runningBannerLeft}>
              <PulsingIndicator />
              <Text style={styles.runningText}>Running Autonomous Sequence...</Text>
            </View>
            <Pressable
              onPress={handleAbort}
              style={({ pressed }) => [
                styles.abortBtn,
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={styles.abortBtnText}>🛑 Abort</Text>
            </Pressable>
          </View>

          {/* Distance sensor */}
          <View style={styles.distanceCard}>
            <Text style={styles.distanceLabel}>Ultrasonic Distance:</Text>
            <Text
              style={[
                styles.distanceValue,
                distance > 0 && distance < 12
                  ? styles.distanceWarning
                  : styles.distanceOk,
              ]}
            >
              {formatDistance()}
            </Text>
            {autoState === 'MOVE_FORWARD_SEARCH' && (
              <Pressable
                onPress={handleVirtualTrigger}
                disabled={!connected}
                style={({ pressed }) => [
                  styles.triggerBtn,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Text style={styles.triggerBtnText}>📡 Trigger Virtual Detection</Text>
              </Pressable>
            )}
            {autoState === 'MOVE_FORWARD_DROP' && (
              <Pressable
                onPress={handleDropZoneTrigger}
                disabled={!connected}
                style={({ pressed }) => [
                  styles.triggerBtn,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Text style={styles.triggerBtnText}>🏁 Trigger Virtual Drop Zone</Text>
              </Pressable>
            )}
          </View>

          {/* Stepper */}
          <View style={styles.stepper}>
            {STATES_STEPPER.map((step, idx) => {
              const isCompleted = idx < activeStepIdx;
              const isActive = idx === activeStepIdx;
              const isLast = idx === STATES_STEPPER.length - 1;

              return (
                <View key={idx} style={styles.stepRow}>
                  {/* Circle + line */}
                  <View style={styles.stepColumn}>
                    <View
                      style={[
                        styles.stepCircle,
                        isCompleted && styles.stepCircleCompleted,
                        isActive && styles.stepCircleActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.stepCircleText,
                          isCompleted && styles.stepCircleTextCompleted,
                          isActive && styles.stepCircleTextActive,
                        ]}
                      >
                        {isCompleted ? '✓' : idx + 1}
                      </Text>
                    </View>
                    {!isLast && (
                      <View
                        style={[
                          styles.stepLine,
                          isCompleted && styles.stepLineCompleted,
                          isActive && styles.stepLineActive,
                        ]}
                      />
                    )}
                  </View>

                  {/* Label + description */}
                  <View style={styles.stepContent}>
                    <Text
                      style={[
                        styles.stepLabel,
                        isCompleted && styles.stepLabelCompleted,
                        isActive && styles.stepLabelActive,
                      ]}
                    >
                      {step.label}
                    </Text>
                    <Text
                      style={[
                        styles.stepDesc,
                        isActive && styles.stepDescActive,
                      ]}
                    >
                      {step.desc}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}

export default memo(AutonomousPanel);

const styles = StyleSheet.create({
  container: {
    gap: Spacing.xl,
  },
  containerAuto: {
    borderColor: 'rgba(108,99,255,0.3)',
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.05,
    shadowRadius: 32,
    elevation: 4,
  },
  icon: {
    fontSize: FontSize.xl,
  },
  modeBadge: {
    marginLeft: 'auto',
    backgroundColor: Colors.bgSurfaceHover,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.full,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
  },
  modeBadgeAuto: {
    backgroundColor: Colors.accentLight,
    borderColor: 'rgba(108,99,255,0.35)',
  },
  modeBadgeText: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  modeBadgeTextAuto: {
    color: '#a78bfa',
  },

  /* Manual */
  manualContent: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    gap: Spacing.xl,
  },
  manualDesc: {
    fontSize: FontSize.base,
    lineHeight: 22,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  bold: {
    fontWeight: '700',
  },
  startAutoBtn: {
    width: '100%',
    maxWidth: 280,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.xxl,
    backgroundColor: Colors.accent,
    borderRadius: Radii.lg,
    alignItems: 'center',
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 6,
  },
  startAutoBtnText: {
    color: Colors.white,
    fontSize: FontSize.base + 1,
    fontWeight: '700',
  },

  /* Auto */
  autoContent: {
    gap: Spacing.xl,
  },
  runningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(108,99,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(108,99,255,0.2)',
    borderRadius: Radii.lg,
    padding: Spacing.md,
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
  },
  runningBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexShrink: 1,
  },
  pulseIcon: {
    fontSize: FontSize.base,
  },
  runningText: {
    fontSize: FontSize.md + 1,
    fontWeight: '600',
    color: '#c4b5fd',
    flexShrink: 1,
  },
  abortBtn: {
    backgroundColor: Colors.dangerLight,
    borderWidth: 1,
    borderColor: Colors.dangerBorder,
    borderRadius: Radii.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  abortBtnText: {
    color: Colors.danger,
    fontSize: FontSize.sm,
    fontWeight: '700',
  },

  /* Distance */
  distanceCard: {
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  distanceLabel: {
    fontSize: FontSize.md,
    fontWeight: '600',
    color: Colors.textMuted,
  },
  distanceValue: {
    fontSize: FontSize.xl + 4,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  distanceWarning: {
    color: Colors.warning,
  },
  distanceOk: {
    color: Colors.success,
  },
  triggerBtn: {
    marginTop: Spacing.sm,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: Radii.sm,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
  },
  triggerBtnText: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.85)',
  },

  /* Stepper */
  stepper: {
    paddingHorizontal: Spacing.xs,
  },
  stepRow: {
    flexDirection: 'row',
    gap: Spacing.lg,
  },
  stepColumn: {
    alignItems: 'center',
  },
  stepCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleCompleted: {
    backgroundColor: Colors.successLight,
    borderColor: Colors.successBorder,
  },
  stepCircleActive: {
    backgroundColor: Colors.accent,
    borderColor: '#8b5cf6',
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 12,
    elevation: 6,
    transform: [{ scale: 1.1 }],
  },
  stepCircleText: {
    fontSize: FontSize.xs + 1,
    fontWeight: '700',
    color: Colors.textMuted,
  },
  stepCircleTextCompleted: {
    color: Colors.success,
  },
  stepCircleTextActive: {
    color: Colors.white,
  },
  stepLine: {
    width: 2,
    flexGrow: 1,
    minHeight: 28,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  stepLineCompleted: {
    backgroundColor: 'rgba(46,213,115,0.3)',
  },
  stepLineActive: {
    backgroundColor: 'rgba(108,99,255,0.2)',
  },
  stepContent: {
    paddingBottom: Spacing.xl,
    gap: 2,
    flexShrink: 1,
  },
  stepLabel: {
    fontSize: FontSize.md + 1,
    color: Colors.textMuted,
  },
  stepLabelCompleted: {
    color: Colors.textSecondary,
  },
  stepLabelActive: {
    color: Colors.white,
    fontWeight: '800',
  },
  stepDesc: {
    fontSize: FontSize.sm,
    color: Colors.textDim,
    lineHeight: 18,
  },
  stepDescActive: {
    color: Colors.textSecondary,
  },
});

