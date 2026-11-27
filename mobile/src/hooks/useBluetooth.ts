import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, PermissionsAndroid } from 'react-native';
import { BleManager, Device, Characteristic, State, Subscription } from 'react-native-ble-plx';

export type BLEStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

// BLE UUIDs — must match ESP32 firmware config.h
const BLE_SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
const BLE_CMD_CHAR_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
const BLE_STATUS_CHAR_UUID = 'd5875403-fa57-4e8c-9c2b-1c05f9269b35';

const SCAN_TIMEOUT_MS = 10000;

// ── Pure JS Base64 Helpers for React Native / Hermes compatibility ──────────────
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function safeBtoA(input: string): string {
  let output = '';
  let i = 0;
  const len = input.length;
  while (i < len) {
    const c1 = input.charCodeAt(i++) & 0xff;
    if (i === len) {
      output += B64_CHARS.charAt(c1 >> 2);
      output += B64_CHARS.charAt((c1 & 0x3) << 4);
      output += '==';
      break;
    }
    const c2 = input.charCodeAt(i++) & 0xff;
    if (i === len) {
      output += B64_CHARS.charAt(c1 >> 2);
      output += B64_CHARS.charAt(((c1 & 0x3) << 4) | ((c2 & 0xf0) >> 4));
      output += B64_CHARS.charAt((c2 & 0xf) << 2);
      output += '=';
      break;
    }
    const c3 = input.charCodeAt(i++) & 0xff;
    output += B64_CHARS.charAt(c1 >> 2);
    output += B64_CHARS.charAt(((c1 & 0x3) << 4) | ((c2 & 0xf0) >> 4));
    output += B64_CHARS.charAt(((c2 & 0xf) << 2) | ((c3 & 0xc0) >> 6));
    output += B64_CHARS.charAt(c3 & 0x3f);
  }
  return output;
}

function safeAtoB(input: string): string {
  let output = '';
  let i = 0;
  const cleanStr = input.replace(/[^A-Za-z0-9+/]/g, '');
  const len = cleanStr.length;
  while (i < len) {
    const b1 = B64_CHARS.indexOf(cleanStr.charAt(i++));
    const b2 = B64_CHARS.indexOf(cleanStr.charAt(i++));
    const b3 = i < len ? B64_CHARS.indexOf(cleanStr.charAt(i++)) : -1;
    const b4 = i < len ? B64_CHARS.indexOf(cleanStr.charAt(i++)) : -1;

    const c1 = (b1 << 2) | (b2 >> 4);
    output += String.fromCharCode(c1);

    if (b3 !== -1) {
      const c2 = ((b2 & 0xf) << 4) | (b3 >> 2);
      output += String.fromCharCode(c2);
    }
    if (b4 !== -1) {
      const c3 = ((b3 & 0x3) << 6) | b4;
      output += String.fromCharCode(c3);
    }
  }
  return output;
}

interface UseBluetoothReturn {
  status: BLEStatus;
  connect: () => void;
  disconnect: () => void;
  sendJSON: (obj: object) => void;
  lastMessage: string | null;
  isScanning: boolean;
  discoveredDevices: Device[];
  connectToDevice: (deviceId: string) => void;
  /** False when running in Expo Go or an environment without native BLE support */
  isSupported: boolean;
}

let bleManagerInstance: BleManager | null = null;
let bleAvailable = false;

try {
  bleManagerInstance = new BleManager();
  bleAvailable = true;
} catch {
  console.log('[BLE] Native BLE module not available (Expo Go). BLE disabled.');
  bleAvailable = false;
}

export function useBluetooth(): UseBluetoothReturn {
  const [status, setStatus] = useState<BLEStatus>('disconnected');
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [discoveredDevices, setDiscoveredDevices] = useState<Device[]>([]);

  const managerRef = useRef<BleManager | null>(bleManagerInstance);
  const connectedDeviceRef = useRef<Device | null>(null);
  const scanTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const monitorSubscriptionRef = useRef<Subscription | null>(null);

  const isSupported = bleAvailable;

  // ── Request Bluetooth permissions (Android) ────────────────────────
  const requestPermissions = useCallback(async (): Promise<boolean> => {
    if (Platform.OS === 'android') {
      const apiLevel = Platform.Version;

      if (typeof apiLevel === 'number' && apiLevel >= 31) {
        const results = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        ]);
        const scanGranted =
          results[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN] ===
          PermissionsAndroid.RESULTS.GRANTED;
        const connectGranted =
          results[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] ===
          PermissionsAndroid.RESULTS.GRANTED;
        return scanGranted && connectGranted;
      } else {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        );
        return result === PermissionsAndroid.RESULTS.GRANTED;
      }
    }
    return true;
  }, []);

  // ── Wait for Bluetooth to be powered on ────────────────────────────
  const waitForPoweredOn = useCallback(async (): Promise<boolean> => {
    const manager = managerRef.current;
    if (!manager) return false;

    try {
      const state = await manager.state();
      if (state === State.PoweredOn) return true;
    } catch {
      return false;
    }

    return new Promise((resolve) => {
      let subscription: Subscription | null = null;

      const timer = setTimeout(() => {
        if (subscription) subscription.remove();
        resolve(false);
      }, 5000);

      subscription = manager.onStateChange((newState) => {
        if (newState === State.PoweredOn) {
          clearTimeout(timer);
          if (subscription) subscription.remove();
          resolve(true);
        }
      }, true);
    });
  }, []);

  // ── Cleanup Monitor Subscription ───────────────────────────────────
  const stopMonitoring = useCallback(() => {
    if (monitorSubscriptionRef.current) {
      try {
        monitorSubscriptionRef.current.remove();
      } catch {
        // ignore
      }
      monitorSubscriptionRef.current = null;
    }
  }, []);

  // ── Connect to a specific discovered device ───────────────────────
  const connectToDevice = useCallback(
    async (deviceId: string) => {
      const manager = managerRef.current;
      if (!manager) return;

      // Stop scanning first
      manager.stopDeviceScan();
      setIsScanning(false);
      if (scanTimeoutRef.current) {
        clearTimeout(scanTimeoutRef.current);
        scanTimeoutRef.current = null;
      }

      setStatus('connecting');

      try {
        stopMonitoring();

        // Connect to device without invalid options
        const device = await manager.connectToDevice(deviceId);
        connectedDeviceRef.current = device;

        console.log('[BLE] Connected to', device.name || device.id);

        // Discover all services and characteristics
        await device.discoverAllServicesAndCharacteristics();

        // Request MTU 512 on Android for larger JSON packets
        if (Platform.OS === 'android') {
          try {
            await device.requestMTU(512);
          } catch {
            // Ignore MTU request errors
          }
        }

        // Monitor for disconnection
        device.onDisconnected((error, disconnectedDevice) => {
          console.log('[BLE] Device disconnected:', disconnectedDevice?.name || deviceId);
          connectedDeviceRef.current = null;
          stopMonitoring();
          setStatus('disconnected');
        });

        // Subscribe to status notifications
        const sub = device.monitorCharacteristicForService(
          BLE_SERVICE_UUID,
          BLE_STATUS_CHAR_UUID,
          (error: Error | null, characteristic: Characteristic | null) => {
            if (error) {
              console.warn('[BLE] Notification error:', error.message);
              return;
            }
            if (characteristic?.value) {
              const decoded = safeAtoB(characteristic.value);
              setLastMessage(decoded);
            }
          },
        );

        monitorSubscriptionRef.current = sub;
        setStatus('connected');
      } catch (err) {
        console.error('[BLE] Connection failed:', err);
        connectedDeviceRef.current = null;
        setStatus('error');
      }
    },
    [stopMonitoring],
  );

  // ── Scan for devices ───────────────────────────────────────────────
  const startScan = useCallback(async () => {
    const manager = managerRef.current;
    if (!manager) {
      console.log('[BLE] BLE not supported — cannot scan');
      setStatus('error');
      return;
    }

    const hasPermission = await requestPermissions();
    if (!hasPermission) {
      console.error('[BLE] Permissions not granted');
      setStatus('error');
      return;
    }

    const isPowered = await waitForPoweredOn();
    if (!isPowered) {
      console.error('[BLE] Bluetooth is not powered on');
      setStatus('error');
      return;
    }

    setDiscoveredDevices([]);
    setIsScanning(true);
    setStatus('connecting');

    // Scan all devices (null filter ensures discovery across OS variations)
    manager.startDeviceScan(
      null,
      { allowDuplicates: false },
      (error, device) => {
        if (error) {
          console.error('[BLE] Scan error:', error.message);
          setIsScanning(false);
          setStatus('error');
          return;
        }

        if (device) {
          const name = device.name || device.localName || '';
          const matchesTarget =
            name.includes('ESP32') ||
            name.includes('Robot') ||
            (device.serviceUUIDs && device.serviceUUIDs.includes(BLE_SERVICE_UUID));

          if (matchesTarget || name.length > 0) {
            setDiscoveredDevices((prev) => {
              if (prev.find((d) => d.id === device.id)) return prev;
              return [...prev, device];
            });

            // Auto connect if matching exact robot name
            if (name === 'ESP32-Robot-BLE') {
              connectToDevice(device.id);
            }
          }
        }
      },
    );

    // Auto-stop scan after timeout
    scanTimeoutRef.current = setTimeout(() => {
      manager.stopDeviceScan();
      setIsScanning(false);
      setStatus((prev) => (prev === 'connecting' ? 'disconnected' : prev));
    }, SCAN_TIMEOUT_MS);
  }, [requestPermissions, waitForPoweredOn, connectToDevice]);

  // ── Public connect (starts scan) ──────────────────────────────────
  const connect = useCallback(() => {
    startScan();
  }, [startScan]);

  // ── Disconnect ─────────────────────────────────────────────────────
  const disconnect = useCallback(async () => {
    const manager = managerRef.current;
    if (!manager) return;

    // Stop scanning if active
    manager.stopDeviceScan();
    setIsScanning(false);
    if (scanTimeoutRef.current) {
      clearTimeout(scanTimeoutRef.current);
      scanTimeoutRef.current = null;
    }

    stopMonitoring();

    // Disconnect device
    if (connectedDeviceRef.current) {
      try {
        await manager.cancelDeviceConnection(connectedDeviceRef.current.id);
      } catch {
        // Device might already be disconnected
      }
      connectedDeviceRef.current = null;
    }

    setStatus('disconnected');
    setDiscoveredDevices([]);
  }, [stopMonitoring]);

  // ── Send JSON command ──────────────────────────────────────────────
  const sendJSON = useCallback((obj: object) => {
    const device = connectedDeviceRef.current;
    if (!device) return;

    const jsonStr = JSON.stringify(obj);
    const base64 = safeBtoA(jsonStr);

    device
      .writeCharacteristicWithoutResponseForService(
        BLE_SERVICE_UUID,
        BLE_CMD_CHAR_UUID,
        base64,
      )
      .catch(() => {
        // Fallback to writeWithResponse
        return device.writeCharacteristicWithResponseForService(
          BLE_SERVICE_UUID,
          BLE_CMD_CHAR_UUID,
          base64,
        );
      })
      .catch((err: Error) => {
        console.error('[BLE] Write failed:', err.message);
      });
  }, []);

  // ── Cleanup on unmount ─────────────────────────────────────────────
  useEffect(() => {
    return () => {
      const manager = managerRef.current;
      if (!manager) return;

      manager.stopDeviceScan();

      if (scanTimeoutRef.current) {
        clearTimeout(scanTimeoutRef.current);
      }

      stopMonitoring();

      if (connectedDeviceRef.current) {
        manager
          .cancelDeviceConnection(connectedDeviceRef.current.id)
          .catch(() => {});
      }
    };
  }, [stopMonitoring]);

  return {
    status,
    connect,
    disconnect,
    sendJSON,
    lastMessage,
    isScanning,
    discoveredDevices,
    connectToDevice,
    isSupported,
  };
}

