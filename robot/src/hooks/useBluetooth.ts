import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, PermissionsAndroid } from 'react-native';
import { BleManager, Device, Characteristic, State, Subscription } from 'react-native-ble-plx';
import RNBluetoothClassic, { BluetoothDevice } from 'react-native-bluetooth-classic';

export type BLEStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

// BLE UUIDs — must match ESP32 firmware config.h
const BLE_SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
const BLE_CMD_CHAR_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
const BLE_STATUS_CHAR_UUID = 'd5875403-fa57-4e8c-9c2b-1c05f9269b35';

const SCAN_TIMEOUT_MS = 10000;
const MIN_WRITE_INTERVAL_MS = 50; // Max 20 writes/sec to prevent Bluetooth buffer overflow disconnects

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

export interface GenericBTDevice {
  id: string;
  name: string | null;
  rssi?: number | null;
  isClassic?: boolean;
}

interface UseBluetoothReturn {
  status: BLEStatus;
  connect: () => void;
  disconnect: () => void;
  sendJSON: (obj: object) => void;
  lastMessage: string | null;
  isScanning: boolean;
  discoveredDevices: GenericBTDevice[];
  connectToDevice: (deviceId: string) => void;
  isSupported: boolean;
}

let bleManagerInstance: BleManager | null = null;
let bleAvailable = false;

try {
  bleManagerInstance = new BleManager();
  bleAvailable = true;
} catch {
  console.log('[BLE] Native BLE module not available. Fallback to Classic BT.');
  bleAvailable = false;
}

export function useBluetooth(): UseBluetoothReturn {
  const [status, setStatus] = useState<BLEStatus>('disconnected');
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [discoveredDevices, setDiscoveredDevices] = useState<GenericBTDevice[]>([]);

  const managerRef = useRef<BleManager | null>(bleManagerInstance);
  const connectedDeviceRef = useRef<Device | null>(null);
  const connectedClassicDeviceRef = useRef<BluetoothDevice | null>(null);
  const scanTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const monitorSubscriptionRef = useRef<Subscription | null>(null);

  // Rate Limiting Write Buffer Refs
  const lastWriteTimeRef = useRef<number>(0);
  const pendingPayloadRef = useRef<object | null>(null);
  const flushTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isSupported = bleAvailable || true;

  // ── Request Bluetooth permissions (Android) ────────────────────────
  const requestPermissions = useCallback(async (): Promise<boolean> => {
    if (Platform.OS === 'android') {
      const apiLevel = Platform.Version;

      if (typeof apiLevel === 'number' && apiLevel >= 31) {
        const permissionsToRequest: (typeof PermissionsAndroid.PERMISSIONS)[keyof typeof PermissionsAndroid.PERMISSIONS][] = [
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        ];
        if (PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE) {
          permissionsToRequest.push(PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE);
        }
        const results = await PermissionsAndroid.requestMultiple(permissionsToRequest);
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
    if (!manager) return true;

    try {
      const state = await manager.state();
      if (state === State.PoweredOn) return true;
    } catch {
      return true;
    }

    return new Promise((resolve) => {
      let subscription: Subscription | null = null;

      const timer = setTimeout(() => {
        if (subscription) subscription.remove();
        resolve(true);
      }, 3000);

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

  // ── Connect to a specific discovered device (BLE or Classic HC-05) ─
  const connectToDevice = useCallback(
    async (deviceId: string) => {
      const manager = managerRef.current;
      if (manager) {
        try {
          manager.stopDeviceScan();
        } catch {}
      }
      setIsScanning(false);
      if (scanTimeoutRef.current) {
        clearTimeout(scanTimeoutRef.current);
        scanTimeoutRef.current = null;
      }

      setStatus('connecting');

      // Check if this device is an HC-05 / Classic Bluetooth device
      const targetDev = discoveredDevices.find((d) => d.id === deviceId);
      const isClassic = targetDev?.isClassic || targetDev?.name?.includes('HC-05') || targetDev?.name?.includes('HC-06') || targetDev?.name?.includes('BT-05');

      if (isClassic) {
        try {
          console.log('[BT Classic] Connecting to HC-05 / Serial Bluetooth:', deviceId);

          // Cancel active Bluetooth discovery to avoid RFCOMM socket drop on Android
          try {
            await RNBluetoothClassic.cancelDiscovery();
          } catch {}

          const classicDevice = await RNBluetoothClassic.connectToDevice(deviceId);
          connectedClassicDeviceRef.current = classicDevice;

          // Subscribe to incoming serial data from HC-05
          classicDevice.onDataReceived((data) => {
            if (data?.data) {
              setLastMessage(data.data);
            }
          });

          // Subscribe to device disconnection event for Classic BT
          if (typeof (classicDevice as any).onDisconnected === 'function') {
            (classicDevice as any).onDisconnected((event: any) => {
              console.log('[BT Classic] Device disconnected event:', deviceId, event);
              connectedClassicDeviceRef.current = null;
              setStatus('disconnected');
            });
          }

          setStatus('connected');
          console.log('[BT Classic] Successfully connected to HC-05!');
          return;
        } catch (err) {
          console.warn('[BT Classic] Connection failed, falling back to BLE scan:', err);
          connectedClassicDeviceRef.current = null;
          setStatus('error');
          return;
        }
      }

      // BLE Connection flow
      if (manager) {
        try {
          stopMonitoring();
          const device = await manager.connectToDevice(deviceId);
          connectedDeviceRef.current = device;
          console.log('[BLE] Connected to', device.name || device.id);

          await device.discoverAllServicesAndCharacteristics();

          if (Platform.OS === 'android') {
            try {
              await device.requestMTU(512);
            } catch {}
          }

          device.onDisconnected(() => {
            console.log('[BLE] Device disconnected:', deviceId);
            connectedDeviceRef.current = null;
            stopMonitoring();
            setStatus('disconnected');
          });

          const sub = device.monitorCharacteristicForService(
            BLE_SERVICE_UUID,
            BLE_STATUS_CHAR_UUID,
            (error: Error | null, characteristic: Characteristic | null) => {
              if (error) return;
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
      }
    },
    [discoveredDevices, stopMonitoring],
  );

  // ── Scan for devices (BLE + HC-05 Classic Bluetooth) ───────────────
  const startScan = useCallback(async () => {
    const hasPermission = await requestPermissions();
    if (!hasPermission) {
      console.error('[BT] Permissions not granted');
      setStatus('error');
      return;
    }

    await waitForPoweredOn();

    setDiscoveredDevices([]);
    setIsScanning(true);
    setStatus('connecting');

    // 1. Discover Classic Bluetooth Paired / Bonded Devices (e.g. HC-05 with Arduino Mega)
    try {
      const bonded = await RNBluetoothClassic.getBondedDevices();
      let autoConnectAddr: string | null = null;

      bonded.forEach((dev) => {
        const item: GenericBTDevice = {
          id: dev.address,
          name: dev.name || 'HC-05 Bluetooth',
          isClassic: true,
        };
        setDiscoveredDevices((prev) => {
          if (prev.find((d) => d.id === item.id)) return prev;
          return [...prev, item];
        });

        // Auto-connect if exact match HC-05 / HC-06
        if (dev.name === 'HC-05' || dev.name === 'HC-06' || dev.name === 'BT-05') {
          autoConnectAddr = dev.address;
        }
      });

      if (autoConnectAddr) {
        connectToDevice(autoConnectAddr);
        return;
      }

      // Start un-paired Bluetooth Classic discovery only if not auto-connecting
      RNBluetoothClassic.startDiscovery()
        .then((unbonded) => {
          unbonded.forEach((dev) => {
            const item: GenericBTDevice = {
              id: dev.address,
              name: dev.name || 'HC-05 Module',
              isClassic: true,
            };
            setDiscoveredDevices((prev) => {
              if (prev.find((d) => d.id === item.id)) return prev;
              return [...prev, item];
            });
          });
        })
        .catch(() => {});
    } catch (err) {
      console.warn('[BT Classic] Discovery error:', err);
    }

    // 2. Discover BLE Devices (ESP32 BLE)
    const manager = managerRef.current;
    if (manager) {
      manager.startDeviceScan(
        null,
        { allowDuplicates: false },
        (error, device) => {
          if (error) return;

          if (device) {
            const name = device.name || device.localName || '';
            const matchesTarget =
              name.includes('ESP32') ||
              name.includes('Robot') ||
              name.includes('HC-05') ||
              name.includes('BT-05') ||
              (device.serviceUUIDs && device.serviceUUIDs.includes(BLE_SERVICE_UUID));

            if (matchesTarget || name.length > 0) {
              const item: GenericBTDevice = {
                id: device.id,
                name: name || 'ESP32-Robot-BLE',
                rssi: device.rssi,
                isClassic: false,
              };

              setDiscoveredDevices((prev) => {
                if (prev.find((d) => d.id === item.id)) return prev;
                return [...prev, item];
              });

              if (name === 'ESP32-Robot-BLE') {
                connectToDevice(device.id);
              }
            }
          }
        },
      );
    }

    // Auto-stop scan after timeout
    scanTimeoutRef.current = setTimeout(() => {
      if (manager) {
        try {
          manager.stopDeviceScan();
        } catch {}
      }
      try {
        RNBluetoothClassic.cancelDiscovery();
      } catch {}
      setIsScanning(false);
      setStatus((prev) => (prev === 'connecting' ? 'disconnected' : prev));
    }, SCAN_TIMEOUT_MS);
  }, [requestPermissions, waitForPoweredOn, connectToDevice]);

  // ── Public connect ─────────────────────────────────────────────────
  const connect = useCallback(() => {
    startScan();
  }, [startScan]);

  // ── Disconnect ─────────────────────────────────────────────────────
  const disconnect = useCallback(async () => {
    const manager = managerRef.current;
    if (manager) {
      try {
        manager.stopDeviceScan();
      } catch {}
    }

    try {
      RNBluetoothClassic.cancelDiscovery();
    } catch {}

    setIsScanning(false);
    if (scanTimeoutRef.current) {
      clearTimeout(scanTimeoutRef.current);
      scanTimeoutRef.current = null;
    }
    if (flushTimeoutRef.current) {
      clearTimeout(flushTimeoutRef.current);
      flushTimeoutRef.current = null;
    }

    stopMonitoring();

    // Disconnect BLE
    if (connectedDeviceRef.current && manager) {
      try {
        await manager.cancelDeviceConnection(connectedDeviceRef.current.id);
      } catch {}
      connectedDeviceRef.current = null;
    }

    // Disconnect Classic Bluetooth (HC-05)
    if (connectedClassicDeviceRef.current) {
      try {
        await connectedClassicDeviceRef.current.disconnect();
      } catch {}
      connectedClassicDeviceRef.current = null;
    }

    setStatus('disconnected');
    setDiscoveredDevices([]);
  }, [stopMonitoring]);

  // ── Internal Raw Bluetooth Write (Safely Catching Errors) ──────────
  const executeWrite = useCallback((obj: object) => {
    const jsonStr = JSON.stringify(obj);

    // 1. Classic Bluetooth HC-05
    if (connectedClassicDeviceRef.current) {
      connectedClassicDeviceRef.current
        .write(jsonStr + '\n')
        .catch((err) => {
          console.warn('[BT Classic] Write warning (connection may be lost):', err);
          setStatus('disconnected');
          connectedClassicDeviceRef.current = null;
        });
      return;
    }

    // 2. ESP32 BLE
    const device = connectedDeviceRef.current;
    if (!device) return;

    const base64 = safeBtoA(jsonStr);
    device
      .writeCharacteristicWithoutResponseForService(
        BLE_SERVICE_UUID,
        BLE_CMD_CHAR_UUID,
        base64,
      )
      .catch(() => {
        return device.writeCharacteristicWithResponseForService(
          BLE_SERVICE_UUID,
          BLE_CMD_CHAR_UUID,
          base64,
        );
      })
      .catch((err: Error) => {
        console.warn('[BLE] Write warning:', err.message);
      });
  }, []);

  // ── Send JSON command with Rate Limiting to prevent disconnection crashes ─
  const sendJSON = useCallback(
    (obj: object) => {
      const now = Date.now();
      const elapsed = now - lastWriteTimeRef.current;

      // High-priority commands (Emergency Stop / Joint Stop / Reset) execute immediately
      const isHighPriority =
        (obj as any).type === 'emergency_stop' ||
        (obj as any).type === 'joint_stop' ||
        (obj as any).type === 'arm';

      if (isHighPriority || elapsed >= MIN_WRITE_INTERVAL_MS) {
        lastWriteTimeRef.current = now;
        pendingPayloadRef.current = null;
        if (flushTimeoutRef.current) {
          clearTimeout(flushTimeoutRef.current);
          flushTimeoutRef.current = null;
        }
        executeWrite(obj);
      } else {
        // Buffer latest rapid update (e.g. slider drag) and flush at next allowed window
        pendingPayloadRef.current = obj;
        if (!flushTimeoutRef.current) {
          flushTimeoutRef.current = setTimeout(() => {
            flushTimeoutRef.current = null;
            if (pendingPayloadRef.current) {
              lastWriteTimeRef.current = Date.now();
              const payloadToSend = pendingPayloadRef.current;
              pendingPayloadRef.current = null;
              executeWrite(payloadToSend);
            }
          }, MIN_WRITE_INTERVAL_MS - elapsed);
        }
      }
    },
    [executeWrite],
  );

  // ── Cleanup on unmount ─────────────────────────────────────────────
  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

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
