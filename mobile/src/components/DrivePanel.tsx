import React, { useCallback, useEffect, useRef, useState, memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { Colors, FontSize, Radii, SharedStyles, Spacing } from '@/constants/theme';

interface DrivePanelProps {
  sendJSON: (obj: object) => void;
  connected: boolean;
}

const DRIVE_DIRECTIONS: Record<string, { fl: number; fr: number; rl: number; rr: number }> = {
  forward:  { fl:  1, fr:  1, rl:  1, rr:  1 },
  backward: { fl: -1, fr: -1, rl: -1, rr: -1 },
  left:     { fl: -1, fr:  1, rl: -1, rr:  1 },
  right:    { fl:  1, fr: -1, rl:  1, rr: -1 },
};

type Direction = keyof typeof DRIVE_DIRECTIONS | null;

function SpeedBar({ value }: { value: number }) {
  const pct = Math.abs(value) / 255;
  const isNeg = value < 0;

  return (
    <View style={styles.speedBarOuter}>
      <View
        style={[
          styles.speedBarFill,
          {
            width: `${pct * 100}%`,
            backgroundColor: isNeg ? '#ff4757' : Colors.accent,
          },
        ]}
      />
      <Text style={styles.speedBarLabel}>{value}</Text>
    </View>
  );
}

function DrivePanel({ sendJSON, connected }: DrivePanelProps) {
  const [activeDir, setActiveDir] = useState<Direction>(null);
  const [speedMult, setSpeedMult] = useState(0.75);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeDirRef = useRef<Direction>(null);
  const speedMultRef = useRef(speedMult);
  const connectedRef = useRef(connected);
  const sendJSONRef = useRef(sendJSON);

  activeDirRef.current = activeDir;
  speedMultRef.current = speedMult;
  connectedRef.current = connected;
  sendJSONRef.current = sendJSON;

  const maxSpeed = Math.round(255 * speedMult);

  const sendDriveCommand = useCallback((dir: Direction) => {
    if (!connectedRef.current) return;
    if (dir === null) {
      sendJSONRef.current({ type: 'drive', fl: 0, fr: 0, rl: 0, rr: 0 });
    } else {
      const base = DRIVE_DIRECTIONS[dir];
      const ms = Math.round(255 * speedMultRef.current);
      sendJSONRef.current({
        type: 'drive',
        fl: base.fl * ms,
        fr: base.fr * ms,
        rl: base.rl * ms,
        rr: base.rr * ms,
      });
    }
  }, []);

  const stopDrive = useCallback(() => {
    setActiveDir(null);
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    sendDriveCommand(null);
  }, [sendDriveCommand]);

  const startDrive = useCallback(
    (dir: Direction) => {
      if (!connectedRef.current || !dir) return;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
      setActiveDir(dir);
      sendDriveCommand(dir);
      intervalRef.current = setInterval(() => {
        sendDriveCommand(activeDirRef.current);
      }, 100);
    },
    [sendDriveCommand],
  );

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  // Wheel speeds for readout
  const speeds = activeDir
    ? {
        fl: DRIVE_DIRECTIONS[activeDir].fl * maxSpeed,
        fr: DRIVE_DIRECTIONS[activeDir].fr * maxSpeed,
        rl: DRIVE_DIRECTIONS[activeDir].rl * maxSpeed,
        rr: DRIVE_DIRECTIONS[activeDir].rr * maxSpeed,
      }
    : { fl: 0, fr: 0, rl: 0, rr: 0 };

  const dirBtnStyle = (dir: string) => [
    styles.dirBtn,
    !connected && SharedStyles.disabledOpacity,
    activeDir === dir && styles.dirBtnActive,
  ];

  return (
    <View style={[SharedStyles.card, styles.container]}>
      {/* Header */}
      <View style={SharedStyles.cardHeader}>
        <Text style={styles.icon}>🎮</Text>
        <Text style={SharedStyles.cardTitle}>Manual Drive</Text>
      </View>

      {/* D-pad + Speed readout */}
      <View style={styles.controlsRow}>
        {/* D-pad grid */}
        <View style={styles.dpad}>
          {/* Row 1 */}
          <View style={styles.dpadCell} />
          <Pressable
            onPressIn={() => startDrive('forward')}
            onPressOut={stopDrive}
            disabled={!connected}
            style={dirBtnStyle('forward')}
          >
            <Text style={styles.dirBtnText}>▲</Text>
          </Pressable>
          <View style={styles.dpadCell} />

          {/* Row 2 */}
          <Pressable
            onPressIn={() => startDrive('left')}
            onPressOut={stopDrive}
            disabled={!connected}
            style={dirBtnStyle('left')}
          >
            <Text style={styles.dirBtnText}>◀</Text>
          </Pressable>
          <Pressable
            onPress={stopDrive}
            disabled={!connected}
            style={[styles.stopBtn, !connected && SharedStyles.disabledOpacity]}
          >
            <Text style={styles.stopBtnText}>🛑</Text>
          </Pressable>
          <Pressable
            onPressIn={() => startDrive('right')}
            onPressOut={stopDrive}
            disabled={!connected}
            style={dirBtnStyle('right')}
          >
            <Text style={styles.dirBtnText}>▶</Text>
          </Pressable>

          {/* Row 3 */}
          <View style={styles.dpadCell} />
          <Pressable
            onPressIn={() => startDrive('backward')}
            onPressOut={stopDrive}
            disabled={!connected}
            style={dirBtnStyle('backward')}
          >
            <Text style={styles.dirBtnText}>▼</Text>
          </Pressable>
          <View style={styles.dpadCell} />
        </View>

        {/* Wheel speed readout */}
        <View style={styles.speedReadout}>
          {(['FL', 'FR', 'RL', 'RR'] as const).map((label, i) => {
            const val = [speeds.fl, speeds.fr, speeds.rl, speeds.rr][i];
            return (
              <View key={label} style={styles.speedItem}>
                <Text style={styles.speedLabel}>{label}</Text>
                <SpeedBar value={val} />
              </View>
            );
          })}
        </View>
      </View>

      {/* Speed slider */}
      <View style={styles.sliderSection}>
        <View style={styles.sliderLabelRow}>
          <Text style={styles.sliderLabelText}>Speed Limit</Text>
          <Text style={styles.sliderValueText}>{Math.round(speedMult * 100)}%</Text>
        </View>
        <Slider
          style={styles.slider}
          minimumValue={0.2}
          maximumValue={1.0}
          step={0.05}
          value={speedMult}
          onValueChange={setSpeedMult}
          minimumTrackTintColor={Colors.accent}
          maximumTrackTintColor="rgba(255,255,255,0.1)"
          thumbTintColor={Colors.accent}
          disabled={!connected}
        />
      </View>

      {/* Tip */}
      <View style={styles.tipRow}>
        <Text style={styles.tipText}>💡 Press and hold a direction to drive</Text>
      </View>
    </View>
  );
}

export default memo(DrivePanel);

const DPAD_SIZE = 66;

const styles = StyleSheet.create({
  container: {
    gap: Spacing.xl,
  },
  icon: {
    fontSize: FontSize.xl,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xxl,
    flexWrap: 'wrap',
  },
  dpad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: DPAD_SIZE * 3 + 16,
    gap: 5,
    justifyContent: 'center',
  },
  dpadCell: {
    width: DPAD_SIZE,
    height: DPAD_SIZE,
  },
  dirBtn: {
    width: DPAD_SIZE,
    height: DPAD_SIZE,
    backgroundColor: Colors.bgSurface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dirBtnActive: {
    backgroundColor: 'rgba(108,99,255,0.24)',
    borderColor: 'rgba(108,99,255,0.8)',
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 8,
  },
  dirBtnText: {
    fontSize: FontSize.xxl,
    color: 'rgba(255,255,255,0.85)',
  },
  stopBtn: {
    width: DPAD_SIZE,
    height: DPAD_SIZE,
    backgroundColor: 'rgba(255,71,87,0.06)',
    borderWidth: 1,
    borderColor: Colors.dangerBorder,
    borderRadius: Radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopBtnText: {
    fontSize: FontSize.xl + 2,
  },
  speedReadout: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
    minWidth: 150,
    maxWidth: 180,
  },
  speedItem: {
    width: '45%',
    flexGrow: 1,
    gap: 3,
  },
  speedLabel: {
    fontSize: FontSize.xs + 1,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: Colors.textMuted,
    fontFamily: 'monospace',
  },
  speedBarOuter: {
    height: 20,
    backgroundColor: Colors.bgSurface,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  speedBarFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 6,
  },
  speedBarLabel: {
    fontSize: FontSize.xs + 1,
    fontFamily: 'monospace',
    color: 'rgba(255,255,255,0.75)',
    paddingLeft: 6,
  },
  sliderSection: {
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  sliderLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sliderLabelText: {
    fontSize: FontSize.md,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  sliderValueText: {
    fontSize: FontSize.md,
    fontWeight: '600',
    color: Colors.accent,
  },
  slider: {
    height: 30,
  },
  tipRow: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
    paddingTop: Spacing.md,
    alignItems: 'center',
  },
  tipText: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    textAlign: 'center',
  },
});

