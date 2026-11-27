import { useCallback, useState } from 'react';
import { useWebSocket, WSStatus } from './useWebSocket';
import { useBluetooth, BLEStatus, GenericBTDevice } from './useBluetooth';

export type ConnectionType = 'wifi' | 'bluetooth';
export type ConnectionStatus = WSStatus | BLEStatus;

interface UseRobotConnectionReturn {
  status: ConnectionStatus;
  connectionType: ConnectionType;
  setConnectionType: (type: ConnectionType) => void;
  connect: (ipOrVoid?: string) => void;
  disconnect: () => void;
  sendJSON: (obj: object) => void;
  lastMessage: string | null;
  // Bluetooth-specific extras for device picker (BLE + HC-05 Classic BT)
  isScanning: boolean;
  discoveredDevices: GenericBTDevice[];
  connectToDevice: (deviceId: string) => void;
  isBLESupported: boolean;
}

export function useRobotConnection(): UseRobotConnectionReturn {
  const [connectionType, setConnectionTypeState] =
    useState<ConnectionType>('wifi');

  const ws = useWebSocket();
  const ble = useBluetooth();

  const wsConnect = ws.connect;
  const wsDisconnect = ws.disconnect;
  const wsSendJSON = ws.sendJSON;

  const bleConnect = ble.connect;
  const bleDisconnect = ble.disconnect;
  const bleSendJSON = ble.sendJSON;

  // When switching connection type, disconnect the current transport
  const setConnectionType = useCallback(
    (type: ConnectionType) => {
      if (type === connectionType) return;

      if (connectionType === 'wifi') {
        wsDisconnect();
      } else {
        bleDisconnect();
      }
      setConnectionTypeState(type);
    },
    [connectionType, wsDisconnect, bleDisconnect],
  );

  // Unified connect — for WiFi pass IP, for BLE no args needed (starts scan)
  const connect = useCallback(
    (ipOrVoid?: string) => {
      if (connectionType === 'wifi' && ipOrVoid) {
        wsConnect(ipOrVoid);
      } else if (connectionType === 'bluetooth') {
        bleConnect();
      }
    },
    [connectionType, wsConnect, bleConnect],
  );

  // Unified disconnect
  const disconnect = useCallback(() => {
    if (connectionType === 'wifi') {
      wsDisconnect();
    } else {
      bleDisconnect();
    }
  }, [connectionType, wsDisconnect, bleDisconnect]);

  // Unified sendJSON — sends via whichever transport is active
  const sendJSON = useCallback(
    (obj: object) => {
      if (connectionType === 'wifi') {
        wsSendJSON(obj);
      } else {
        bleSendJSON(obj);
      }
    },
    [connectionType, wsSendJSON, bleSendJSON],
  );

  // Select the active transport's state
  const isWifi = connectionType === 'wifi';
  const status = isWifi ? ws.status : ble.status;
  const lastMessage = isWifi ? ws.lastMessage : ble.lastMessage;

  return {
    status,
    connectionType,
    setConnectionType,
    connect,
    disconnect,
    sendJSON,
    lastMessage,
    isScanning: ble.isScanning,
    discoveredDevices: ble.discoveredDevices,
    connectToDevice: ble.connectToDevice,
    isBLESupported: ble.isSupported,
  };
}

