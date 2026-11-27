import React, { useEffect, useRef, useState, memo } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Colors, FontSize, Radii, Spacing } from '@/constants/theme';
import type { ConnectionStatus, ConnectionType } from '@/hooks/useRobotConnection';
import type { Device } from 'react-native-ble-plx';

interface ConnectionBarProps {
  status: ConnectionStatus;
  connectionType: ConnectionType;
  onConnectionTypeChange: (type: ConnectionType) => void;
  onConnect: (ipOrVoid?: string) => void;
  onDisconnect: () => void;
  isScanning: boolean;
  discoveredDevices: Device[];
  onConnectToDevice: (deviceId: string) => void;
  isBLESupported: boolean;
}

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  disconnected: 'Disconnected',
  connecting: 'Connecting…',
  connected: 'Connected',
  error: 'Error',
};

function statusColor(status: ConnectionStatus) {
  switch (status) {
    case 'connected':
      return Colors.success;
    case 'connecting':
      return Colors.warning;
    case 'error':
      return Colors.danger;
    default:
      return 'rgba(255,255,255,0.25)';
  }
}

function PulsingDot({ color, active }: { color: string; active: boolean }) {
  const anim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (active) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(anim, {
            toValue: 0.3,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    } else {
      anim.setValue(1);
    }
  }, [active, anim]);

  return (
    <Animated.View
      style={[
        styles.dot,
        { backgroundColor: color, opacity: anim },
      ]}
    />
  );
}

function ConnectionBar({
  status,
  connectionType,
  onConnectionTypeChange,
  onConnect,
  onDisconnect,
  isScanning,
  discoveredDevices,
  onConnectToDevice,
  isBLESupported,
}: ConnectionBarProps) {
  const [ip, setIp] = useState('192.168.4.1');
  const isConnected = status === 'connected';
  const isConnecting = status === 'connecting';
  const isWifi = connectionType === 'wifi';
  const dotColor = statusColor(status);
  const shouldPulse = status === 'connecting' || status === 'connected';

  const handlePress = () => {
    if (isConnected || isConnecting) {
      onDisconnect();
    } else {
      if (isWifi) {
        onConnect(ip.trim());
      } else {
        onConnect(); // Starts BLE scan
      }
    }
  };

  return (
    <View style={styles.bar}>
      {/* ── Row 1: Logo + Status Badge ── */}
      <View style={styles.topRow}>
        <View style={styles.logoRow}>
          <Text style={styles.logoIcon}>⚙</Text>
          <Text style={styles.logoText}>RoboControl</Text>
        </View>

        {/* Status badge */}
        <View style={styles.statusBadge}>
          {isWifi ? (
            <Text style={styles.connTypeIcon}>📶</Text>
          ) : (
            <Text style={[styles.connTypeIcon, { color: '#60a5fa' }]}>ᛒ</Text>
          )}
          <PulsingDot color={dotColor} active={shouldPulse} />
          <Text style={[styles.statusLabel, { color: dotColor }]}>
            {STATUS_LABEL[status]}
          </Text>
        </View>
      </View>

      {/* ── Row 2: WiFi/BLE Toggle + Input ── */}
      <View style={styles.controlRow}>
        {/* WiFi / BLE toggle */}
        <View style={styles.toggleRow}>
          <Pressable
            onPress={() => onConnectionTypeChange('wifi')}
            disabled={isConnected || isConnecting}
            style={[
              styles.toggleBtn,
              isWifi && styles.toggleBtnActiveWifi,
              (isConnected || isConnecting) && styles.toggleBtnDisabled,
            ]}
          >
            <Text style={[styles.toggleText, isWifi && styles.toggleTextActiveWifi]}>
              📶 WiFi
            </Text>
          </Pressable>
          <Pressable
            onPress={() => isBLESupported && onConnectionTypeChange('bluetooth')}
            disabled={isConnected || isConnecting || !isBLESupported}
            style={[
              styles.toggleBtn,
              !isWifi && styles.toggleBtnActiveBle,
              (isConnected || isConnecting || !isBLESupported) && styles.toggleBtnDisabled,
            ]}
          >
            <Text style={[styles.toggleText, !isWifi && styles.toggleTextActiveBle]}>
              ᛒ BLE{!isBLESupported ? ' (N/A)' : ''}
            </Text>
          </Pressable>
        </View>

        {/* IP input / BLE label */}
        <View style={styles.inputWrap}>
          {isWifi ? (
            <View
              style={[
                styles.inputContainer,
                isConnected && styles.inputContainerDisabled,
              ]}
            >
              <Text style={styles.inputPrefix}>ws://</Text>
              <TextInput
                style={styles.input}
                value={ip}
                onChangeText={setIp}
                placeholder="192.168.4.1"
                placeholderTextColor={Colors.textDim}
                editable={!isConnected && !isConnecting}
                keyboardType="url"
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
              />
              <Text style={styles.inputSuffix}>:81</Text>
            </View>
          ) : (
            <View style={styles.bleLabel}>
              <Text style={styles.bleLabelIcon}>ᛒ</Text>
              <Text style={styles.bleLabelText} numberOfLines={1}>
                {isConnected
                  ? 'Connected to ESP32-Robot-BLE'
                  : isScanning
                    ? 'Scanning for devices…'
                    : 'Tap Scan to find BLE devices'}
              </Text>
              {isScanning && (
                <ActivityIndicator size="small" color={Colors.accent} />
              )}
            </View>
          )}
        </View>
      </View>

      {/* ── Row 3: Connect / Disconnect button ── */}
      <Pressable
        onPress={handlePress}
        disabled={isConnecting && isWifi}
        style={({ pressed }) => [
          styles.connectBtn,
          isConnected
            ? styles.disconnectBtn
            : isWifi
              ? styles.connectBtnActiveWifi
              : styles.connectBtnActiveBle,
          pressed && { opacity: 0.8 },
          isConnecting && isWifi && { opacity: 0.5 },
        ]}
      >
        <Text
          style={[
            styles.connectBtnText,
            isConnected && { color: Colors.danger },
          ]}
        >
          {isConnecting
            ? isWifi
              ? 'Connecting…'
              : 'Scanning…'
            : isConnected
              ? 'Disconnect'
              : isWifi
                ? 'Connect'
                : 'Scan'}
        </Text>
      </Pressable>

      {/* ── BLE Device Picker (shown when scanning and devices found) ── */}
      {!isWifi && !isConnected && discoveredDevices.length > 0 && (
        <View style={styles.deviceList}>
          <Text style={styles.deviceListTitle}>Discovered Devices</Text>
          <FlatList
            data={discoveredDevices}
            keyExtractor={(item) => item.id}
            scrollEnabled={false}
            renderItem={({ item }) => (
              <Pressable
                style={({ pressed }) => [
                  styles.deviceItem,
                  pressed && { backgroundColor: Colors.bgSurfaceHover },
                ]}
                onPress={() => onConnectToDevice(item.id)}
              >
                <View style={styles.deviceItemLeft}>
                  <Text style={styles.deviceName}>
                    {item.name || 'Unknown Device'}
                  </Text>
                  <Text style={styles.deviceId}>{item.id}</Text>
                </View>
                <Text style={styles.deviceRssi}>
                  {item.rssi != null ? `${item.rssi} dBm` : ''}
                </Text>
              </Pressable>
            )}
          />
        </View>
      )}
    </View>
  );
}

export default memo(ConnectionBar);

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'column',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    backgroundColor: Colors.bgSurface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },

  /* Row 1: logo + status badge */
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  logoIcon: {
    fontSize: FontSize.xl,
    color: Colors.accent,
  },
  logoText: {
    fontSize: FontSize.lg + 2,
    fontWeight: '700',
    color: Colors.accent,
    letterSpacing: -0.5,
  },

  /* Status badge */
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xs + 2,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.full,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  connTypeIcon: {
    fontSize: FontSize.xs,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    letterSpacing: 0.3,
  },

  /* Row 2: Toggle + Input side by side */
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },

  /* Toggle */
  toggleRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: Radii.lg,
    overflow: 'hidden',
    flexShrink: 0,
  },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  toggleBtnActiveWifi: {
    backgroundColor: 'rgba(108, 99, 255, 0.2)',
  },
  toggleBtnActiveBle: {
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
  },
  toggleBtnDisabled: {
    opacity: 0.5,
  },
  toggleText: {
    fontSize: FontSize.md,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.4)',
  },
  toggleTextActiveWifi: {
    color: Colors.accent,
  },
  toggleTextActiveBle: {
    color: '#60a5fa',
  },

  /* Input */
  inputWrap: {
    flex: 1,
  },
  inputContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgSurfaceHover,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    borderRadius: Radii.md,
    overflow: 'hidden',
  },
  inputContainerDisabled: {
    opacity: 0.6,
  },
  inputPrefix: {
    paddingHorizontal: Spacing.sm,
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    fontFamily: 'monospace',
  },
  input: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: FontSize.base,
    fontFamily: 'monospace',
    paddingVertical: Spacing.sm,
  },
  inputSuffix: {
    paddingHorizontal: Spacing.sm,
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    fontFamily: 'monospace',
  },

  /* BLE label */
  bleLabel: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.bgSurfaceHover,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    borderRadius: Radii.md,
  },
  bleLabelIcon: {
    fontSize: FontSize.lg,
    color: '#60a5fa',
    flexShrink: 0,
  },
  bleLabelText: {
    flex: 1,
    fontSize: FontSize.md,
    color: Colors.textMuted,
  },

  /* Connect / Disconnect button — full width */
  connectBtn: {
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radii.md,
    alignItems: 'center',
  },
  connectBtnActiveWifi: {
    backgroundColor: Colors.accent,
  },
  connectBtnActiveBle: {
    backgroundColor: '#3b82f6',
  },
  disconnectBtn: {
    backgroundColor: Colors.dangerLight,
    borderWidth: 1,
    borderColor: Colors.dangerBorder,
  },
  connectBtnText: {
    color: Colors.white,
    fontSize: FontSize.base,
    fontWeight: '600',
  },

  /* BLE Device List */
  deviceList: {
    backgroundColor: Colors.bgSurfaceHover,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  deviceListTitle: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.textMuted,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: Spacing.xs,
  },
  deviceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.xs,
  },
  deviceItemLeft: {
    flex: 1,
    gap: 2,
  },
  deviceName: {
    fontSize: FontSize.base,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  deviceId: {
    fontSize: FontSize.xs,
    fontFamily: 'monospace',
    color: Colors.textDim,
  },
  deviceRssi: {
    fontSize: FontSize.sm,
    fontFamily: 'monospace',
    color: Colors.textMuted,
  },
});

