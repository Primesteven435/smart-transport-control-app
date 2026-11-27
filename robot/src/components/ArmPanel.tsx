import React, { useCallback, useRef, useState, memo } from 'react';
import { Pressable, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { Colors, SharedClasses } from '@/constants/theme';

interface ArmPanelProps {
  angles: number[];
  sendJSON: (obj: object) => void;
  connected: boolean;
  onAnglesChange: React.Dispatch<React.SetStateAction<number[]>>;
  onInteraction?: () => void;
}

interface JointMeta {
  label: string;
  index: number;
  defaultAngle: number;
  minAngle: number;
  maxAngle: number;
  icon: string;
}

const JOINTS: JointMeta[] = [
  { label: 'Base (1 Servo)', index: 0, defaultAngle: 90, minAngle: 0, maxAngle: 180, icon: '🔄' },
  { label: 'Shoulder (2 Servos - Opposite)', index: 1, defaultAngle: 90, minAngle: 0, maxAngle: 180, icon: '💪' },
  { label: 'Elbow (2 Servos - Opposite)', index: 2, defaultAngle: 130, minAngle: 0, maxAngle: 180, icon: '🦾' },
  { label: 'Wrist Roll (1 Servo)', index: 3, defaultAngle: 90, minAngle: 0, maxAngle: 180, icon: '↩' },
  { label: 'Gripper (1 Servo)', index: 4, defaultAngle: 45, minAngle: 0, maxAngle: 180, icon: '✊' },
];

const DEFAULTS = JOINTS.map((j) => j.defaultAngle);
const STEP_OPTIONS = [1, 5, 10];

type ControlMode = 'both' | 'slider' | 'button';

function ArmPanel({
  angles,
  sendJSON,
  connected,
  onAnglesChange,
  onInteraction,
}: ArmPanelProps) {
  // Local Control States
  const [controlMode, setControlMode] = useState<ControlMode>('both');
  const [stepSize, setStepSize] = useState<number>(5);
  const [speed, setSpeed] = useState<number>(70); // 1-100%

  // Hold Timer Reference for continuous movement
  const holdTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isHoldActiveRef = useRef<{ [key: string]: boolean }>({});

  // Helper to trigger interaction lock
  const notifyInteraction = useCallback(() => {
    onInteraction?.();
  }, [onInteraction]);

  // Emergency Stop Handler
  const handleEmergencyStop = useCallback(() => {
    notifyInteraction();
    if (holdTimerRef.current) clearInterval(holdTimerRef.current);
    if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
    if (holdDelayTimerRef.current) clearTimeout(holdDelayTimerRef.current);
    if (connected) {
      sendJSON({ type: 'emergency_stop' });
    }
  }, [connected, sendJSON, notifyInteraction]);

  // Update angle via Slider or Text Input
  const updateAngle = useCallback(
    (index: number, value: number) => {
      notifyInteraction();
      const meta = JOINTS[index] ?? JOINTS[0];
      const constrainedValue = Math.min(
        180,
        Math.max(0, isNaN(value) ? meta.defaultAngle : Math.round(value)),
      );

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
    [connected, sendJSON, onAnglesChange, notifyInteraction],
  );

  // Speed Adjustment
  const handleSpeedChange = useCallback(
    (val: number) => {
      notifyInteraction();
      const roundedSpeed = Math.round(val);
      setSpeed(roundedSpeed);
      if (connected) {
        sendJSON({ type: 'servo_speed', speed: roundedSpeed });
      }
    },
    [connected, sendJSON, notifyInteraction],
  );

  // Step Movement (Single Click Only)
  const handleStepMove = useCallback(
    (index: number, direction: 'positive' | 'negative') => {
      notifyInteraction();
      const meta = JOINTS[index] ?? JOINTS[0];
      const delta = direction === 'positive' ? stepSize : -stepSize;
      const current = angles[index] ?? meta.defaultAngle;
      const target = Math.min(180, Math.max(0, current + delta));

      onAnglesChange((prev) => {
        const next = [...prev];
        next[index] = target;
        return next;
      });

      if (connected) {
        sendJSON({ type: 'arm_joint_step', index, step: delta });
      }
    },
    [angles, stepSize, connected, sendJSON, onAnglesChange, notifyInteraction],
  );

  // Continuous Movement (Hold Start)
  const handleHoldStart = useCallback(
    (index: number, direction: 'positive' | 'negative') => {
      notifyInteraction();
      if (holdTimerRef.current) clearInterval(holdTimerRef.current);
      if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);

      if (connected) {
        sendJSON({ type: 'joint_move', index, direction, speed });
      }

      // Heartbeat timer to keep Watchdog alive during long hold
      heartbeatTimerRef.current = setInterval(() => {
        notifyInteraction();
        if (connected) {
          sendJSON({ type: 'joint_move', index, direction, speed });
        }
      }, 1500);

      // Local state animation tick for smooth visual feedback
      const meta = JOINTS[index] ?? JOINTS[0];
      const tickMs = Math.max(20, Math.round(200 - speed * 1.7));
      const stepDelta = direction === 'positive' ? 1 : -1;

      holdTimerRef.current = setInterval(() => {
        notifyInteraction();
        onAnglesChange((prev) => {
          const current = prev[index] ?? meta.defaultAngle;
          const nextVal = current + stepDelta;
          if (nextVal < 0 || nextVal > 180) return prev;
          const nextArr = [...prev];
          nextArr[index] = nextVal;
          return nextArr;
        });
      }, tickMs);
    },
    [connected, sendJSON, speed, onAnglesChange, notifyInteraction],
  );

  // Continuous Movement (Hold End)
  const handleHoldEnd = useCallback(
    (index: number) => {
      notifyInteraction();
      if (holdTimerRef.current) {
        clearInterval(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      if (heartbeatTimerRef.current) {
        clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }

      if (connected) {
        sendJSON({ type: 'joint_stop', index });
      }
    },
    [connected, sendJSON, notifyInteraction],
  );

  // Unified Clean Press Handlers (Disambiguates Click vs Hold)
  const handleButtonPressIn = useCallback(
    (index: number, direction: 'positive' | 'negative') => {
      notifyInteraction();
      const key = `${index}_${direction}`;
      isHoldActiveRef.current[key] = false;

      if (holdDelayTimerRef.current) clearTimeout(holdDelayTimerRef.current);

      // If finger is held for more than 220ms, activate continuous hold mode
      holdDelayTimerRef.current = setTimeout(() => {
        isHoldActiveRef.current[key] = true;
        handleHoldStart(index, direction);
      }, 220);
    },
    [notifyInteraction, handleHoldStart],
  );

  const handleButtonPressOut = useCallback(
    (index: number, direction: 'positive' | 'negative') => {
      notifyInteraction();
      const key = `${index}_${direction}`;

      if (holdDelayTimerRef.current) {
        clearTimeout(holdDelayTimerRef.current);
        holdDelayTimerRef.current = null;
      }

      if (isHoldActiveRef.current[key]) {
        // Released after long press -> stop continuous hold
        isHoldActiveRef.current[key] = false;
        handleHoldEnd(index);
      } else {
        // Quick tap (click < 220ms) -> execute step movement ONCE
        handleStepMove(index, direction);
      }
    },
    [notifyInteraction, handleHoldEnd, handleStepMove],
  );

  // Reset All Joints
  const resetAll = useCallback(() => {
    notifyInteraction();
    if (holdTimerRef.current) clearInterval(holdTimerRef.current);
    if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
    if (holdDelayTimerRef.current) clearTimeout(holdDelayTimerRef.current);
    onAnglesChange(DEFAULTS);
    if (connected) {
      sendJSON({ type: 'arm', angles: DEFAULTS });
    }
  }, [connected, sendJSON, onAnglesChange, notifyInteraction]);

  const showSlider = controlMode === 'both' || controlMode === 'slider';
  const showButton = controlMode === 'both' || controlMode === 'button';

  return (
    <View className={`${SharedClasses.card} gap-lg`}>
      {/* Header with Emergency Stop */}
      <View className={SharedClasses.cardHeader}>
        <Text className="text-xl">🦾</Text>
        <Text className={SharedClasses.cardTitle}>Arm Control</Text>

        <Pressable
          onPress={handleEmergencyStop}
          disabled={!connected}
          className={`ml-auto bg-danger py-[6px] px-md rounded-md shadow-md active:opacity-70 ${
            !connected ? SharedClasses.disabledOpacity : ''
          }`}
          accessibilityLabel="Emergency Stop All Motion"
        >
          <Text className="text-[11px] font-extrabold color-white tracking-wide">🚨 E-STOP</Text>
        </Pressable>
      </View>

      {/* Mode Switcher Tabs */}
      <View className="flex-row bg-white/[0.05] rounded-md p-[3px] gap-1">
        <Pressable
          className={`flex-1 py-[6px] items-center rounded-sm ${
            controlMode === 'both' ? 'bg-accent' : ''
          }`}
          onPress={() => setControlMode('both')}
        >
          <Text className={`text-sm font-semibold ${controlMode === 'both' ? 'text-white' : 'text-textMuted'}`}>
            ⚙ All
          </Text>
        </Pressable>
        <Pressable
          className={`flex-1 py-[6px] items-center rounded-sm ${
            controlMode === 'slider' ? 'bg-accent' : ''
          }`}
          onPress={() => setControlMode('slider')}
        >
          <Text className={`text-sm font-semibold ${controlMode === 'slider' ? 'text-white' : 'text-textMuted'}`}>
            🎚 Slider
          </Text>
        </Pressable>
        <Pressable
          className={`flex-1 py-[6px] items-center rounded-sm ${
            controlMode === 'button' ? 'bg-accent' : ''
          }`}
          onPress={() => setControlMode('button')}
        >
          <Text className={`text-sm font-semibold ${controlMode === 'button' ? 'text-white' : 'text-textMuted'}`}>
            🕹 Buttons
          </Text>
        </Pressable>
      </View>

      {/* Global Servo Speed Control */}
      <View className="bg-white/[0.03] border border-white/[0.07] rounded-md p-md gap-xs">
        <View className="flex-row justify-between items-center">
          <Text className="text-sm font-bold text-textSecondary">⚡ Servo Speed</Text>
          <Text className="text-base font-bold font-mono text-[#ff7f50]">{speed}%</Text>
        </View>
        <View className="flex-row items-center gap-xs">
          <Text className="text-[11px] font-mono text-textDim w-8 text-center">1%</Text>
          <View className={`flex-1 ${!connected ? SharedClasses.disabledOpacity : ''}`}>
            <Slider
              className="h-[30px]"
              minimumValue={1}
              maximumValue={100}
              step={1}
              value={speed}
              onValueChange={handleSpeedChange}
              disabled={!connected}
              minimumTrackTintColor="#eccc68"
              maximumTrackTintColor="rgba(255,255,255,0.1)"
              thumbTintColor="#ff7f50"
            />
          </View>
          <Text className="text-[11px] font-mono text-textDim w-8 text-center">100%</Text>
        </View>
      </View>

      {/* Step Size Selector (Shown when buttons are active) */}
      {showButton && (
        <View className="flex-row items-center justify-between px-xs">
          <Text className="text-sm font-semibold text-textMuted">Step Size:</Text>
          <View className="flex-row gap-xs">
            {STEP_OPTIONS.map((size) => (
              <Pressable
                key={size}
                className={`py-1 px-md rounded-full bg-white/[0.05] border border-white/10 ${
                  stepSize === size ? 'bg-[#2ed573]/20 border-[#2ed573]' : ''
                }`}
                onPress={() => setStepSize(size)}
              >
                <Text className={`text-[11px] font-bold font-mono ${
                  stepSize === size ? 'text-[#2ed573]' : 'text-textMuted'
                }`}>
                  {size}°
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {/* Joints List */}
      <View className="gap-xl">
        {JOINTS.map((joint) => {
          const currentAngleVal = angles[joint.index] ?? joint.defaultAngle;

          return (
            <View key={joint.index} className="gap-sm bg-white/[0.02] p-md rounded-md border border-white/[0.04]">
              {/* Label & Angle Display Header */}
              <View className="flex-row items-center gap-sm">
                <Text className="text-[15px] w-[22px] text-center">{joint.icon}</Text>
                <View className="flex-1 gap-[1px]">
                  <Text className="text-md font-semibold text-textPrimary">{joint.label}</Text>
                </View>

                {/* Angle Badge */}
                <View className="bg-accent/15 border border-accent rounded-sm py-1 px-md items-center">
                  <Text className="text-base font-extrabold font-mono text-accent">
                    {currentAngleVal}°
                  </Text>
                </View>
              </View>

              {/* Slider Control Mode (Full 0-180° Range) */}
              {showSlider && (
                <View className="flex-row items-center gap-xs">
                  <Text className="text-[11px] font-mono text-textDim w-8 text-center">0°</Text>
                  <View className={`flex-1 ${!connected ? SharedClasses.disabledOpacity : ''}`}>
                    <Slider
                      className="h-[30px]"
                      minimumValue={0}
                      maximumValue={180}
                      step={1}
                      value={currentAngleVal}
                      onValueChange={(val) => updateAngle(joint.index, val)}
                      disabled={!connected}
                      minimumTrackTintColor={Colors.accent}
                      maximumTrackTintColor="rgba(255,255,255,0.1)"
                      thumbTintColor={Colors.white}
                    />
                  </View>
                  <Text className="text-[11px] font-mono text-textDim w-8 text-center">180°</Text>
                </View>
              )}

              {/* Button Control Mode ([-] and [+] buttons with disambiguated click & hold) */}
              {showButton && (
                <View className="flex-row gap-md mt-1">
                  <Pressable
                    onPressIn={() => handleButtonPressIn(joint.index, 'negative')}
                    onPressOut={() => handleButtonPressOut(joint.index, 'negative')}
                    disabled={!connected}
                    className={`flex-1 py-[10px] rounded-md items-center justify-center border bg-dangerLight border-dangerBorder active:opacity-60 active:scale-[0.98] ${
                      !connected ? SharedClasses.disabledOpacity : ''
                    }`}
                  >
                    <Text className="text-base font-bold font-mono text-white">—  -{stepSize}°</Text>
                  </Pressable>

                  <Pressable
                    onPressIn={() => handleButtonPressIn(joint.index, 'positive')}
                    onPressOut={() => handleButtonPressOut(joint.index, 'positive')}
                    disabled={!connected}
                    className={`flex-1 py-[10px] rounded-md items-center justify-center border bg-[#2ed573]/12 border-[#2ed573]/30 active:opacity-60 active:scale-[0.98] ${
                      !connected ? SharedClasses.disabledOpacity : ''
                    }`}
                  >
                    <Text className="text-base font-bold font-mono text-white">+  +{stepSize}°</Text>
                  </Pressable>
                </View>
              )}
            </View>
          );
        })}
      </View>

      {/* Reset button */}
      <Pressable
        onPress={resetAll}
        disabled={!connected}
        className={`${SharedClasses.buttonOutline} ${!connected ? SharedClasses.disabledOpacity : ''} active:opacity-70`}
      >
        <Text className={SharedClasses.buttonOutlineText}>↺ Reset All Joints</Text>
      </Pressable>
    </View>
  );
}

export default memo(ArmPanel);
