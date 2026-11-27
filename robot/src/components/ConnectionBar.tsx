import React, { useEffect, useRef, useState, memo } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Colors } from '@/constants/theme';
import type { ConnectionStatus, ConnectionType } from '@/hooks/useRobotConnection';
import type { GenericBTDevice } from '@/hooks/useBluetooth';

interface ConnectionBarProps {
  status: ConnectionStatus;
  connectionType: ConnectionType;
  onConnectionTypeChange: (type: ConnectionType) => void;
  onConnect: (ipOrVoid?: string) => void;
  onDisconnect: () => void;
  isScanning: boolean;
  discoveredDevices: GenericBTDevice[];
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
      className="w-2 h-2 rounded-full"
      style={{ backgroundColor: color, opacity: anim }}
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
    <View className="flex-col gap-md py-md px-lg bg-bgSurface border-b border-border">
      {/* ── Row 1: Logo + Status Badge ── */}
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-sm">
          <Text className="text-xl text-accent">⚙</Text>
          <Text className="text-[22px] font-bold text-accent tracking-tighter">RoboControl</Text>
        </View>

        {/* Status badge */}
        <View className="flex-row items-center gap-sm py-[6px] px-md rounded-full bg-white/[0.05] border border-white/10">
          {isWifi ? (
            <Text className="text-xs">📶</Text>
          ) : (
            <Text className="text-xs text-[#60a5fa]">ᛒ</Text>
          )}
          <PulsingDot color={dotColor} active={shouldPulse} />
          <Text className="text-sm font-semibold tracking-wide" style={{ color: dotColor }}>
            {STATUS_LABEL[status]}
          </Text>
        </View>
      </View>

      {/* ── Row 2: WiFi/BLE Toggle + Input ── */}
      <View className="flex-row items-center gap-md">
        {/* WiFi / BLE toggle */}
        <View className="flex-row bg-white/[0.05] border border-white/10 rounded-lg overflow-hidden shrink-0">
          <Pressable
            onPress={() => onConnectionTypeChange('wifi')}
            disabled={isConnected || isConnecting}
            className={`flex-row items-center gap-xs py-sm px-md ${
              isWifi ? 'bg-accent/20' : ''
            } ${isConnected || isConnecting ? 'opacity-50' : ''}`}
          >
            <Text className={`text-md font-semibold ${isWifi ? 'text-accent' : 'text-white/40'}`}>
              📶 WiFi
            </Text>
          </Pressable>
          <Pressable
            onPress={() => isBLESupported && onConnectionTypeChange('bluetooth')}
            disabled={isConnected || isConnecting || !isBLESupported}
            className={`flex-row items-center gap-xs py-sm px-md ${
              !isWifi ? 'bg-[#3b82f6]/20' : ''
            } ${isConnected || isConnecting || !isBLESupported ? 'opacity-50' : ''}`}
          >
            <Text className={`text-md font-semibold ${!isWifi ? 'text-[#60a5fa]' : 'text-white/40'}`}>
              ᛒ BLE{!isBLESupported ? ' (N/A)' : ''}
            </Text>
          </Pressable>
        </View>

        {/* IP input / BLE label */}
        <View className="flex-1">
          {isWifi ? (
            <View
              className={`flex-1 flex-row items-center bg-bgSurfaceHover border border-borderLight rounded-md overflow-hidden ${
                isConnected ? 'opacity-60' : ''
              }`}
            >
              <Text className="px-sm text-sm text-textMuted font-mono">ws://</Text>
              <TextInput
                className="flex-1 text-textPrimary text-base font-mono py-sm"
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
              <Text className="px-sm text-sm text-textMuted font-mono">:81</Text>
            </View>
          ) : (
            <View className="flex-1 flex-row items-center gap-sm py-sm px-md bg-bgSurfaceHover border border-borderLight rounded-md">
              <Text className="text-lg text-[#60a5fa] shrink-0">ᛒ</Text>
              <Text className="flex-1 text-md text-textMuted" numberOfLines={1}>
                {isConnected
                  ? 'Connected to Bluetooth Robot (BLE / HC-05)'
                  : isScanning
                    ? 'Scanning for BLE / HC-05 devices…'
                    : 'Tap Scan to find ESP32 BLE or HC-05'}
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
        className={`py-md px-xl rounded-md items-center active:opacity-80 ${
          isConnected
            ? 'bg-dangerLight border border-dangerBorder'
            : isWifi
              ? 'bg-accent'
              : 'bg-[#3b82f6]'
        } ${isConnecting && isWifi ? 'opacity-50' : ''}`}
      >
        <Text
          className={`text-base font-semibold ${
            isConnected ? 'text-danger' : 'text-white'
          }`}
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
        <View className="bg-bgSurfaceHover border border-borderLight rounded-lg p-md gap-sm">
          <Text className="text-sm font-bold text-textMuted tracking-wider uppercase mb-xs">Discovered Devices</Text>
          <FlatList
            data={discoveredDevices}
            keyExtractor={(item) => item.id}
            scrollEnabled={false}
            renderItem={({ item }) => (
              <Pressable
                className="flex-row items-center justify-between py-md px-md rounded-md border border-border mb-xs active:bg-bgSurfaceHover"
                onPress={() => onConnectToDevice(item.id)}
              >
                <View className="flex-1 gap-[2px]">
                  <Text className="text-base font-semibold text-textPrimary">
                    {item.name || (item.isClassic ? 'HC-05 Bluetooth' : 'Unknown Device')}
                  </Text>
                  <Text className="text-xs font-mono text-textDim">{item.id}</Text>
                </View>
                <Text className="text-sm font-mono text-textMuted">
                  {item.isClassic ? 'HC-05 (SPP)' : item.rssi != null ? `${item.rssi} dBm` : 'BLE'}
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

