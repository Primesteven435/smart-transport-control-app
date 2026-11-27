import React, { useCallback, useEffect, useRef, useState, memo } from 'react';
import {
  Animated,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Colors, SharedClasses } from '@/constants/theme';

import { SavedRoute, useRouteRecorder } from '@/hooks/useRouteRecorder';

// ─── Props ────────────────────────────────────────────────────────────────────

interface RouteRecorderPanelProps {
  sendJSON: (obj: object) => void;
  connected: boolean;
  /** Called whenever recording starts/stops so parent can swap sendJSON */
  onRecordingStateChange: (
    isRecording: boolean,
    isPlaying: boolean,
    wrappedSend: (obj: object) => void,
  ) => void;
}

// ─── Panel states ─────────────────────────────────────────────────────────────

type PanelState = 'idle' | 'recording' | 'saving' | 'playing';

// ─── Helper: format ms → "00:04.3" ───────────────────────────────────────────

function formatDuration(ms: number): string {
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = (totalSec % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${secs}`;
}

function formatDurationShort(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

// ─── Pulsing red dot ──────────────────────────────────────────────────────────

function RecDot() {
  const anim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 0.15, duration: 600, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 1, duration: 600, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);

  return <Animated.View className="w-2 h-2 rounded-full bg-danger" style={{ opacity: anim }} />;
}

// ─── Route row ────────────────────────────────────────────────────────────────

interface RouteRowProps {
  route: SavedRoute;
  isPlaying: boolean;
  onPlay: () => void;
  onDelete: () => void;
}

function RouteRow({ route, isPlaying, onPlay, onDelete }: RouteRowProps) {
  const createdDate = new Date(route.createdAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });

  return (
    <View className="flex-row items-center gap-md bg-white/[0.03] border border-white/[0.07] rounded-lg py-md px-lg">
      <View className="flex-1 gap-[3px]">
        <Text className="text-base font-bold text-textPrimary" numberOfLines={1}>
          {route.name}
        </Text>
        <Text className="text-sm text-textMuted font-mono">
          {route.steps.length} steps · {formatDurationShort(route.durationMs)} · {createdDate}
        </Text>
      </View>
      <View className="flex-row gap-sm">
        <Pressable
          onPress={onPlay}
          className={`w-9 h-9 rounded-md items-center justify-center border bg-accentLight border-accent/35 active:opacity-70 ${
            isPlaying ? 'bg-accent/30 border-accent' : ''
          }`}
          accessibilityLabel={`Play route ${route.name}`}
        >
          <Text className={`text-[14px] font-bold ${isPlaying ? 'text-accent' : 'text-[#a78bfa]'}`}>
            {isPlaying ? '⏸' : '▶'}
          </Text>
        </Pressable>
        <Pressable
          onPress={onDelete}
          className="w-9 h-9 rounded-md items-center justify-center border bg-dangerLight border-dangerBorder active:opacity-70"
          accessibilityLabel={`Delete route ${route.name}`}
        >
          <Text className="text-md">🗑</Text>
        </Pressable>
      </View>
    </View>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

function RouteRecorderPanel({
  sendJSON,
  connected,
  onRecordingStateChange,
}: RouteRecorderPanelProps) {
  const recorder = useRouteRecorder();
  const [panelState, setPanelState] = useState<PanelState>('idle');
  const [routeName, setRouteName] = useState('');

  // Keep parent informed whenever recording/playing state changes
  useEffect(() => {
    const wrapped = recorder.wrapSendJSON(sendJSON);
    onRecordingStateChange(recorder.isRecording, recorder.isPlaying, wrapped);
  }, [recorder, sendJSON, onRecordingStateChange]);


  // When playback finishes naturally, return to idle
  useEffect(() => {
    if (!recorder.isPlaying && panelState === 'playing') {
      setPanelState('idle');
    }
  }, [recorder.isPlaying, panelState]);

  // ── Actions ────────────────────────────────────────────────────────────────

  const handleStartRecording = useCallback(() => {
    recorder.startRecording();
    setPanelState('recording');
  }, [recorder]);

  const handleStopRecording = useCallback(() => {
    recorder.stopRecording();
    // Auto-suggest a name
    setRouteName(`Route ${recorder.savedRoutes.length + 1}`);
    setPanelState('saving');
  }, [recorder]);

  const handleSave = useCallback(() => {
    recorder.saveRoute(routeName);
    setPanelState('idle');
  }, [recorder, routeName]);

  const handleDiscard = useCallback(() => {
    recorder.discardRecording();
    setPanelState('idle');
  }, [recorder]);

  const handlePlay = useCallback(
    (route: SavedRoute) => {
      if (recorder.isPlaying && recorder.playingRouteId === route.id) {
        recorder.stopPlayback();
        setPanelState('idle');
      } else {
        recorder.playRoute(route, sendJSON);
        setPanelState('playing');
      }
    },
    [recorder, sendJSON],
  );

  const handleStopPlayback = useCallback(() => {
    recorder.stopPlayback();
    setPanelState('idle');
  }, [recorder]);

  // ── Render helpers ──────────────────────────────────────────────────────────

  const renderIdleState = () => (
    <>
      {/* Saved routes list */}
      {recorder.savedRoutes.length === 0 ? (
        <View className="items-center py-xl gap-sm">
          <Text className="text-[32px]">📭</Text>
          <Text className="text-base font-bold text-textSecondary">No saved routes yet</Text>
          <Text className="text-md text-textMuted text-center leading-5 max-w-[280px]">
            Record your arm movements and drive commands, then save them for
            one-tap replay.
          </Text>
        </View>
      ) : (
        <View className="gap-sm">
          {recorder.savedRoutes.map((route) => (
            <RouteRow
              key={route.id}
              route={route}
              isPlaying={
                recorder.isPlaying && recorder.playingRouteId === route.id
              }
              onPlay={() => handlePlay(route)}
              onDelete={() => recorder.deleteRoute(route.id)}
            />
          ))}
        </View>
      )}

      {/* Start recording button */}
      <Pressable
        onPress={handleStartRecording}
        disabled={!connected}
        className={`flex-row items-center justify-center gap-sm py-lg bg-danger/10 border border-danger/35 rounded-lg active:opacity-80 ${
          !connected ? SharedClasses.disabledOpacity : ''
        }`}
        accessibilityLabel="Start recording route"
      >
        <View className="w-[9px] h-[9px] rounded-full bg-danger" />
        <Text className="text-base font-bold text-danger">Start Recording</Text>
      </Pressable>
    </>
  );

  const renderRecordingState = () => (
    <View className="gap-xl items-center">
      {/* Live counter */}
      <View className="flex-row items-center gap-md bg-danger/6 border border-danger/20 rounded-lg py-lg px-xxl self-stretch">
        <RecDot />
        <Text className="flex-1 text-[28px] font-extrabold font-mono text-textPrimary tracking-widest">
          {formatDuration(recorder.recordingElapsedMs)}
        </Text>
        <Text className="text-sm text-textMuted font-mono">
          {recorder.stepCount} steps
        </Text>
      </View>

      <Text className="text-md text-textSecondary text-center leading-5">
        Move the arm sliders or drive the robot — all commands are being
        captured in real time.
      </Text>

      <Pressable
        onPress={handleStopRecording}
        className="self-stretch py-lg bg-danger rounded-lg items-center shadow-lg active:opacity-80"
        accessibilityLabel="Stop recording and save"
      >
        <Text className="text-base font-bold text-white">⏹  Stop & Save</Text>
      </Pressable>
    </View>
  );

  const renderSavingState = () => {
    const steps = recorder.recordedSteps;
    const durationMs = steps.length > 0 ? steps[steps.length - 1].relativeMs : 0;

    return (
      <View className="gap-lg">
        <Text className="text-md font-semibold text-textMuted">Route name</Text>
        <TextInput
          className="bg-white/[0.06] border border-borderLight rounded-lg py-md px-lg text-[15px] font-semibold text-textPrimary"
          value={routeName}
          onChangeText={setRouteName}
          placeholder="e.g. Pick & Place #1"
          placeholderTextColor={Colors.textDim}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={handleSave}
          accessibilityLabel="Route name input"
        />

        <Text className="text-sm text-textMuted font-mono">
          {steps.length} steps · {formatDurationShort(durationMs)}
        </Text>

        <View className="flex-row gap-md mt-sm">
          <Pressable
            onPress={handleSave}
            disabled={steps.length === 0}
            className={`flex-1 py-lg bg-accent rounded-lg items-center shadow-lg active:opacity-80 ${
              steps.length === 0 ? SharedClasses.disabledOpacity : ''
            }`}
            accessibilityLabel="Save route"
          >
            <Text className="text-base font-bold text-white">💾  Save Route</Text>
          </Pressable>

          <Pressable
            onPress={handleDiscard}
            className="py-lg px-xl bg-white/[0.05] border border-white/10 rounded-lg items-center active:opacity-80"
            accessibilityLabel="Discard recording"
          >
            <Text className="text-base font-semibold text-textMuted">Discard</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  const renderPlayingState = () => {
    const route = recorder.savedRoutes.find(
      (r) => r.id === recorder.playingRouteId,
    );

    return (
      <View className="gap-xl items-center">
        <View className="flex-row items-center gap-md self-stretch bg-accentLight border border-accent/30 rounded-lg py-lg px-lg">
          <Text className="text-lg text-[#a78bfa]">▶</Text>
          <Text className="flex-1 text-[15px] font-bold text-textPrimary" numberOfLines={1}>
            {route?.name ?? 'Playing…'}
          </Text>
        </View>

        {route && (
          <Text className="text-sm text-textMuted font-mono">
            {route.steps.length} steps · {formatDurationShort(route.durationMs)}
          </Text>
        )}

        <Pressable
          onPress={handleStopPlayback}
          className="self-stretch py-lg bg-dangerLight border border-dangerBorder rounded-lg items-center active:opacity-80"
          accessibilityLabel="Stop playback"
        >
          <Text className="text-base font-bold text-danger">🛑  Stop Playback</Text>
        </Pressable>
      </View>
    );
  };

  // ── Header badge ────────────────────────────────────────────────────────────

  const renderBadge = () => {
    if (panelState === 'recording') {
      return (
        <View className="ml-auto flex-row items-center gap-xs rounded-full py-xs px-md border bg-danger/12 border-danger/30">
          <RecDot />
          <Text className="text-xs font-bold tracking-widest text-danger">REC</Text>
        </View>
      );
    }
    if (panelState === 'playing') {
      return (
        <View className="ml-auto flex-row items-center gap-xs rounded-full py-xs px-md border bg-accentLight border-accent/35">
          <Text className="text-xs font-bold tracking-widest text-[#a78bfa]">▶ AUTO</Text>
        </View>
      );
    }
    return null;
  };

  return (
    <View
      className={`${SharedClasses.card} gap-xl ${
        panelState === 'recording' ? 'border-danger/35' : panelState === 'playing' ? 'border-accent/35' : ''
      }`}
    >
      {/* Header */}
      <View className={SharedClasses.cardHeader}>
        <Text className="text-xl">🎬</Text>
        <Text className={SharedClasses.cardTitle}>Route Recorder</Text>
        {renderBadge()}
      </View>

      {panelState === 'idle' && renderIdleState()}
      {panelState === 'recording' && renderRecordingState()}
      {panelState === 'saving' && renderSavingState()}
      {panelState === 'playing' && renderPlayingState()}
    </View>
  );
}

export default memo(RouteRecorderPanel);

