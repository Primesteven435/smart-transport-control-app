import React, { memo, useCallback, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Colors, SharedClasses } from '@/constants/theme';
import {
  GripperAction,
  useArmPTP,
} from '@/hooks/useArmPTP';
import { anglesToCartesian } from '@/utils/kinematics';

interface ArmPTPPanelProps {
  currentAngles: number[];
  sendJSON: (obj: object) => void;
  connected: boolean;
  onAnglesChange: React.Dispatch<React.SetStateAction<number[]>>;
  onInteraction?: () => void;
}

const PRESET_NAMES = ['Pick', 'Lift', 'Drop', 'Release', 'Home'];

function ArmPTPPanel({
  currentAngles,
  sendJSON,
  connected,
  onAnglesChange,
  onInteraction,
}: ArmPTPPanelProps) {
  const ptp = useArmPTP();

  // New Point Form State
  const liveCartesian = anglesToCartesian(currentAngles);
  const [pointName, setPointName] = useState('Pick Position');
  const [posX, setPosX] = useState<number>(liveCartesian.x);
  const [posY, setPosY] = useState<number>(liveCartesian.y);
  const [posZ, setPosZ] = useState<number>(liveCartesian.z);
  const [gripperAction, setGripperAction] = useState<GripperAction>('none');
  const [speed, setSpeed] = useState<number>(70);
  const [delayMs, setDelayMs] = useState<number>(500);

  // Program Creation State
  const [isCreatingProgram, setIsCreatingProgram] = useState(false);
  const [newProgramName, setNewProgramName] = useState('');

  // Show / Hide Panel State
  const [isCollapsed, setIsCollapsed] = useState(false);

  const notify = useCallback(() => {
    onInteraction?.();
  }, [onInteraction]);

  // Capture Current Arm Position into form
  const handleCaptureArm = useCallback(() => {
    notify();
    const curr = anglesToCartesian(currentAngles);
    setPosX(curr.x);
    setPosY(curr.y);
    setPosZ(curr.z);
  }, [currentAngles, notify]);

  // Test move arm to specific Cartesian target or Point angles
  const handleMoveToPoint = useCallback(
    (angles: number[]) => {
      notify();
      onAnglesChange(angles);
      if (connected) {
        sendJSON({ type: 'arm', angles });
      }
    },
    [connected, sendJSON, onAnglesChange, notify],
  );

  // Add Point
  const handleAddPoint = useCallback(() => {
    notify();
    ptp.addPointToActive(
      {
        name: pointName,
        x: posX,
        y: posY,
        z: posZ,
        gripperAction,
        speed,
        delayMs,
      },
      currentAngles,
    );
  }, [notify, ptp, pointName, posX, posY, posZ, gripperAction, speed, delayMs, currentAngles]);

  // Execute sequence
  const handleStartExecution = useCallback(() => {
    notify();
    ptp.startExecution(sendJSON, (angles) => {
      onAnglesChange(angles);
    });
  }, [notify, ptp, sendJSON, onAnglesChange]);

  const handleResumeExecution = useCallback(() => {
    notify();
    ptp.resumeExecution(sendJSON, (angles) => {
      onAnglesChange(angles);
    });
  }, [notify, ptp, sendJSON, onAnglesChange]);

  const handlePauseExecution = useCallback(() => {
    notify();
    ptp.pauseExecution();
  }, [notify, ptp]);

  const handleStopExecution = useCallback(() => {
    notify();
    ptp.stopExecution();
  }, [notify, ptp]);

  const activePoints = ptp.activeProgram?.points ?? [];
  const isRunning = ptp.executionState === 'running';
  const isPaused = ptp.executionState === 'paused';

  return (
    <View className={`${SharedClasses.card} gap-lg`}>
      {/* Header */}
      <View className={SharedClasses.cardHeader}>
        <Text className="text-xl">🎯</Text>
        <Text className={SharedClasses.cardTitle}>Cartesian PTP Control</Text>
        <View className="ml-auto flex-row items-center gap-sm">
          <View className="bg-accent/15 border border-accent rounded-full py-[2px] px-md">
            <Text className="text-xs font-extrabold text-accent tracking-wide">ARM ONLY</Text>
          </View>
          <Pressable
            onPress={() => setIsCollapsed((prev) => !prev)}
            className="bg-white/[0.08] border border-white/15 rounded-md py-[4px] px-md active:opacity-70"
          >
            <Text className="text-xs font-bold color-textSecondary">
              {isCollapsed ? '👁️ Show' : '🙈 Hide'}
            </Text>
          </Pressable>
        </View>
      </View>

      {!isCollapsed && (
        <>
          {/* Program Selector & Creator Bar */}
          <View className="flex-row items-center gap-sm bg-white/[0.03] border border-white/[0.07] rounded-md p-xs">
            <Text className="text-[11px] font-bold text-textMuted ml-xs">Program:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="flex-row gap-xs items-center">
              {ptp.programs.map((prog) => {
                const isActive = prog.id === ptp.activeProgramId;
                return (
                  <Pressable
                    key={prog.id}
                    onPress={() => ptp.setActiveProgramId(prog.id)}
                    className={`py-1 px-md rounded-md ${isActive ? 'bg-accent' : 'bg-white/[0.05]'}`}
                  >
                    <Text className={`text-[11px] ${isActive ? 'text-white font-bold' : 'text-textMuted font-semibold'}`}>
                      {prog.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Pressable
              onPress={() => setIsCreatingProgram(true)}
              className="py-1 px-sm bg-[#2ed573]/15 rounded-md border border-[#2ed573]"
            >
              <Text className="text-[11px] font-bold text-[#2ed573]">+ New</Text>
            </Pressable>
          </View>

          {/* New Program Input Modal strip */}
          {isCreatingProgram && (
            <View className="flex-row gap-xs items-center">
              <TextInput
                className="flex-1 bg-white/[0.06] border border-accent rounded-md px-md py-xs color-textPrimary text-sm"
                value={newProgramName}
                onChangeText={setNewProgramName}
                placeholder="Program Name (e.g. Assembly Line)"
                placeholderTextColor={Colors.textDim}
                autoFocus
              />
              <Pressable
                onPress={() => {
                  if (newProgramName.trim()) {
                    ptp.createProgram(newProgramName);
                    setNewProgramName('');
                  }
                  setIsCreatingProgram(false);
                }}
                className="bg-accent py-[6px] px-md rounded-md"
              >
                <Text className="text-[11px] font-bold color-white">Save</Text>
              </Pressable>
              <Pressable
                onPress={() => setIsCreatingProgram(false)}
                className="px-sm"
              >
                <Text className="text-base color-textMuted">✕</Text>
              </Pressable>
            </View>
          )}

          {/* Live Execution Control Header */}
          {(isRunning || isPaused) && (
            <View className={`rounded-md p-md gap-xs border ${
              isPaused ? 'bg-[#ffab00]/10 border-[#ffab00]' : 'bg-[#2ed573]/10 border-[#2ed573]'
            }`}>
              <View className="flex-row items-center gap-xs">
                <Text className="text-sm">{isRunning ? '🟢' : '🟡'}</Text>
                <Text className="text-[13px] font-extrabold color-textPrimary">
                  {isRunning
                    ? `Executing Step ${ptp.currentExecutingIndex + 1}/${activePoints.length}`
                    : `Paused at Step ${ptp.currentExecutingIndex + 1}/${activePoints.length}`}
                </Text>
              </View>
              {activePoints[ptp.currentExecutingIndex] && (
                <Text className="text-[11px] color-textSecondary font-mono">
                  📍 {activePoints[ptp.currentExecutingIndex].name} (X:{activePoints[ptp.currentExecutingIndex].x}, Y:{activePoints[ptp.currentExecutingIndex].y}, Z:{activePoints[ptp.currentExecutingIndex].z})
                </Text>
              )}
            </View>
          )}

          {/* Main Action Bar (Play, Pause, Stop) */}
          <View className="flex-row gap-md">
            {!isRunning && !isPaused ? (
              <Pressable
                onPress={handleStartExecution}
                disabled={!connected || activePoints.length === 0}
                className={`flex-1 py-md rounded-lg items-center justify-center bg-accent shadow-lg active:opacity-80 ${
                  (!connected || activePoints.length === 0) ? SharedClasses.disabledOpacity : ''
                }`}
              >
                <Text className="text-base font-extrabold color-white">▶ Start Sequence</Text>
              </Pressable>
            ) : isRunning ? (
              <Pressable
                onPress={handlePauseExecution}
                className="flex-1 py-md rounded-lg items-center justify-center bg-[#ffab00] active:opacity-80"
              >
                <Text className="text-base font-extrabold color-white">⏸ Pause</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={handleResumeExecution}
                className="flex-1 py-md rounded-lg items-center justify-center bg-accent active:opacity-80"
              >
                <Text className="text-base font-extrabold color-white">▶ Resume</Text>
              </Pressable>
            )}

            {(isRunning || isPaused) && (
              <Pressable
                onPress={handleStopExecution}
                className="flex-1 py-md rounded-lg items-center justify-center bg-danger active:opacity-80"
              >
                <Text className="text-base font-extrabold color-white">⏹ Stop</Text>
              </Pressable>
            )}
          </View>

          {/* Sequential Points List */}
          <View className="gap-sm">
            <Text className="text-[13px] font-bold color-textSecondary">Sequence Points ({activePoints.length})</Text>

            {activePoints.length === 0 ? (
              <View className="items-center py-lg bg-white/[0.02] border border-white/[0.05] rounded-md gap-xs">
                <Text className="text-xl">📍</Text>
                <Text className="text-[13px] font-bold color-textMuted">No Cartesian points added yet</Text>
                <Text className="text-[11px] color-textDim text-center">
                  Move the arm or enter X, Y, Z values below to record your first point.
                </Text>
              </View>
            ) : (
              <View className="gap-sm">
                {activePoints.map((pt, index) => {
                  const isCurrentExecuting =
                    (isRunning || isPaused) && ptp.currentExecutingIndex === index;

                  return (
                    <View
                      key={pt.id}
                      className={`bg-white/[0.03] border border-white/[0.07] rounded-md p-md gap-xs ${
                        isCurrentExecuting ? 'border-accent bg-accent/[0.08]' : ''
                      }`}
                    >
                      {/* Point Step Header */}
                      <View className="flex-row items-center gap-sm">
                        <View className="w-[22px] h-[22px] rounded-full bg-accent items-center justify-center">
                          <Text className="text-xs font-extrabold color-white">{index + 1}</Text>
                        </View>
                        <Text className="flex-1 text-base font-bold color-textPrimary" numberOfLines={1}>
                          {pt.name}
                        </Text>

                        {/* Gripper action badge */}
                        <View className="bg-white/[0.06] py-[2px] px-sm rounded-sm">
                          <Text className="text-xs color-textMuted font-semibold">
                            {pt.gripperAction === 'open'
                              ? '👐 Open'
                              : pt.gripperAction === 'close'
                              ? '✊ Close'
                              : '➖ Gripper'}
                          </Text>
                        </View>
                      </View>

                      {/* Point XYZ & Speed Meta */}
                      <View className="flex-row justify-between items-center">
                        <Text className="text-[11px] font-mono color-textMuted">
                          X: <Text className="color-accent font-bold">{pt.x}</Text>  Y:{' '}
                          <Text className="color-accent font-bold">{pt.y}</Text>  Z:{' '}
                          <Text className="color-accent font-bold">{pt.z}</Text>
                        </Text>
                        <Text className="text-xs color-textDim font-mono">
                          ⚡ {pt.speed}% · ⏱ {pt.delayMs}ms
                        </Text>
                      </View>

                      {/* Point Actions */}
                      <View className="flex-row gap-xs mt-1">
                        <Pressable
                          onPress={() => handleMoveToPoint(pt.angles)}
                          disabled={!connected}
                          className={`flex-1 py-1 rounded-sm items-center justify-center bg-accent/20 border border-accent active:opacity-70 ${
                            !connected ? SharedClasses.disabledOpacity : ''
                          }`}
                        >
                          <Text className="text-[11px] font-bold color-accent">🎯 Move Arm</Text>
                        </Pressable>

                        <Pressable
                          onPress={() => ptp.reorderPointInActive(pt.id, 'up')}
                          disabled={index === 0}
                          className={`w-[28px] h-[28px] rounded-sm bg-white/[0.05] items-center justify-center ${
                            index === 0 ? SharedClasses.disabledOpacity : ''
                          }`}
                        >
                          <Text className="text-xs color-textMuted">▲</Text>
                        </Pressable>

                        <Pressable
                          onPress={() => ptp.reorderPointInActive(pt.id, 'down')}
                          disabled={index === activePoints.length - 1}
                          className={`w-[28px] h-[28px] rounded-sm bg-white/[0.05] items-center justify-center ${
                            index === activePoints.length - 1 ? SharedClasses.disabledOpacity : ''
                          }`}
                        >
                          <Text className="text-xs color-textMuted">▼</Text>
                        </Pressable>

                        <Pressable
                          onPress={() => ptp.duplicatePointInActive(pt.id)}
                          className="w-[28px] h-[28px] rounded-sm bg-white/[0.05] items-center justify-center"
                        >
                          <Text className="text-xs color-textMuted">📋</Text>
                        </Pressable>

                        <Pressable
                          onPress={() => ptp.deletePointInActive(pt.id)}
                          className="w-[28px] h-[28px] rounded-sm bg-dangerLight items-center justify-center"
                        >
                          <Text className="text-xs color-danger">🗑</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          {/* Teach & Record Form */}
          <View className="bg-white/[0.02] border border-white/[0.05] rounded-md p-md gap-md">
            <Text className="text-[13px] font-bold color-textSecondary">➕ Teach & Record Point</Text>

            {/* Capture Current Position Button */}
            <Pressable
              onPress={handleCaptureArm}
              className="bg-[#2ed573]/12 border border-[#2ed573] rounded-md py-md items-center active:opacity-80"
            >
              <Text className="text-[11px] font-bold color-[#2ed573]">
                📸 Capture Live Arm Position (X:{liveCartesian.x}, Y:{liveCartesian.y}, Z:{liveCartesian.z})
              </Text>
            </Pressable>

            {/* Preset Name Selector */}
            <View className="flex-row items-center gap-sm">
              <Text className="text-[11px] font-bold color-textMuted w-[60px]">Name:</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="flex-row gap-xs">
                {PRESET_NAMES.map((name) => (
                  <Pressable
                    key={name}
                    onPress={() => setPointName(`${name} Position`)}
                    className={`py-[3px] px-md rounded-full ${
                      pointName.startsWith(name) ? 'bg-accent' : 'bg-white/[0.05]'
                    }`}
                  >
                    <Text
                      className={`text-xs ${
                        pointName.startsWith(name) ? 'color-white font-bold' : 'color-textMuted font-semibold'
                      }`}
                    >
                      {name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            <TextInput
              className="bg-white/[0.05] border border-white/10 rounded-md px-md py-sm color-textPrimary text-sm"
              value={pointName}
              onChangeText={setPointName}
              placeholder="Point Name"
              placeholderTextColor={Colors.textDim}
            />

            {/* XYZ Coordinates Inputs */}
            <View className="flex-row gap-sm">
              {/* X */}
              <View className="flex-1 gap-1">
                <Text className="text-xs font-bold color-textMuted">X (mm)</Text>
                <View className="flex-row items-center bg-white/[0.04] border border-white/[0.08] rounded-sm overflow-hidden">
                  <Pressable
                    onPress={() => setPosX((prev) => prev - 10)}
                    className="px-[6px] py-[6px] bg-white/[0.06]"
                  >
                    <Text className="text-[9px] font-mono color-textMuted font-bold">-10</Text>
                  </Pressable>
                  <TextInput
                    className="flex-1 text-center color-accent font-extrabold font-mono text-sm py-1"
                    keyboardType="numeric"
                    value={String(posX)}
                    onChangeText={(val) => setPosX(parseInt(val, 10) || 0)}
                  />
                  <Pressable
                    onPress={() => setPosX((prev) => prev + 10)}
                    className="px-[6px] py-[6px] bg-white/[0.06]"
                  >
                    <Text className="text-[9px] font-mono color-textMuted font-bold">+10</Text>
                  </Pressable>
                </View>
              </View>

              {/* Y */}
              <View className="flex-1 gap-1">
                <Text className="text-xs font-bold color-textMuted">Y (mm)</Text>
                <View className="flex-row items-center bg-white/[0.04] border border-white/[0.08] rounded-sm overflow-hidden">
                  <Pressable
                    onPress={() => setPosY((prev) => prev - 10)}
                    className="px-[6px] py-[6px] bg-white/[0.06]"
                  >
                    <Text className="text-[9px] font-mono color-textMuted font-bold">-10</Text>
                  </Pressable>
                  <TextInput
                    className="flex-1 text-center color-accent font-extrabold font-mono text-sm py-1"
                    keyboardType="numeric"
                    value={String(posY)}
                    onChangeText={(val) => setPosY(parseInt(val, 10) || 0)}
                  />
                  <Pressable
                    onPress={() => setPosY((prev) => prev + 10)}
                    className="px-[6px] py-[6px] bg-white/[0.06]"
                  >
                    <Text className="text-[9px] font-mono color-textMuted font-bold">+10</Text>
                  </Pressable>
                </View>
              </View>

              {/* Z */}
              <View className="flex-1 gap-1">
                <Text className="text-xs font-bold color-textMuted">Z (mm)</Text>
                <View className="flex-row items-center bg-white/[0.04] border border-white/[0.08] rounded-sm overflow-hidden">
                  <Pressable
                    onPress={() => setPosZ((prev) => prev - 10)}
                    className="px-[6px] py-[6px] bg-white/[0.06]"
                  >
                    <Text className="text-[9px] font-mono color-textMuted font-bold">-10</Text>
                  </Pressable>
                  <TextInput
                    className="flex-1 text-center color-accent font-extrabold font-mono text-sm py-1"
                    keyboardType="numeric"
                    value={String(posZ)}
                    onChangeText={(val) => setPosZ(parseInt(val, 10) || 0)}
                  />
                  <Pressable
                    onPress={() => setPosZ((prev) => prev + 10)}
                    className="px-[6px] py-[6px] bg-white/[0.06]"
                  >
                    <Text className="text-[9px] font-mono color-textMuted font-bold">+10</Text>
                  </Pressable>
                </View>
              </View>
            </View>

            {/* Gripper State Selector */}
            <View className="flex-row items-center gap-sm">
              <Text className="text-[11px] font-bold color-textMuted w-[60px]">Gripper:</Text>
              <View className="flex-1 flex-row gap-xs">
                <Pressable
                  onPress={() => setGripperAction('open')}
                  className={`flex-1 py-1 items-center rounded-sm ${
                    gripperAction === 'open' ? 'bg-accent' : 'bg-white/[0.05]'
                  }`}
                >
                  <Text
                    className={`text-xs ${
                      gripperAction === 'open' ? 'color-white font-bold' : 'color-textMuted font-semibold'
                    }`}
                  >
                    👐 Open
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setGripperAction('close')}
                  className={`flex-1 py-1 items-center rounded-sm ${
                    gripperAction === 'close' ? 'bg-accent' : 'bg-white/[0.05]'
                  }`}
                >
                  <Text
                    className={`text-xs ${
                      gripperAction === 'close' ? 'color-white font-bold' : 'color-textMuted font-semibold'
                    }`}
                  >
                    ✊ Close
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setGripperAction('none')}
                  className={`flex-1 py-1 items-center rounded-sm ${
                    gripperAction === 'none' ? 'bg-accent' : 'bg-white/[0.05]'
                  }`}
                >
                  <Text
                    className={`text-xs ${
                      gripperAction === 'none' ? 'color-white font-bold' : 'color-textMuted font-semibold'
                    }`}
                  >
                    ➖ No Action
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Speed & Delay Inputs */}
            <View className="flex-row gap-md">
              <View className="flex-1 gap-1">
                <Text className="text-xs color-textMuted font-semibold">Speed (%)</Text>
                <TextInput
                  className="bg-white/[0.05] border border-white/[0.08] rounded-sm px-sm py-1 color-textPrimary font-mono text-sm"
                  keyboardType="numeric"
                  value={String(speed)}
                  onChangeText={(v) => setSpeed(Math.min(100, Math.max(1, parseInt(v, 10) || 70)))}
                />
              </View>

              <View className="flex-1 gap-1">
                <Text className="text-xs color-textMuted font-semibold">Delay (ms)</Text>
                <TextInput
                  className="bg-white/[0.05] border border-white/[0.08] rounded-sm px-sm py-1 color-textPrimary font-mono text-sm"
                  keyboardType="numeric"
                  value={String(delayMs)}
                  onChangeText={(v) => setDelayMs(Math.max(0, parseInt(v, 10) || 0))}
                />
              </View>
            </View>

            {/* Add Point Submit Button */}
            <Pressable
              onPress={handleAddPoint}
              className="bg-[#2ed573] py-md rounded-lg items-center mt-1 active:opacity-80"
            >
              <Text className="text-base font-extrabold color-white">➕ Add Point to Sequence</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

export default memo(ArmPTPPanel);
