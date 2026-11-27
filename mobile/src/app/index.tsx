import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ConnectionBar from '@/components/ConnectionBar';
import ArmPanel from '@/components/ArmPanel';
import ArmVisualizer from '@/components/ArmVisualizer';
import AutonomousPanel from '@/components/AutonomousPanel';
import DrivePanel from '@/components/DrivePanel';
import RouteRecorderPanel from '@/components/RouteRecorderPanel';
import { useRobotConnection } from '@/hooks/useRobotConnection';
import { Colors, FontSize, Radii, Spacing } from '@/constants/theme';

const DEFAULT_ANGLES = [90, 90, 90, 90, 90, 45];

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

  // Robot Operational States
  const [mode, setMode] = useState<'manual' | 'auto'>('manual');
  const [autoState, setAutoState] = useState<string>('IDLE');
  const [distance, setDistance] = useState<number>(-1.0);

  const isConnected = status === 'connected';

  // ── Route Recorder ──────────────────────────────────────────────────────
  // wrappedSendJSON intercepts commands when recording is active
  const wrappedSendJSONRef = useRef<(obj: object) => void>(sendJSON);
  const [isRouteRecording, setIsRouteRecording] = useState(false);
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

  // Synchronise status telemetry from WebSocket/BLE broadcasts
  useEffect(() => {
    if (!lastMessage) return;
    try {
      const data = JSON.parse(lastMessage);
      if (data.type === 'status_update') {
        if (typeof data.mode === 'string') setMode(data.mode as 'manual' | 'auto');
        if (typeof data.autoState === 'string') setAutoState(data.autoState);
        if (typeof data.distance === 'number') setDistance(data.distance);
        if (Array.isArray(data.angles) && data.angles.length === 6) {
          setArmAngles(data.angles.map((a: unknown) => (typeof a === 'number' ? a : 90)));
        }
      }
    } catch {
      // Skip parsing messages that are not JSON format
    }
  }, [lastMessage]);


  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* ── Top Bar ── */}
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

      {/* ── Main Content ── */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Offline banner */}
        {!isConnected && (
          <View style={styles.offlineBanner}>
            <Text style={styles.offlineIcon}>📡</Text>
            <View style={styles.offlineTextWrap}>
              <Text style={styles.offlineTitle}>Not connected to robot</Text>
              <Text style={styles.offlineDesc}>
                <Text style={styles.bold}>WiFi:</Text> Join the{' '}
                <Text style={styles.bold}>ESP32-Robot-Car</Text> Wi-Fi network, then
                enter{' '}
                <Text style={styles.code}>192.168.4.1</Text> above and tap Connect.
                {'\n'}
                <Text style={styles.bold}>Bluetooth:</Text> Switch to BLE mode, tap{' '}
                <Text style={styles.bold}>Scan</Text>, then select your device.
              </Text>
            </View>
          </View>
        )}

        {/* Autonomous Panel */}
        <AutonomousPanel
          sendJSON={sendJSON}
          connected={isConnected}
          mode={mode}
          autoState={autoState}
          distance={distance}
        />

        {/* Drive Panel */}
        <DrivePanel
          sendJSON={activeSendJSON}
          connected={isConnected && mode === 'manual' && !isRoutePlaying}
        />

        {/* Arm Control */}
        <ArmPanel
          angles={armAngles}
          sendJSON={activeSendJSON}
          connected={isConnected && mode === 'manual' && !isRoutePlaying}
          onAnglesChange={setArmAngles}
        />

        {/* Arm Visualizer */}
        <ArmVisualizer angles={armAngles} />

        {/* Route Recorder */}
        <RouteRecorderPanel
          sendJSON={sendJSON}
          connected={isConnected && mode === 'manual'}
          onRecordingStateChange={handleRecordingStateChange}
        />

        {/* Last message strip */}
        {lastMessage && (
          <View style={styles.msgStrip}>
            <Text style={styles.msgLabel}>📨 Last message</Text>
            <Text style={styles.msgValue} numberOfLines={1} ellipsizeMode="tail">
              {lastMessage}
            </Text>
          </View>
        )}
      </ScrollView>

      {/* ── Footer ── */}
      <View style={styles.footer}>
        <Text style={styles.footerText}>Pick & Place Robot</Text>
        <Text style={styles.footerSep}>·</Text>
        <Text style={styles.footerText}>
          {connectionType === 'wifi'
            ? 'ESP32 @ ws://192.168.4.1:81'
            : 'ESP32 @ BLE (ESP32-Robot-BLE)'}
        </Text>
        <Text style={styles.footerSep}>·</Text>
        <Text
          style={[
            styles.footerText,
            isConnected && {
              color: connectionType === 'wifi' ? Colors.success : '#60a5fa',
            },
          ]}
        >
          {isConnected
            ? connectionType === 'wifi'
              ? '🟢 WiFi Live'
              : '🔵 BLE Live'
            : '⚫ Offline'}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.bgBase,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxxl,
    gap: Spacing.xl,
  },

  /* Offline banner */
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    backgroundColor: Colors.warningLight,
    borderWidth: 1,
    borderColor: Colors.warningBorder,
    borderRadius: Radii.lg,
    padding: Spacing.lg,
  },
  offlineIcon: {
    fontSize: FontSize.xxl,
    marginTop: 2,
  },
  offlineTextWrap: {
    flex: 1,
    gap: 4,
  },
  offlineTitle: {
    fontSize: FontSize.base,
    fontWeight: '700',
    color: Colors.warning,
  },
  offlineDesc: {
    fontSize: FontSize.md,
    color: Colors.textMuted,
    lineHeight: 20,
  },
  bold: {
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  code: {
    fontFamily: 'monospace',
    fontSize: FontSize.sm + 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    color: Colors.accent,
  },

  /* Last message strip */
  msgStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    paddingHorizontal: Spacing.lg,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    borderRadius: Radii.md,
    overflow: 'hidden',
  },
  msgLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Colors.textDim,
    flexShrink: 0,
  },
  msgValue: {
    flex: 1,
    fontFamily: 'monospace',
    fontSize: FontSize.sm,
    color: Colors.success,
  },

  /* Footer */
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
    flexWrap: 'wrap',
  },
  footerText: {
    fontSize: FontSize.sm,
    color: Colors.textDim,
  },
  footerSep: {
    fontSize: FontSize.sm,
    color: 'rgba(255,255,255,0.12)',
  },
});
