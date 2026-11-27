import React, { useCallback, useEffect, useRef, useState, memo } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import Slider from '@react-native-community/slider';
import { Colors, Radii, SharedClasses } from '@/constants/theme';

interface DrivePanelProps {
  sendJSON: (obj: object) => void;
  connected: boolean;
}

const DRIVE_DIRECTIONS: Record<string, { fl: number; fr: number; rl: number; rr: number }> = {
  forward:      { fl:  1, fr:  1, rl:  1, rr:  1 },
  backward:     { fl: -1, fr: -1, rl: -1, rr: -1 },
  left:         { fl: -1, fr:  1, rl:  1, rr: -1 }, // Strafe Left
  right:        { fl:  1, fr: -1, rl: -1, rr:  1 }, // Strafe Right
  rotate_left:  { fl: -1, fr:  1, rl: -1, rr:  1 }, // Rotate Left
  rotate_right: { fl:  1, fr: -1, rl:  1, rr: -1 }, // Rotate Right
};

type Direction = keyof typeof DRIVE_DIRECTIONS | null;

function SpeedBar({ value }: { value: number }) {
  const pct = Math.abs(value) / 255;
  const isNeg = value < 0;

  return (
    <View className="h-[20px] bg-bgSurface rounded-[6px] border border-white/[0.06] overflow-hidden justify-center">
      <View
        className="absolute left-0 top-0 bottom-0 rounded-[6px]"
        style={{
          width: `${pct * 100}%`,
          backgroundColor: isNeg ? '#ff4757' : Colors.accent,
        }}
      />
      <Text className="text-[11px] font-mono text-white/75 pl-[6px]">{value}</Text>
    </View>
  );
}

function DrivePanel({ sendJSON, connected }: DrivePanelProps) {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const [activeDir, setActiveDir] = useState<Direction>(null);
  const [speedPercent, setSpeedPercent] = useState(80); // 0 - 100%

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeDirRef = useRef<Direction>(null);
  const speedPercentRef = useRef(speedPercent);
  const connectedRef = useRef(connected);
  const sendJSONRef = useRef(sendJSON);

  activeDirRef.current = activeDir;
  speedPercentRef.current = speedPercent;
  connectedRef.current = connected;
  sendJSONRef.current = sendJSON;

  const sendMovementCommand = useCallback((dir: Direction) => {
    if (!connectedRef.current) return;
    if (dir === null) {
      sendJSONRef.current({
        type: 'movement',
        direction: 'stop',
        speed: 0,
      });
    } else {
      sendJSONRef.current({
        type: 'movement',
        direction: dir,
        speed: speedPercentRef.current,
      });
    }
  }, []);

  const stopDrive = useCallback(() => {
    setActiveDir(null);
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    sendMovementCommand(null);
  }, [sendMovementCommand]);

  const startDrive = useCallback(
    (dir: Direction) => {
      if (!connectedRef.current || !dir) return;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
      setActiveDir(dir);
      sendMovementCommand(dir);
      // Keep-alive watchdog timer every 100ms
      intervalRef.current = setInterval(() => {
        sendMovementCommand(activeDirRef.current);
      }, 100);
    },
    [sendMovementCommand],
  );

  const handleSpeedChange = (value: number) => {
    const rounded = Math.round(value);
    setSpeedPercent(rounded);
    if (connectedRef.current) {
      sendJSONRef.current({
        type: 'speed',
        value: rounded,
      });
    }
  };

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  // Calculated wheel PWM values for visualization
  const pwmVal = Math.round(mapRange(speedPercent, 0, 100, 0, 255));
  const speeds = activeDir
    ? {
        fl: DRIVE_DIRECTIONS[activeDir].fl * pwmVal,
        fr: DRIVE_DIRECTIONS[activeDir].fr * pwmVal,
        rl: DRIVE_DIRECTIONS[activeDir].rl * pwmVal,
        rr: DRIVE_DIRECTIONS[activeDir].rr * pwmVal,
      }
    : { fl: 0, fr: 0, rl: 0, rr: 0 };

  const dpadBtnSize = isLandscape ? 46 : 64;
  const dpadBtnRadius = isLandscape ? Radii.md : Radii.lg;

  const dirBtnClassName = (dir: string) =>
    `bg-bgSurface border border-border items-center justify-center ${
      !connected ? SharedClasses.disabledOpacity : ''
    } ${activeDir === dir ? 'bg-accent/25 border-accent/80' : ''}`;

  const stopBtnClassName = `bg-dangerLight border border-dangerBorder items-center justify-center ${
    !connected ? SharedClasses.disabledOpacity : ''
  }`;

  return (
    <View className={`${SharedClasses.card} ${isLandscape ? 'p-lg gap-md' : 'gap-xl'}`}>
      {/* Header */}
      <View className={`${SharedClasses.cardHeader} ${isLandscape ? 'mb-xs' : ''}`}>
        <Text className="text-xl">🕹️</Text>
        <Text className={SharedClasses.cardTitle}>Mecanum Vehicle Control</Text>
      </View>

      {/* D-pad + Rotation Controls */}
      <View className={`flex-row items-center justify-center gap-xxl flex-wrap ${isLandscape ? 'flex-nowrap gap-xl justify-around' : ''}`}>
        {/* Mecanum D-Pad Grid (3x3) */}
        <View className="flex-row flex-wrap gap-[5px] justify-center" style={{ width: dpadBtnSize * 3 + 16 }}>
          {/* Row 1: Rotate Left | Forward | Rotate Right */}
          <Pressable
            onPressIn={() => startDrive('rotate_left')}
            onPressOut={stopDrive}
            disabled={!connected}
            className={dirBtnClassName('rotate_left')}
            style={{ width: dpadBtnSize, height: dpadBtnSize, borderRadius: dpadBtnRadius }}
          >
            <Text className={`color-white/85 ${isLandscape ? 'text-xl' : 'text-xxl'}`}>↺</Text>
          </Pressable>
          <Pressable
            onPressIn={() => startDrive('forward')}
            onPressOut={stopDrive}
            disabled={!connected}
            className={dirBtnClassName('forward')}
            style={{ width: dpadBtnSize, height: dpadBtnSize, borderRadius: dpadBtnRadius }}
          >
            <Text className={`color-white/85 ${isLandscape ? 'text-xl' : 'text-xxl'}`}>▲</Text>
          </Pressable>
          <Pressable
            onPressIn={() => startDrive('rotate_right')}
            onPressOut={stopDrive}
            disabled={!connected}
            className={dirBtnClassName('rotate_right')}
            style={{ width: dpadBtnSize, height: dpadBtnSize, borderRadius: dpadBtnRadius }}
          >
            <Text className={`color-white/85 ${isLandscape ? 'text-xl' : 'text-xxl'}`}>↻</Text>
          </Pressable>

          {/* Row 2: Strafe Left | STOP | Strafe Right */}
          <Pressable
            onPressIn={() => startDrive('left')}
            onPressOut={stopDrive}
            disabled={!connected}
            className={dirBtnClassName('left')}
            style={{ width: dpadBtnSize, height: dpadBtnSize, borderRadius: dpadBtnRadius }}
          >
            <Text className={`color-white/85 ${isLandscape ? 'text-xl' : 'text-xxl'}`}>◀</Text>
          </Pressable>
          <Pressable
            onPress={stopDrive}
            disabled={!connected}
            className={stopBtnClassName}
            style={{ width: dpadBtnSize, height: dpadBtnSize, borderRadius: dpadBtnRadius }}
          >
            <Text className="text-[26px]">🛑</Text>
          </Pressable>
          <Pressable
            onPressIn={() => startDrive('right')}
            onPressOut={stopDrive}
            disabled={!connected}
            className={dirBtnClassName('right')}
            style={{ width: dpadBtnSize, height: dpadBtnSize, borderRadius: dpadBtnRadius }}
          >
            <Text className={`color-white/85 ${isLandscape ? 'text-xl' : 'text-xxl'}`}>▶</Text>
          </Pressable>

          {/* Row 3: Blank | Backward | Blank */}
          <View style={{ width: dpadBtnSize, height: dpadBtnSize }} />
          <Pressable
            onPressIn={() => startDrive('backward')}
            onPressOut={stopDrive}
            disabled={!connected}
            className={dirBtnClassName('backward')}
            style={{ width: dpadBtnSize, height: dpadBtnSize, borderRadius: dpadBtnRadius }}
          >
            <Text className={`color-white/85 ${isLandscape ? 'text-xl' : 'text-xxl'}`}>▼</Text>
          </Pressable>
          <View style={{ width: dpadBtnSize, height: dpadBtnSize }} />
        </View>

        {/* Wheel Power Readout */}
        <View className={`flex-row flex-wrap gap-md min-w-[150px] max-w-[180px] ${isLandscape ? 'gap-sm max-w-[160px]' : ''}`}>
          {(['FL', 'FR', 'RL', 'RR'] as const).map((label, i) => {
            const val = [speeds.fl, speeds.fr, speeds.rl, speeds.rr][i];
            return (
              <View key={label} className={`w-[45%] grow ${isLandscape ? 'gap-[1px]' : 'gap-[3px]'}`}>
                <Text className="text-[11px] font-bold tracking-[1.5px] text-textMuted font-mono">{label}</Text>
                <SpeedBar value={val} />
              </View>
            );
          })}
        </View>
      </View>

      {/* Speed Slider Section */}
      <View className={`gap-sm mt-xs ${isLandscape ? 'mt-0 gap-1' : ''}`}>
        <View className="flex-row justify-between">
          <Text className="text-md font-semibold text-textSecondary">Motor Speed PWM</Text>
          <Text className="text-md font-semibold text-accent">{speedPercent}% ({pwmVal} PWM)</Text>
        </View>
        <Slider
          className="h-[30px]"
          minimumValue={0}
          maximumValue={100}
          step={1}
          value={speedPercent}
          onValueChange={handleSpeedChange}
          minimumTrackTintColor={Colors.accent}
          maximumTrackTintColor="rgba(255,255,255,0.1)"
          thumbTintColor={Colors.accent}
          disabled={!connected}
        />
      </View>

      {/* Connection Watchdog Tip */}
      {!isLandscape && (
        <View className="border-t border-white/[0.05] pt-md items-center">
          <Text className="text-sm text-textMuted text-center">⚡ Safety active: Motors auto-stop after 2s if signal drops</Text>
        </View>
      )}
    </View>
  );
}

function mapRange(value: number, inMin: number, inMax: number, outMin: number, outMax: number) {
  return ((value - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin;
}

export default memo(DrivePanel);

