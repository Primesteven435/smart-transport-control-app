import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SharedClasses } from '@/constants/theme';

export type AutoState =
  | 'IDLE'
  | 'STARTING'
  | 'SEARCHING'
  | 'CONFIRMING'
  | 'OBJECT_DETECTED'
  | 'OBJECT_CONFIRMED'
  | 'PICKING'
  | 'LIFTING'
  | 'MOVING_TO_PLACE'
  | 'RELEASING'
  | 'RETURNING_HOME'
  | 'COMPLETE'
  | 'STOPPED'
  | 'ERROR';

export interface AutoStatus {
  state: AutoState;
  searchIndex: number;
  totalPositions: number;
  irDetected: boolean;
  place: number;
  confirmCount: number;
  confirmRequired: number;
  retry: number;
  maxRetries: number;
  cycles: number;
  error?: string;
}

interface SearchPosition {
  base: number;
  shoulder: number;
  elbow: number;
  wrist: number;
}

interface JointLimit {
  min: number;
  max: number;
}

interface LimitSet {
  base: JointLimit;
  shoulder: JointLimit;
  elbow: JointLimit;
  wrist: JointLimit;
}

interface AutoConfig {
  start: SearchPosition | null;
  end: SearchPosition | null;
  baseStep: number;
  shoulderStep: number;
  globalLimits: LimitSet;
  searchLimits: LimitSet;
  positions: SearchPosition[];
  places: Array<number[] | null>;
}

interface AutonomousPanelProps {
  sendJSON: (obj: object) => void;
  connected: boolean;
  currentAngles: number[];
  autoStatus: AutoStatus;
}

const STORAGE_KEY = '@robot_auto_search_config_v1';
const JOINTS: Array<keyof SearchPosition> = ['base', 'shoulder', 'elbow', 'wrist'];

const DEFAULT_CONFIG: AutoConfig = {
  start: { base: 60, shoulder: 65, elbow: 150, wrist: 90 },
  end: { base: 120, shoulder: 80, elbow: 150, wrist: 90 },
  baseStep: 15,
  shoulderStep: 5,
  globalLimits: {
    base: { min: 10, max: 150 },
    shoulder: { min: 10, max: 150 },
    elbow: { min: 10, max: 180 },
    wrist: { min: 0, max: 150 },
  },
  searchLimits: {
    base: { min: 60, max: 120 },
    shoulder: { min: 65, max: 80 },
    elbow: { min: 145, max: 160 },
    wrist: { min: 80, max: 100 },
  },
  positions: [],
  places: [null, null, null],
};

function currentToSearchPosition(angles: number[]): SearchPosition {
  return {
    base: Math.round(angles[0] ?? 90),
    shoulder: Math.round(angles[1] ?? 70),
    elbow: Math.round(angles[2] ?? 150),
    wrist: Math.round(angles[3] ?? 90),
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function numericText(value: number, fallback: number) {
  const parsed = parseInt(String(value), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function positionToArray(pos: SearchPosition, gripper = 45) {
  return [pos.base, pos.shoulder, pos.elbow, pos.wrist, gripper];
}

function generateSerpentinePositions(
  start: SearchPosition,
  end: SearchPosition,
  baseStep: number,
  shoulderStep: number,
): SearchPosition[] {
  const baseMin = Math.min(start.base, end.base);
  const baseMax = Math.max(start.base, end.base);
  const shoulderMin = Math.min(start.shoulder, end.shoulder);
  const shoulderMax = Math.max(start.shoulder, end.shoulder);
  const bStep = Math.max(1, Math.abs(baseStep));
  const sStep = Math.max(1, Math.abs(shoulderStep));

  const baseValues: number[] = [];
  const shoulderValues: number[] = [];
  for (let b = baseMin; b <= baseMax; b += bStep) baseValues.push(b);
  if (baseValues[baseValues.length - 1] !== baseMax) baseValues.push(baseMax);
  for (let s = shoulderMin; s <= shoulderMax; s += sStep) shoulderValues.push(s);
  if (shoulderValues[shoulderValues.length - 1] !== shoulderMax) shoulderValues.push(shoulderMax);

  const fixedElbow = clamp(start.elbow, Math.min(start.elbow, end.elbow), Math.max(start.elbow, end.elbow));
  const fixedWrist = clamp(start.wrist, Math.min(start.wrist, end.wrist), Math.max(start.wrist, end.wrist));

  return shoulderValues.flatMap((shoulder, row) => {
    const bases = row % 2 === 0 ? baseValues : [...baseValues].reverse();
    return bases.map((base) => ({
      base,
      shoulder,
      elbow: fixedElbow,
      wrist: fixedWrist,
    }));
  });
}

function validatePosition(pos: SearchPosition, globalLimits: LimitSet, searchLimits: LimitSet) {
  for (const joint of JOINTS) {
    const value = pos[joint];
    const global = globalLimits[joint];
    const search = searchLimits[joint];
    if (value < global.min || value > global.max) {
      return `${joint} ${value} is outside global limit ${global.min}-${global.max}`;
    }
    if (value < search.min || value > search.max) {
      return `${joint} ${value} is outside AUTO search limit ${search.min}-${search.max}`;
    }
  }
  return null;
}

function validateConfig(config: AutoConfig) {
  for (const joint of JOINTS) {
    const global = config.globalLimits[joint];
    const search = config.searchLimits[joint];
    if (global.min > global.max) return `${joint} global min is greater than max`;
    if (search.min > search.max) return `${joint} AUTO min is greater than max`;
    if (search.min < global.min || search.max > global.max) {
      return `${joint} AUTO limit must stay inside global limit`;
    }
  }

  if (config.positions.length === 0) return 'Generate or add at least one search position';

  for (let i = 0; i < config.positions.length; i++) {
    const error = validatePosition(config.positions[i], config.globalLimits, config.searchLimits);
    if (error) return `Position ${i + 1}: ${error}`;
  }

  return null;
}

function LimitEditor({
  title,
  limits,
  onChange,
}: {
  title: string;
  limits: LimitSet;
  onChange: (joint: keyof LimitSet, side: keyof JointLimit, value: number) => void;
}) {
  return (
    <View className="gap-sm">
      <Text className="text-[13px] font-bold text-textSecondary">{title}</Text>
      {JOINTS.map((joint) => (
        <View key={joint} className="flex-row items-center gap-sm">
          <Text className="w-[72px] text-xs font-bold text-textMuted capitalize">{joint}</Text>
          {(['min', 'max'] as const).map((side) => (
            <TextInput
              key={side}
              className="flex-1 bg-white/[0.05] border border-white/10 rounded-sm py-1 px-sm text-center text-sm font-mono text-textPrimary"
              keyboardType="numeric"
              value={String(limits[joint][side])}
              onChangeText={(raw) => onChange(joint, side, parseInt(raw, 10) || 0)}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

function PositionRow({
  index,
  position,
  onChange,
  onMove,
  onDelete,
}: {
  index: number;
  position: SearchPosition;
  onChange: (joint: keyof SearchPosition, value: number) => void;
  onMove: (direction: 'up' | 'down') => void;
  onDelete: () => void;
}) {
  return (
    <View className="bg-white/[0.03] border border-white/[0.07] rounded-md p-md gap-sm">
      <View className="flex-row items-center gap-sm">
        <Text className="flex-1 text-sm font-bold text-textPrimary">Position {index + 1}</Text>
        <Pressable onPress={() => onMove('up')} className="w-7 h-7 bg-white/[0.06] rounded-sm items-center justify-center">
          <Text className="text-xs text-textMuted">▲</Text>
        </Pressable>
        <Pressable onPress={() => onMove('down')} className="w-7 h-7 bg-white/[0.06] rounded-sm items-center justify-center">
          <Text className="text-xs text-textMuted">▼</Text>
        </Pressable>
        <Pressable onPress={onDelete} className="w-7 h-7 bg-dangerLight rounded-sm items-center justify-center">
          <Text className="text-xs text-danger">X</Text>
        </Pressable>
      </View>
      <View className="flex-row gap-xs">
        {JOINTS.map((joint) => (
          <View key={joint} className="flex-1 gap-1">
            <Text className="text-[10px] uppercase font-bold text-textDim">{joint.slice(0, 3)}</Text>
            <TextInput
              className="bg-white/[0.05] border border-white/10 rounded-sm py-1 px-xs text-center text-xs font-mono text-accent"
              keyboardType="numeric"
              value={String(position[joint])}
              onChangeText={(raw) => onChange(joint, parseInt(raw, 10) || 0)}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

function AutonomousPanel({
  sendJSON,
  connected,
  currentAngles,
  autoStatus,
}: AutonomousPanelProps) {
  const [config, setConfig] = useState<AutoConfig>(DEFAULT_CONFIG);
  const [selectedPlace, setSelectedPlace] = useState(1);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as AutoConfig;
        setConfig({ ...DEFAULT_CONFIG, ...parsed });
      })
      .catch(() => {});
  }, []);

  const generatedPositions = useMemo(() => {
    if (!config.start || !config.end) return [];
    return generateSerpentinePositions(config.start, config.end, config.baseStep, config.shoulderStep);
  }, [config.start, config.end, config.baseStep, config.shoulderStep]);

  const isRunning = !['IDLE', 'STOPPED', 'COMPLETE', 'ERROR'].includes(autoStatus.state);
  const activePositions = config.positions.length > 0 ? config.positions : generatedPositions;
  const selectedPlaceAngles = config.places[selectedPlace - 1];

  const persist = useCallback((next: AutoConfig) => {
    setConfig(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const patchConfig = useCallback((updater: (prev: AutoConfig) => AutoConfig) => {
    setConfig((prev) => {
      const next = updater(prev);
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const setLimit = useCallback((group: 'globalLimits' | 'searchLimits', joint: keyof LimitSet, side: keyof JointLimit, value: number) => {
    patchConfig((prev) => ({
      ...prev,
      [group]: {
        ...prev[group],
        [joint]: {
          ...prev[group][joint],
          [side]: value,
        },
      },
    }));
  }, [patchConfig]);

  const handlePreviewSearch = useCallback(() => {
    if (!config.start || !config.end) {
      setValidationError('Set search start and end positions first');
      return;
    }
    const next = { ...config, positions: generatedPositions };
    const error = validateConfig(next);
    setValidationError(error);
    if (!error) persist(next);
  }, [config, generatedPositions, persist]);

  const handleSaveAndSendConfig = useCallback(() => {
    const next = { ...config, positions: activePositions };
    const error = validateConfig(next);
    setValidationError(error);
    if (error) return;

    persist(next);
    if (connected) {
      sendJSON({
        type: 'auto_config',
        positions: next.positions,
        searchLimits: JOINTS.map((joint) => next.searchLimits[joint]),
        places: next.places.map((angles) => ({ angles: angles ?? [90, 90, 90, 90, 45] })),
        homeAngles: [90, 90, 90, 90, 45],
        liftAngles: [90, 90, 120, 90, 0],
      });
    }
  }, [activePositions, config, connected, persist, sendJSON]);

  const handleStartAuto = useCallback(() => {
    handleSaveAndSendConfig();
    if (connected && !validateConfig({ ...config, positions: activePositions })) {
      sendJSON({ type: 'auto_start', place: selectedPlace });
    }
  }, [activePositions, config, connected, handleSaveAndSendConfig, selectedPlace, sendJSON]);

  const handleStopAuto = useCallback(() => {
    if (connected) sendJSON({ type: 'auto_stop' });
  }, [connected, sendJSON]);

  const updatePosition = useCallback((index: number, joint: keyof SearchPosition, value: number) => {
    patchConfig((prev) => {
      const positions = [...(prev.positions.length > 0 ? prev.positions : generatedPositions)];
      positions[index] = { ...positions[index], [joint]: value };
      return { ...prev, positions };
    });
  }, [generatedPositions, patchConfig]);

  const movePosition = useCallback((index: number, direction: 'up' | 'down') => {
    patchConfig((prev) => {
      const positions = [...(prev.positions.length > 0 ? prev.positions : generatedPositions)];
      const target = direction === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= positions.length) return prev;
      const [moved] = positions.splice(index, 1);
      positions.splice(target, 0, moved);
      return { ...prev, positions };
    });
  }, [generatedPositions, patchConfig]);

  const deletePosition = useCallback((index: number) => {
    patchConfig((prev) => {
      const positions = [...(prev.positions.length > 0 ? prev.positions : generatedPositions)];
      positions.splice(index, 1);
      return { ...prev, positions };
    });
  }, [generatedPositions, patchConfig]);

  const addCurrentPosition = useCallback(() => {
    patchConfig((prev) => ({
      ...prev,
      positions: [...activePositions, currentToSearchPosition(currentAngles)],
    }));
  }, [activePositions, currentAngles, patchConfig]);

  const savePlace = useCallback((placeIndex: number) => {
    patchConfig((prev) => {
      const places = [...prev.places];
      places[placeIndex] = currentAngles.map((angle) => Math.round(angle));
      return { ...prev, places };
    });
  }, [currentAngles, patchConfig]);

  return (
    <View className={`${SharedClasses.card} gap-lg ${isRunning ? 'border-[#2ed573]/30' : ''}`}>
      <View className={SharedClasses.cardHeader}>
        <Text className="text-xl">AUTO</Text>
        <Text className={SharedClasses.cardTitle}>Auto Pick & Place</Text>
        <View className={`ml-auto border rounded-full py-xs px-md ${
          isRunning ? 'bg-[#2ed573]/15 border-[#2ed573]/35' : 'bg-bgSurfaceHover border-border'
        }`}>
          <Text className={`text-xs font-bold ${isRunning ? 'text-[#2ed573]' : 'text-textSecondary'}`}>
            {autoStatus.state}
          </Text>
        </View>
      </View>

      <View className="bg-white/[0.03] border border-white/[0.07] rounded-md p-md gap-sm">
        <View className="flex-row justify-between">
          <Text className="text-sm font-bold text-textMuted">AUTO STATUS</Text>
          <Text className="text-sm font-extrabold text-accent">{autoStatus.state}</Text>
        </View>
        <View className="flex-row justify-between">
          <Text className="text-sm font-bold text-textMuted">IR SENSOR</Text>
          <Text className={`text-sm font-extrabold ${autoStatus.irDetected ? 'text-[#2ed573]' : 'text-danger'}`}>
            {autoStatus.irDetected ? 'OBJECT DETECTED' : 'OBJECT NOT DETECTED'}
          </Text>
        </View>
        <View className="flex-row justify-between">
          <Text className="text-sm font-bold text-textMuted">SEARCH POSITION</Text>
          <Text className="text-sm font-mono text-textPrimary">
            {Math.min(autoStatus.searchIndex + 1, Math.max(autoStatus.totalPositions, 1))} / {autoStatus.totalPositions || activePositions.length}
          </Text>
        </View>
        <View className="flex-row justify-between">
          <Text className="text-sm font-bold text-textMuted">PLACE POSITION</Text>
          <Text className="text-sm font-mono text-textPrimary">Place {selectedPlace}</Text>
        </View>
        {autoStatus.state === 'CONFIRMING' && (
          <Text className="text-xs font-mono text-warning">
            Confirming {autoStatus.confirmCount}/{autoStatus.confirmRequired}
          </Text>
        )}
        {(validationError || autoStatus.error) && (
          <Text className="text-xs font-semibold text-danger">{validationError || autoStatus.error}</Text>
        )}
      </View>

      <View className="gap-sm">
        <Text className="text-[13px] font-bold text-textSecondary">Place Position</Text>
        <View className="flex-row gap-sm">
          {[1, 2, 3].map((place) => (
            <Pressable
              key={place}
              onPress={() => setSelectedPlace(place)}
              className={`flex-1 py-sm rounded-md items-center border ${
                selectedPlace === place ? 'bg-accent border-accent' : 'bg-white/[0.04] border-white/10'
              }`}
            >
              <Text className={`text-xs font-bold ${selectedPlace === place ? 'text-white' : 'text-textMuted'}`}>
                Place {place}
              </Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          onPress={() => savePlace(selectedPlace - 1)}
          className="py-sm rounded-md items-center bg-white/[0.05] border border-white/10 active:opacity-80"
        >
          <Text className="text-xs font-bold text-accent">
            Set Place {selectedPlace} From Current Arm {selectedPlaceAngles ? `(${selectedPlaceAngles.join(', ')})` : ''}
          </Text>
        </Pressable>
      </View>

      <View className="flex-row gap-md">
        <Pressable
          onPress={handleStartAuto}
          disabled={!connected || isRunning}
          className={`flex-1 py-md rounded-lg items-center bg-[#2ed573] active:opacity-80 ${
            (!connected || isRunning) ? SharedClasses.disabledOpacity : ''
          }`}
        >
          <Text className="text-base font-extrabold text-white">Start Auto</Text>
        </Pressable>
        <Pressable
          onPress={handleStopAuto}
          disabled={!connected}
          className={`flex-1 py-md rounded-lg items-center bg-dangerLight border border-dangerBorder active:opacity-80 ${
            !connected ? SharedClasses.disabledOpacity : ''
          }`}
        >
          <Text className="text-base font-extrabold text-danger">Stop Auto</Text>
        </Pressable>
      </View>

      <View className="gap-md bg-white/[0.02] border border-white/[0.05] rounded-md p-md">
        <Text className="text-[13px] font-bold text-textSecondary">Auto Search Area</Text>
        <View className="flex-row gap-sm">
          <Pressable
            onPress={() => patchConfig((prev) => ({ ...prev, start: currentToSearchPosition(currentAngles) }))}
            className="flex-1 py-sm bg-accent/15 border border-accent rounded-md items-center"
          >
            <Text className="text-xs font-bold text-accent">Set Search Start</Text>
          </Pressable>
          <Pressable
            onPress={() => patchConfig((prev) => ({ ...prev, end: currentToSearchPosition(currentAngles) }))}
            className="flex-1 py-sm bg-accent/15 border border-accent rounded-md items-center"
          >
            <Text className="text-xs font-bold text-accent">Set Search End</Text>
          </Pressable>
        </View>
        <Text className="text-xs font-mono text-textMuted">
          Start: {config.start ? positionToArray(config.start).slice(0, 4).join(', ') : 'unset'}
        </Text>
        <Text className="text-xs font-mono text-textMuted">
          End: {config.end ? positionToArray(config.end).slice(0, 4).join(', ') : 'unset'}
        </Text>

        <View className="flex-row gap-md">
          <View className="flex-1 gap-1">
            <Text className="text-xs font-bold text-textMuted">Base Step</Text>
            <TextInput
              className="bg-white/[0.05] border border-white/10 rounded-sm py-sm px-md text-sm font-mono text-textPrimary"
              keyboardType="numeric"
              value={String(config.baseStep)}
              onChangeText={(raw) => patchConfig((prev) => ({ ...prev, baseStep: numericText(parseInt(raw, 10), 10) }))}
            />
          </View>
          <View className="flex-1 gap-1">
            <Text className="text-xs font-bold text-textMuted">Shoulder Step</Text>
            <TextInput
              className="bg-white/[0.05] border border-white/10 rounded-sm py-sm px-md text-sm font-mono text-textPrimary"
              keyboardType="numeric"
              value={String(config.shoulderStep)}
              onChangeText={(raw) => patchConfig((prev) => ({ ...prev, shoulderStep: numericText(parseInt(raw, 10), 5) }))}
            />
          </View>
        </View>

        <LimitEditor
          title="Global Joint Safety Limits"
          limits={config.globalLimits}
          onChange={(joint, side, value) => setLimit('globalLimits', joint, side, value)}
        />
        <LimitEditor
          title="AUTO Search Limits"
          limits={config.searchLimits}
          onChange={(joint, side, value) => setLimit('searchLimits', joint, side, value)}
        />

        <View className="flex-row gap-md">
          <Pressable onPress={handlePreviewSearch} className="flex-1 py-sm bg-white/[0.05] border border-white/10 rounded-md items-center">
            <Text className="text-xs font-bold text-textSecondary">Preview Search</Text>
          </Pressable>
          <Pressable onPress={handleSaveAndSendConfig} className="flex-1 py-sm bg-accent rounded-md items-center">
            <Text className="text-xs font-bold text-white">Save Search Area</Text>
          </Pressable>
        </View>
        <Text className="text-xs font-mono text-textMuted">
          Generated Search Points: {generatedPositions.length} | Active: {activePositions.length}
        </Text>
      </View>

      <View className="gap-sm">
        <View className="flex-row items-center gap-sm">
          <Text className="flex-1 text-[13px] font-bold text-textSecondary">Search Position Editor</Text>
          <Pressable onPress={addCurrentPosition} className="py-xs px-md bg-[#2ed573]/15 border border-[#2ed573] rounded-sm">
            <Text className="text-xs font-bold text-[#2ed573]">Add Current</Text>
          </Pressable>
        </View>
        <ScrollView nestedScrollEnabled className="max-h-[360px]" contentContainerClassName="gap-sm">
          {activePositions.map((position, index) => (
            <PositionRow
              key={`${index}_${position.base}_${position.shoulder}_${position.elbow}_${position.wrist}`}
              index={index}
              position={position}
              onChange={(joint, value) => updatePosition(index, joint, value)}
              onMove={(direction) => movePosition(index, direction)}
              onDelete={() => deletePosition(index)}
            />
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

export default memo(AutonomousPanel);
