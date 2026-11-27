import React, { memo, useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SharedClasses } from '@/constants/theme';


// ─── Types ──────────────────────────────────────────────────────────────────

interface JointAngles {
  base: number;
  shoulder: number;
  elbow: number;
  wristRoll: number;
  gripper: number;
}

interface SavedPositions {
  pick: JointAngles | null;
  place: JointAngles | null;
}

interface PositionSaverPanelProps {
  /** Current live arm angles [base, shoulder, elbow, wristRoll, gripper] */
  currentAngles: number[];
  sendJSON: (obj: object) => void;
  connected: boolean;
  /** Called when angles are sent to robot, so the visualizer stays in sync */
  onAnglesChange: React.Dispatch<React.SetStateAction<number[]>>;
  onInteraction?: () => void;
}

// ─── Constants ──────────────────────────────────────────────────────────────

const STORAGE_KEY = '@robot_position_saver_v1';

const JOINT_LABELS = [
  { key: 'base' as const,      label: 'Base',       icon: '🔄', min: 0, max: 180 },
  { key: 'shoulder' as const,  label: 'Shoulder',   icon: '💪', min: 0, max: 180 },
  { key: 'elbow' as const,     label: 'Elbow',      icon: '🦾', min: 0, max: 180 },
  { key: 'wristRoll' as const, label: 'Wrist Roll', icon: '↩',  min: 0, max: 180 },
  { key: 'gripper' as const,   label: 'Gripper',    icon: '✊', min: 0, max: 180 },
];

const DEFAULT_ANGLES: JointAngles = {
  base: 90,
  shoulder: 90,
  elbow: 90,
  wristRoll: 90,
  gripper: 45,
};

function anglesToJointObj(arr: number[]): JointAngles {
  return {
    base:      typeof arr[0] === 'number' ? arr[0] : 90,
    shoulder:  typeof arr[1] === 'number' ? arr[1] : 90,
    elbow:     typeof arr[2] === 'number' ? arr[2] : 90,
    wristRoll: typeof arr[3] === 'number' ? arr[3] : 90,
    gripper:   typeof arr[4] === 'number' ? arr[4] : 45,
  };
}

function jointObjToArray(j: JointAngles): number[] {
  return [j.base, j.shoulder, j.elbow, j.wristRoll, j.gripper];
}

// ─── Component ──────────────────────────────────────────────────────────────

function PositionSaverPanel({
  currentAngles,
  sendJSON,
  connected,
  onAnglesChange,
  onInteraction,
}: PositionSaverPanelProps) {
  // Which tab is active for editing: 'pick' or 'place'
  const [activeTab, setActiveTab] = useState<'pick' | 'place'>('pick');

  // Form state (what's currently in the edit form)
  const [formAngles, setFormAngles] = useState<JointAngles>(DEFAULT_ANGLES);

  // Persisted saved positions
  const [saved, setSaved] = useState<SavedPositions>({ pick: null, place: null });

  // Track which card just received a "sent" confirmation flash
  const [sentFlash, setSentFlash] = useState<'pick' | 'place' | null>(null);

  // ── Load from AsyncStorage on mount ───────────────────────────────────────
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as SavedPositions;
        setSaved(parsed);
      })
      .catch(() => {
        // Silently ignore storage read failures
      });
  }, []);

  // ── Persist to AsyncStorage whenever saved changes ─────────────────────────
  const persistSaved = useCallback((next: SavedPositions) => {
    setSaved(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  // ── Notify parent of interaction ──────────────────────────────────────────
  const notify = useCallback(() => {
    onInteraction?.();
  }, [onInteraction]);

  // ── When tab changes, load its saved angles into form (or defaults) ────────
  const handleTabChange = useCallback(
    (tab: 'pick' | 'place') => {
      setActiveTab(tab);
      const existing = tab === 'pick' ? saved.pick : saved.place;
      setFormAngles(existing ?? DEFAULT_ANGLES);
    },
    [saved],
  );

  // ── Capture live arm position into form ───────────────────────────────────
  const handleCapture = useCallback(() => {
    notify();
    setFormAngles(anglesToJointObj(currentAngles));
  }, [currentAngles, notify]);

  // ── Update a single joint value in the form ───────────────────────────────
  const updateJoint = useCallback(
    (key: keyof JointAngles, raw: string) => {
      const val = parseInt(raw, 10);
      const clamped = isNaN(val) ? 0 : Math.min(180, Math.max(0, val));
      setFormAngles((prev) => ({ ...prev, [key]: clamped }));
    },
    [],
  );

  const stepJoint = useCallback(
    (key: keyof JointAngles, delta: number) => {
      notify();
      setFormAngles((prev) => ({
        ...prev,
        [key]: Math.min(180, Math.max(0, prev[key] + delta)),
      }));
    },
    [notify],
  );

  // ── Save the form angles to the active tab ────────────────────────────────
  const handleSave = useCallback(() => {
    notify();
    const next: SavedPositions = {
      ...saved,
      [activeTab]: { ...formAngles },
    };
    persistSaved(next);
  }, [notify, saved, activeTab, formAngles, persistSaved]);

  // ── Load a saved position back into the form for editing ──────────────────
  const handleEdit = useCallback(
    (pos: 'pick' | 'place') => {
      notify();
      setActiveTab(pos);
      const existing = pos === 'pick' ? saved.pick : saved.place;
      setFormAngles(existing ?? DEFAULT_ANGLES);
    },
    [notify, saved],
  );

  // ── Send saved position to robot ──────────────────────────────────────────
  const handleSend = useCallback(
    (pos: 'pick' | 'place') => {
      notify();
      const angles = pos === 'pick' ? saved.pick : saved.place;
      if (!angles) return;
      const arr = jointObjToArray(angles);
      onAnglesChange(arr);
      if (connected) {
        sendJSON({ type: 'arm', angles: arr });
      }
      // Flash confirmation
      setSentFlash(pos);
      setTimeout(() => setSentFlash(null), 1200);
    },
    [notify, saved, connected, sendJSON, onAnglesChange],
  );

  // ── Clear a saved position ────────────────────────────────────────────────
  const handleClear = useCallback(
    (pos: 'pick' | 'place') => {
      notify();
      persistSaved({ ...saved, [pos]: null });
    },
    [notify, saved, persistSaved],
  );

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <View className={`${SharedClasses.card} gap-lg`}>
      {/* Header */}
      <View className={SharedClasses.cardHeader}>
        <Text className="text-xl">📌</Text>
        <Text className={SharedClasses.cardTitle}>Position Saver</Text>
        <View className="ml-auto bg-warning/15 border border-warning rounded-full py-[2px] px-md">
          <Text className="text-xs font-extrabold text-warning tracking-wide">ANGLE MODE</Text>
        </View>
      </View>

      {/* ── Saved Positions Cards ── */}
      <View className="flex-row gap-md">
        {/* Pick */}
        <SavedCard
          label="Pick"
          emoji="🟢"
          position={saved.pick}
          flashing={sentFlash === 'pick'}
          connected={connected}
          onSend={() => handleSend('pick')}
          onEdit={() => handleEdit('pick')}
          onClear={() => handleClear('pick')}
        />
        {/* Place */}
        <SavedCard
          label="Place"
          emoji="🔴"
          position={saved.place}
          flashing={sentFlash === 'place'}
          connected={connected}
          onSend={() => handleSend('place')}
          onEdit={() => handleEdit('place')}
          onClear={() => handleClear('place')}
        />
      </View>

      {/* ── Edit Form ── */}
      <View className="bg-white/[0.02] border border-white/[0.05] rounded-md p-md gap-md">
        {/* Tab Switcher */}
        <View className="flex-row gap-sm bg-white/[0.04] rounded-md p-[3px]">
          <Pressable
            className={`flex-1 py-[6px] items-center rounded-sm ${
              activeTab === 'pick' ? 'bg-[#2ed573]/20' : ''
            }`}
            onPress={() => handleTabChange('pick')}
          >
            <Text className={`text-[11px] font-bold ${activeTab === 'pick' ? 'color-white' : 'color-textMuted'}`}>
              🟢 Pick Position
            </Text>
          </Pressable>
          <Pressable
            className={`flex-1 py-[6px] items-center rounded-sm ${
              activeTab === 'place' ? 'bg-danger/20' : ''
            }`}
            onPress={() => handleTabChange('place')}
          >
            <Text className={`text-[11px] font-bold ${activeTab === 'place' ? 'color-white' : 'color-textMuted'}`}>
              🔴 Place Position
            </Text>
          </Pressable>
        </View>

        {/* Capture Button */}
        <Pressable
          onPress={handleCapture}
          className="bg-accent/12 border border-accent rounded-md py-md items-center active:opacity-80"
        >
          <Text className="text-[11px] font-bold color-accent">
            📸 Capture Live Arm  ({currentAngles.map((a) => `${a}°`).join('  ')})
          </Text>
        </Pressable>

        {/* Joint Inputs */}
        <View className="gap-sm">
          {JOINT_LABELS.map((j) => (
            <View key={j.key} className="flex-row items-center gap-sm">
              <Text className="text-base w-[22px] text-center">{j.icon}</Text>
              <Text className="w-[76px] text-sm font-semibold color-textSecondary">{j.label}</Text>
              <View className="flex-1 flex-row items-center bg-white/[0.04] border border-white/[0.08] rounded-sm overflow-hidden">
                <Pressable
                  onPress={() => stepJoint(j.key, -5)}
                  className="px-sm py-[6px] bg-white/[0.06]"
                >
                  <Text className="text-xs font-mono font-bold color-textMuted">-5</Text>
                </Pressable>
                <TextInput
                  className="flex-1 text-center color-accent font-extrabold font-mono text-base py-xs"
                  keyboardType="numeric"
                  value={String(formAngles[j.key])}
                  onChangeText={(v) => updateJoint(j.key, v)}
                  selectTextOnFocus
                />
                <Pressable
                  onPress={() => stepJoint(j.key, 5)}
                  className="px-sm py-[6px] bg-white/[0.06]"
                >
                  <Text className="text-xs font-mono font-bold color-textMuted">+5</Text>
                </Pressable>
              </View>
              <Text className="text-sm color-textDim w-[14px]">°</Text>
            </View>
          ))}
        </View>

        {/* Save Button */}
        <Pressable
          onPress={handleSave}
          className={`py-md rounded-lg items-center shadow-md active:opacity-85 ${
            activeTab === 'place' ? 'bg-danger' : 'bg-[#2ed573]/85'
          }`}
        >
          <Text className="text-base font-extrabold color-white">
            💾 Save as {activeTab === 'pick' ? '🟢 Pick' : '🔴 Place'} Position
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

// ─── SavedCard Sub-component ─────────────────────────────────────────────────

interface SavedCardProps {
  label: string;
  emoji: string;
  position: JointAngles | null;
  flashing: boolean;
  connected: boolean;
  onSend: () => void;
  onEdit: () => void;
  onClear: () => void;
}

function SavedCard({
  label,
  emoji,
  position,
  flashing,
  connected,
  onSend,
  onEdit,
  onClear,
}: SavedCardProps) {
  const isEmpty = !position;
  const isPickCard = label === 'Pick';

  return (
    <View
      className={`flex-1 rounded-lg border p-md gap-sm ${
        isPickCard ? 'bg-[#2ed573]/5 border-[#2ed573]/25' : 'bg-danger/5 border-danger/25'
      } ${flashing ? 'border-accent bg-accent/10' : ''}`}
    >
      <View className="flex-row items-center gap-xs">
        <Text className="text-sm">{emoji}</Text>
        <Text className="flex-1 text-sm font-bold color-textPrimary">{label} Position</Text>
        {!isEmpty && (
          <Pressable onPress={onClear} className="px-xs" hitSlop={8}>
            <Text className="text-sm color-textDim font-bold">✕</Text>
          </Pressable>
        )}
      </View>

      {isEmpty ? (
        <Text className="text-xs color-textDim italic text-center py-sm">No position saved yet</Text>
      ) : (
        <View className="flex-row flex-wrap gap-[4px]">
          {JOINT_LABELS.map((j) => (
            <View key={j.key} className="flex-row items-center gap-[2px] bg-white/[0.06] rounded-sm py-[2px] px-xs">
              <Text className="text-[11px]">{j.icon}</Text>
              <Text className="text-xs font-mono font-bold color-accent">{position[j.key]}°</Text>
            </View>
          ))}
        </View>
      )}

      {/* Action buttons */}
      <View className="flex-row gap-xs mt-[2px]">
        <Pressable
          onPress={onSend}
          disabled={isEmpty || !connected}
          className={`flex-1 py-[6px] rounded-sm items-center justify-center ${
            isPickCard ? 'bg-[#2ed573]/20 border border-[#2ed573]' : 'bg-danger/20 border border-danger'
          } ${flashing ? 'bg-accent/30 border-accent' : ''} ${
            (isEmpty || !connected) ? SharedClasses.disabledOpacity : ''
          } active:opacity-75`}
        >
          <Text className="text-[11px] font-extrabold color-white">
            {flashing ? '✅ Sent!' : '▶ Send to Robot'}
          </Text>
        </Pressable>
        <Pressable
          onPress={onEdit}
          className="py-[6px] px-md bg-white/[0.06] rounded-sm border border-white/10 items-center justify-center active:opacity-70"
        >
          <Text className="text-[11px] color-textMuted font-semibold">✎ Edit</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default memo(PositionSaverPanel);
