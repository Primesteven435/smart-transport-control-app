import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ConnectionBar from '@/components/ConnectionBar';
import ArmPanel from '@/components/ArmPanel';
import ArmPTPPanel from '@/components/ArmPTPPanel';
import ArmVisualizer from '@/components/ArmVisualizer';
import AutonomousPanel, { AutoStatus } from '@/components/AutonomousPanel';
import DrivePanel from '@/components/DrivePanel';
import RouteRecorderPanel from '@/components/RouteRecorderPanel';
import PositionSaverPanel from '@/components/PositionSaverPanel';
import { useRobotConnection } from '@/hooks/useRobotConnection';

const DEFAULT_ANGLES = [90, 90, 90, 90, 45];

export default function HomeScreen() {
  const {
    status,
    connectionType,
    setConnectionType,
    connect,
    disconnect,
    sendJSON,
    lastMessage,
    isScanning,
    discoveredDevices,
    connectToDevice,
    isBLESupported,
  } = useRobotConnection();

  const [armAngles, setArmAngles] = useState<number[]>(DEFAULT_ANGLES);

  // NEW Auto Pick & Place State (from ESP32 telemetry)
  const [autoStatus, setAutoStatus] = useState<AutoStatus>({
    state: 'IDLE',
    searchIndex: 0,
    totalPositions: 0,
    irDetected: false,
    place: 1,
    confirmCount: 0,
    confirmRequired: 5,
    retry: 0,
    maxRetries: 2,
    cycles: 0,
  });

  const isConnected = status === 'connected';
  const [forceLandscape, setForceLandscape] = useState<boolean | null>(null);
  const [showNavbarLandscape, setShowNavbarLandscape] = useState(false);

  // ── Route Recorder ──────────────────────────────────────────────────────
  // wrappedSendJSON intercepts commands when recording is active
  const wrappedSendJSONRef = useRef<(obj: object) => void>(sendJSON);
  const [_isRouteRecording, setIsRouteRecording] = useState(false);
  const [isRoutePlaying, setIsRoutePlaying] = useState(false);

  const handleRecordingStateChange = useCallback(
    (
      recording: boolean,
      playing: boolean,
      wrappedSend: (obj: object) => void,
    ) => {
      setIsRouteRecording(recording);
      setIsRoutePlaying(playing);
      wrappedSendJSONRef.current = wrappedSend;
    },
    [],
  );

  // The sendJSON exposed to ArmPanel / DrivePanel — uses the wrapped version
  // when recording so every command is captured automatically
  const activeSendJSON = useCallback(
    (obj: object) => wrappedSendJSONRef.current(obj),
    [],
  );

  const lastArmInteractionRef = useRef<number>(0);

  const handleArmInteraction = useCallback(() => {
    lastArmInteractionRef.current = Date.now();
  }, []);

  // Synchronise status telemetry from WebSocket/BLE broadcasts
  useEffect(() => {
    if (!lastMessage) return;
    try {
      const data = JSON.parse(lastMessage);
      if (data.type === 'auto_status') {
        setAutoStatus((prev) => ({
          ...prev,
          state: typeof data.state === 'string' ? data.state as AutoStatus['state'] : prev.state,
          searchIndex: typeof data.searchIndex === 'number' ? data.searchIndex : prev.searchIndex,
          totalPositions: typeof data.totalPositions === 'number' ? data.totalPositions : prev.totalPositions,
          irDetected: typeof data.irDetected === 'boolean' ? data.irDetected : prev.irDetected,
          place: typeof data.place === 'number' ? data.place : prev.place,
          confirmCount: typeof data.confirmCount === 'number' ? data.confirmCount : prev.confirmCount,
          confirmRequired: typeof data.confirmRequired === 'number' ? data.confirmRequired : prev.confirmRequired,
          retry: typeof data.retry === 'number' ? data.retry : prev.retry,
          maxRetries: typeof data.maxRetries === 'number' ? data.maxRetries : prev.maxRetries,
          cycles: typeof data.cycles === 'number' ? data.cycles : prev.cycles,
          error: typeof data.error === 'string' ? data.error : undefined,
        }));
      }

      if (data.type === 'status_update') {
        setAutoStatus((prev) => ({
          ...prev,
          state: typeof data.autoState === 'string' ? data.autoState as AutoStatus['state'] : prev.state,
          searchIndex: typeof data.searchIndex === 'number' ? data.searchIndex : prev.searchIndex,
          totalPositions: typeof data.totalPositions === 'number' ? data.totalPositions : prev.totalPositions,
          irDetected: typeof data.irDetected === 'boolean' ? data.irDetected : prev.irDetected,
          place: typeof data.autoPlace === 'number' ? data.autoPlace : prev.place,
          confirmCount: typeof data.autoConfirmCount === 'number' ? data.autoConfirmCount : prev.confirmCount,
          cycles: typeof data.autoCycles === 'number' ? data.autoCycles : prev.cycles,
          error: typeof data.autoError === 'string' ? data.autoError : undefined,
        }));
        if (Array.isArray(data.angles) && data.angles.length === 5) {
          // Do not overwrite armAngles if user interacted with controls in the last 2.5s
          if (Date.now() - lastArmInteractionRef.current > 2500) {
            setArmAngles(data.angles.map((a: unknown) => (typeof a === 'number' ? a : 90)));
          }
        }
      }
    } catch {
      // Skip parsing messages that are not JSON format
    }
  }, [lastMessage]);


  const { width, height } = useWindowDimensions();
  const isLandscape = forceLandscape !== null ? forceLandscape : width > height;

  return (
    <SafeAreaView className="flex-1 bg-bgBase" edges={['top', 'left', 'right']}>
      {/* ── Top Bar ── */}
      {(!isLandscape || showNavbarLandscape) && (
        <ConnectionBar
          status={status}
          connectionType={connectionType}
          onConnectionTypeChange={setConnectionType}
          onConnect={connect}
          onDisconnect={disconnect}
          isScanning={isScanning}
          discoveredDevices={discoveredDevices}
          onConnectToDevice={connectToDevice}
          isBLESupported={isBLESupported}
        />
      )}

      {/* ── Main Content ── */}
      {isLandscape ? (
        <View className="flex-1 flex-row gap-xl p-lg">
          {/* Left Column: Driving Control (Scrollable) */}
          <ScrollView
            className="flex-1"
            contentContainerClassName="gap-xl pb-xxl"
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Compact Offline Indicator in landscape if not connected */}
            {!isConnected && (
              <View className="bg-warningLight border border-warningBorder rounded-lg p-md gap-[2px] mb-xs">
                <Text className="text-sm font-bold text-warning">📡 Not connected to robot</Text>
                <Text className="text-xs text-textMuted">Join ESP32-Robot-Car WiFi or switch to BLE.</Text>
              </View>
            )}
            <DrivePanel
              sendJSON={activeSendJSON}
              connected={isConnected && !isRoutePlaying}
            />
          </ScrollView>

          {/* Right Column: Servo Arm Control (Scrollable) */}
          <ScrollView
            className="flex-1"
            contentContainerClassName="gap-xl pb-xxl"
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <AutonomousPanel
              sendJSON={sendJSON}
              connected={isConnected}
              currentAngles={armAngles}
              autoStatus={autoStatus}
            />

            <ArmPanel
              angles={armAngles}
              sendJSON={activeSendJSON}
              connected={isConnected && !isRoutePlaying}
              onAnglesChange={setArmAngles}
              onInteraction={handleArmInteraction}
            />

            {/* Arm Visualizer */}
            <ArmVisualizer angles={armAngles} />

            {/* Position Saver Panel */}
            <PositionSaverPanel
              currentAngles={armAngles}
              sendJSON={activeSendJSON}
              connected={isConnected && !isRoutePlaying}
              onAnglesChange={setArmAngles}
              onInteraction={handleArmInteraction}
            />

            {/* Cartesian Arm PTP Control */}
            <ArmPTPPanel
              currentAngles={armAngles}
              sendJSON={activeSendJSON}
              connected={isConnected && !isRoutePlaying}
              onAnglesChange={setArmAngles}
              onInteraction={handleArmInteraction}
            />

            {/* Route Recorder */}
            <RouteRecorderPanel
              sendJSON={sendJSON}
              connected={isConnected}
              onRecordingStateChange={handleRecordingStateChange}
            />

            {/* Last message strip */}
            {lastMessage && (
              <View className="flex-row items-center gap-md p-md px-lg bg-white/[0.03] border border-white/[0.07] rounded-md overflow-hidden">
                <Text className="text-sm font-semibold text-textDim shrink-0">📨 Last message</Text>
                <Text className="flex-1 font-mono text-sm text-success" numberOfLines={1} ellipsizeMode="tail">
                  {lastMessage}
                </Text>
              </View>
            )}

            {/* Landscape Inline Footer */}
            <View className="flex-row items-center justify-center gap-sm py-md border-t border-white/[0.06] flex-wrap mt-md">
              <Text className="text-sm text-textDim">Pick & Place Robot</Text>
              <Text className="text-sm text-white/[0.12]">·</Text>
              <Pressable
                onPress={() => setShowNavbarLandscape(prev => !prev)}
                className="bg-white/[0.05] border border-white/10 rounded-sm py-[2px] px-sm active:opacity-70"
              >
                <Text className="text-sm text-accent font-bold">
                  {showNavbarLandscape ? '🌐 Hide Top Bar' : '🌐 Show Top Bar'}
                </Text>
              </Pressable>
              <Text className="text-sm text-white/[0.12]">·</Text>
              <Pressable
                onPress={() => setForceLandscape(prev => prev === null ? !isLandscape : prev ? false : null)}
                className="bg-white/[0.05] border border-white/10 rounded-sm py-[2px] px-sm active:opacity-70"
              >
                <Text className="text-sm text-accent font-bold">
                  📐 Layout: {forceLandscape === null ? 'Auto 🔄' : forceLandscape ? 'Landscape 🖥️' : 'Portrait 📱'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      ) : (
        <>
          <ScrollView
            className="flex-1"
            contentContainerClassName="p-lg pb-xxxl gap-xl"
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Offline banner */}
            {!isConnected && (
              <View className="flex-row items-start gap-md bg-warningLight border border-warningBorder rounded-lg p-lg">
                <Text className="text-xxl mt-[2px]">📡</Text>
                <View className="flex-1 gap-1">
                  <Text className="text-base font-bold text-warning">Not connected to robot</Text>
                  <Text className="text-md text-textMuted leading-5">
                    <Text className="font-bold text-textSecondary">WiFi:</Text> Join the{' '}
                    <Text className="font-bold text-textSecondary">ESP32-Robot-Car</Text> Wi-Fi network, then
                    enter{' '}
                    <Text className="font-mono text-[13px] bg-white/10 text-accent">192.168.4.1</Text> above and tap Connect.
                    {'\n'}
                    <Text className="font-bold text-textSecondary">Bluetooth:</Text> Switch to BLE mode, tap{' '}
                    <Text className="font-bold text-textSecondary">Scan</Text>, then select your device.
                  </Text>
                </View>
              </View>
            )}

            {/* Autonomous Panel */}
            <AutonomousPanel
              sendJSON={sendJSON}
              connected={isConnected}
              currentAngles={armAngles}
              autoStatus={autoStatus}
            />

            {/* Drive Panel */}
            <DrivePanel
              sendJSON={activeSendJSON}
              connected={isConnected && !isRoutePlaying}
            />

            {/* Arm Control */}
            <ArmPanel
              angles={armAngles}
              sendJSON={activeSendJSON}
              connected={isConnected && !isRoutePlaying}
              onAnglesChange={setArmAngles}
              onInteraction={handleArmInteraction}
            />

            {/* Arm Visualizer */}
            <ArmVisualizer angles={armAngles} />

            {/* Position Saver Panel */}
            <PositionSaverPanel
              currentAngles={armAngles}
              sendJSON={activeSendJSON}
              connected={isConnected && !isRoutePlaying}
              onAnglesChange={setArmAngles}
              onInteraction={handleArmInteraction}
            />

            {/* Cartesian Arm PTP Control */}
            <ArmPTPPanel
              currentAngles={armAngles}
              sendJSON={activeSendJSON}
              connected={isConnected && !isRoutePlaying}
              onAnglesChange={setArmAngles}
              onInteraction={handleArmInteraction}
            />

            {/* Route Recorder */}
            <RouteRecorderPanel
              sendJSON={sendJSON}
              connected={isConnected}
              onRecordingStateChange={handleRecordingStateChange}
            />

            {/* Last message strip */}
            {lastMessage && (
              <View className="flex-row items-center gap-md p-md px-lg bg-white/[0.03] border border-white/[0.07] rounded-md overflow-hidden">
                <Text className="text-sm font-semibold text-textDim shrink-0">📨 Last message</Text>
                <Text className="flex-1 font-mono text-sm text-success" numberOfLines={1} ellipsizeMode="tail">
                  {lastMessage}
                </Text>
              </View>
            )}
          </ScrollView>

          {/* ── Portrait Footer ── */}
          <View className="flex-row items-center justify-center gap-sm py-md px-xl border-t border-white/[0.06] flex-wrap">
            <Text className="text-sm text-textDim">Pick & Place Robot</Text>
            <Text className="text-sm text-white/[0.12]">·</Text>
            <Text className="text-sm text-textDim">
              {connectionType === 'wifi'
                ? 'ESP32 @ ws://192.168.4.1:81'
                : 'ESP32 @ BLE (ESP32-Robot-BLE)'}
            </Text>
            <Text className="text-sm text-white/[0.12]">·</Text>
            <Text
              className={`text-sm ${
                isConnected
                  ? connectionType === 'wifi'
                    ? 'text-success'
                    : 'text-[#60a5fa]'
                  : 'text-textDim'
              }`}
            >
              {isConnected
                ? connectionType === 'wifi'
                  ? '🟢 WiFi Live'
                  : '🔵 BLE Live'
                : '⚫ Offline'}
            </Text>
            <Text className="text-sm text-white/[0.12]">·</Text>
            <Pressable
              onPress={() => setForceLandscape(prev => prev === null ? !isLandscape : prev ? false : null)}
              className="bg-white/[0.05] border border-white/10 rounded-sm py-[2px] px-sm active:opacity-70"
            >
              <Text className="text-sm text-accent font-bold">
                📐 Layout: {forceLandscape === null ? 'Auto 🔄' : forceLandscape ? 'Landscape 🖥️' : 'Portrait 📱'}
              </Text>
            </Pressable>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}
