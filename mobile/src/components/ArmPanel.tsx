import React, { useCallback, memo } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Slider from '@react-native-community/slider';
import { Colors, FontSize, Radii, SharedStyles, Spacing } from '@/constants/theme';

interface ArmPanelProps {
  angles: number[];
  sendJSON: (obj: object) => void;
  connected: boolean;
  onAnglesChange: React.Dispatch<React.SetStateAction<number[]>>;
}

const JOINTS = [
  { label: 'Base', index: 0, defaultAngle: 90, icon: '🔄' },
  { label: 'Shoulder', index: 1, defaultAngle: 90, icon: '💪' },
  { label: 'Elbow', index: 2, defaultAngle: 90, icon: '🦾' },
  { label: 'Wrist Pitch', index: 3, defaultAngle: 90, icon: '↕' },
  { label: 'Wrist Roll', index: 4, defaultAngle: 90, icon: '↩' },
  { label: 'Gripper', index: 5, defaultAngle: 45, icon: '✊' },
];

const DEFAULTS = JOINTS.map((j) => j.defaultAngle);

function ArmPanel({
  angles,
  sendJSON,
  connected,
  onAnglesChange,
}: ArmPanelProps) {
  const updateAngle = useCallback(
    (index: number, value: number) => {
      const constrainedValue = Math.min(180, Math.max(0, isNaN(value) ? 90 : Math.round(value)));
      onAnglesChange((prev) => {
        if (prev[index] === constrainedValue) return prev;
        const next = [...prev];
        next[index] = constrainedValue;
        return next;
      });
      if (connected) {
        sendJSON({ type: 'arm_joint', index, angle: constrainedValue });
      }
    },
    [connected, sendJSON, onAnglesChange],
  );

  const resetAll = useCallback(() => {
    onAnglesChange(DEFAULTS);
    if (connected) {
      sendJSON({ type: 'arm', angles: DEFAULTS });
    }
  }, [connected, sendJSON, onAnglesChange]);

  return (
    <View style={[SharedStyles.card, styles.container]}>
      {/* Header */}
      <View style={SharedStyles.cardHeader}>
        <Text style={styles.icon}>🦾</Text>
        <Text style={SharedStyles.cardTitle}>Arm Control</Text>
      </View>

      {/* Joints */}
      <View style={styles.jointsList}>
        {JOINTS.map((joint) => (
          <View key={joint.index} style={styles.jointRow}>
            {/* Label row */}
            <View style={styles.labelRow}>
              <Text style={styles.jointIcon}>{joint.icon}</Text>
              <Text style={styles.jointLabel}>{joint.label}</Text>

              {/* Numeric input */}
              <View style={styles.degreeInput}>
                <TextInput
                  style={[
                    styles.degreeTextInput,
                    !connected && SharedStyles.disabledOpacity,
                  ]}
                  value={String(angles[joint.index])}
                  onChangeText={(text) => {
                    const num = parseInt(text, 10);
                    if (!isNaN(num)) updateAngle(joint.index, num);
                  }}
                  editable={connected}
                  keyboardType="number-pad"
                  maxLength={3}
                  selectTextOnFocus
                />
                <Text style={styles.degreeSymbol}>°</Text>
              </View>
            </View>

            {/* Slider */}
            <View style={styles.sliderRow}>
              <Text style={styles.sliderMinMax}>0°</Text>
              <View style={[styles.sliderWrap, !connected && SharedStyles.disabledOpacity]}>
                <Slider
                  style={styles.slider}
                  minimumValue={0}
                  maximumValue={180}
                  step={1}
                  value={angles[joint.index]}
                  onValueChange={(val) => updateAngle(joint.index, val)}
                  disabled={!connected}
                  minimumTrackTintColor={Colors.accent}
                  maximumTrackTintColor="rgba(255,255,255,0.1)"
                  thumbTintColor={Colors.white}
                />
              </View>
              <Text style={styles.sliderMinMax}>180°</Text>
            </View>
          </View>
        ))}
      </View>

      {/* Reset button */}
      <Pressable
        onPress={resetAll}
        disabled={!connected}
        style={({ pressed }) => [
          SharedStyles.buttonOutline,
          !connected && SharedStyles.disabledOpacity,
          pressed && { opacity: 0.7 },
        ]}
      >
        <Text style={SharedStyles.buttonOutlineText}>↺ Reset All Joints</Text>
      </Pressable>
    </View>
  );
}

export default memo(ArmPanel);

const styles = StyleSheet.create({
  container: {
    gap: Spacing.xl,
  },
  icon: {
    fontSize: FontSize.xl,
  },
  jointsList: {
    gap: Spacing.lg,
  },
  jointRow: {
    gap: Spacing.sm,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  jointIcon: {
    fontSize: FontSize.base + 1,
    width: 22,
    textAlign: 'center',
  },
  jointLabel: {
    flex: 1,
    fontSize: FontSize.md,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  degreeInput: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  degreeTextInput: {
    width: 56,
    textAlign: 'center',
    backgroundColor: Colors.bgSurfaceHover,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    borderRadius: Radii.sm,
    paddingVertical: 3,
    fontSize: FontSize.base,
    fontWeight: '600',
    fontFamily: 'monospace',
    color: Colors.accent,
  },
  degreeSymbol: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  sliderMinMax: {
    fontSize: FontSize.xs + 1,
    fontFamily: 'monospace',
    color: Colors.textDim,
    width: 28,
    textAlign: 'center',
  },
  sliderWrap: {
    flex: 1,
  },
  slider: {
    height: 30,
  },
});

