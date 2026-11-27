import React, { useCallback, useEffect, useRef, useState, memo } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Colors, FontSize, Radii, SharedStyles, Spacing } from '@/constants/theme';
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

  return <Animated.View style={[styles.recDot, { opacity: anim }]} />;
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
    <View style={styles.routeRow}>
      <View style={styles.routeInfo}>
        <Text style={styles.routeName} numberOfLines={1}>
          {route.name}
        </Text>
        <Text style={styles.routeMeta}>
          {route.steps.length} steps · {formatDurationShort(route.durationMs)} · {createdDate}
        </Text>
      </View>
      <View style={styles.routeActions}>
        <Pressable
          onPress={onPlay}
          style={({ pressed }) => [
            styles.actionBtn,
            styles.playBtn,
            isPlaying && styles.playBtnActive,
            pressed && { opacity: 0.7 },
          ]}
          accessibilityLabel={`Play route ${route.name}`}
        >
          <Text style={[styles.actionBtnText, isPlaying && styles.playBtnActiveText]}>
            {isPlaying ? '⏸' : '▶'}
          </Text>
        </Pressable>
        <Pressable
          onPress={onDelete}
          style={({ pressed }) => [
            styles.actionBtn,
            styles.deleteBtn,
            pressed && { opacity: 0.7 },
          ]}
          accessibilityLabel={`Delete route ${route.name}`}
        >
          <Text style={styles.deleteText}>🗑</Text>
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
  }, [recorder.isRecording, recorder.isPlaying, sendJSON, recorder.wrapSendJSON, onRecordingStateChange]);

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
        <View style={styles.emptyBox}>
          <Text style={styles.emptyIcon}>📭</Text>
          <Text style={styles.emptyText}>No saved routes yet</Text>
          <Text style={styles.emptyHint}>
            Record your arm movements and drive commands, then save them for
            one-tap replay.
          </Text>
        </View>
      ) : (
        <View style={styles.routeList}>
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
        style={({ pressed }) => [
          styles.recordBtn,
          !connected && SharedStyles.disabledOpacity,
          pressed && { opacity: 0.8 },
        ]}
        accessibilityLabel="Start recording route"
      >
        <View style={styles.recDotSmall} />
        <Text style={styles.recordBtnText}>Start Recording</Text>
      </Pressable>
    </>
  );

  const renderRecordingState = () => (
    <View style={styles.recordingContent}>
      {/* Live counter */}
      <View style={styles.timerBox}>
        <RecDot />
        <Text style={styles.timerText}>
          {formatDuration(recorder.recordingElapsedMs)}
        </Text>
        <Text style={styles.stepCountText}>
          {recorder.stepCount} steps
        </Text>
      </View>

      <Text style={styles.recordingHint}>
        Move the arm sliders or drive the robot — all commands are being
        captured in real time.
      </Text>

      <Pressable
        onPress={handleStopRecording}
        style={({ pressed }) => [styles.stopRecordBtn, pressed && { opacity: 0.8 }]}
        accessibilityLabel="Stop recording and save"
      >
        <Text style={styles.stopRecordBtnText}>⏹  Stop & Save</Text>
      </Pressable>
    </View>
  );

  const renderSavingState = () => {
    const steps = recorder.recordedSteps;
    const durationMs = steps.length > 0 ? steps[steps.length - 1].relativeMs : 0;

    return (
      <View style={styles.savingContent}>
        <Text style={styles.savingLabel}>Route name</Text>
        <TextInput
          style={styles.nameInput}
          value={routeName}
          onChangeText={setRouteName}
          placeholder="e.g. Pick & Place #1"
          placeholderTextColor={Colors.textDim}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={handleSave}
          accessibilityLabel="Route name input"
        />

        <Text style={styles.savingMeta}>
          {steps.length} steps · {formatDurationShort(durationMs)}
        </Text>

        <View style={styles.savingBtnRow}>
          <Pressable
            onPress={handleSave}
            disabled={steps.length === 0}
            style={({ pressed }) => [
              styles.saveBtn,
              steps.length === 0 && SharedStyles.disabledOpacity,
              pressed && { opacity: 0.8 },
            ]}
            accessibilityLabel="Save route"
          >
            <Text style={styles.saveBtnText}>💾  Save Route</Text>
          </Pressable>

          <Pressable
            onPress={handleDiscard}
            style={({ pressed }) => [
              styles.discardBtn,
              pressed && { opacity: 0.8 },
            ]}
            accessibilityLabel="Discard recording"
          >
            <Text style={styles.discardBtnText}>Discard</Text>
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
      <View style={styles.playingContent}>
        <View style={styles.playingBanner}>
          <Text style={styles.playingIcon}>▶</Text>
          <Text style={styles.playingName} numberOfLines={1}>
            {route?.name ?? 'Playing…'}
          </Text>
        </View>

        {route && (
          <Text style={styles.playingMeta}>
            {route.steps.length} steps · {formatDurationShort(route.durationMs)}
          </Text>
        )}

        <Pressable
          onPress={handleStopPlayback}
          style={({ pressed }) => [
            styles.stopPlayBtn,
            pressed && { opacity: 0.8 },
          ]}
          accessibilityLabel="Stop playback"
        >
          <Text style={styles.stopPlayBtnText}>🛑  Stop Playback</Text>
        </Pressable>
      </View>
    );
  };

  // ── Header badge ────────────────────────────────────────────────────────────

  const renderBadge = () => {
    if (panelState === 'recording') {
      return (
        <View style={[styles.badge, styles.badgeRec]}>
          <RecDot />
          <Text style={[styles.badgeText, styles.badgeRecText]}>REC</Text>
        </View>
      );
    }
    if (panelState === 'playing') {
      return (
        <View style={[styles.badge, styles.badgePlay]}>
          <Text style={[styles.badgeText, styles.badgePlayText]}>▶ AUTO</Text>
        </View>
      );
    }
    return null;
  };

  return (
    <View
      style={[
        SharedStyles.card,
        styles.container,
        panelState === 'recording' && styles.containerRec,
        panelState === 'playing' && styles.containerPlay,
      ]}
    >
      {/* Header */}
      <View style={SharedStyles.cardHeader}>
        <Text style={styles.headerIcon}>🎬</Text>
        <Text style={SharedStyles.cardTitle}>Route Recorder</Text>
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

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    gap: Spacing.xl,
  },
  containerRec: {
    borderColor: 'rgba(255,71,87,0.35)',
  },
  containerPlay: {
    borderColor: 'rgba(108,99,255,0.35)',
  },

  headerIcon: {
    fontSize: FontSize.xl,
  },

  // Badge
  badge: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    borderRadius: Radii.full,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
  },
  badgeRec: {
    backgroundColor: 'rgba(255,71,87,0.12)',
    borderColor: 'rgba(255,71,87,0.3)',
  },
  badgePlay: {
    backgroundColor: Colors.accentLight,
    borderColor: 'rgba(108,99,255,0.35)',
  },
  badgeText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    letterSpacing: 1,
  },
  badgeRecText: {
    color: Colors.danger,
  },
  badgePlayText: {
    color: '#a78bfa',
  },

  // Pulsing dot
  recDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.danger,
  },
  recDotSmall: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: Colors.danger,
  },

  // ── Idle ──────────────────────────────────────────────────────────────────

  emptyBox: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    gap: Spacing.sm,
  },
  emptyIcon: {
    fontSize: FontSize.xxl + 8,
  },
  emptyText: {
    fontSize: FontSize.base,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  emptyHint: {
    fontSize: FontSize.md,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
  },

  routeList: {
    gap: Spacing.sm,
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    borderRadius: Radii.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  routeInfo: {
    flex: 1,
    gap: 3,
  },
  routeName: {
    fontSize: FontSize.base,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  routeMeta: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    fontFamily: 'monospace',
  },
  routeActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  actionBtn: {
    width: 36,
    height: 36,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  playBtn: {
    backgroundColor: Colors.accentLight,
    borderColor: 'rgba(108,99,255,0.35)',
  },
  playBtnActive: {
    backgroundColor: 'rgba(108,99,255,0.3)',
    borderColor: Colors.accent,
  },
  playBtnActiveText: {
    color: Colors.accent,
  },
  actionBtnText: {
    fontSize: FontSize.md + 1,
    color: '#a78bfa',
    fontWeight: '700',
  },
  deleteBtn: {
    backgroundColor: Colors.dangerLight,
    borderColor: Colors.dangerBorder,
  },
  deleteText: {
    fontSize: FontSize.md,
  },

  recordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.lg,
    backgroundColor: 'rgba(255,71,87,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,71,87,0.35)',
    borderRadius: Radii.lg,
  },
  recordBtnText: {
    fontSize: FontSize.base,
    fontWeight: '700',
    color: Colors.danger,
  },

  // ── Recording ──────────────────────────────────────────────────────────────

  recordingContent: {
    gap: Spacing.xl,
    alignItems: 'center',
  },
  timerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: 'rgba(255,71,87,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,71,87,0.2)',
    borderRadius: Radii.lg,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.xxl,
    alignSelf: 'stretch',
  },
  timerText: {
    flex: 1,
    fontSize: FontSize.xxl + 4,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: Colors.textPrimary,
    letterSpacing: 2,
  },
  stepCountText: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    fontFamily: 'monospace',
  },
  recordingHint: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  stopRecordBtn: {
    alignSelf: 'stretch',
    paddingVertical: Spacing.lg,
    backgroundColor: Colors.danger,
    borderRadius: Radii.lg,
    alignItems: 'center',
    shadowColor: Colors.danger,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 6,
  },
  stopRecordBtnText: {
    fontSize: FontSize.base,
    fontWeight: '700',
    color: Colors.white,
  },

  // ── Saving ─────────────────────────────────────────────────────────────────

  savingContent: {
    gap: Spacing.lg,
  },
  savingLabel: {
    fontSize: FontSize.md,
    fontWeight: '600',
    color: Colors.textMuted,
  },
  nameInput: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: Colors.borderLight,
    borderRadius: Radii.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    fontSize: FontSize.base + 1,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  savingMeta: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    fontFamily: 'monospace',
  },
  savingBtnRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
  saveBtn: {
    flex: 1,
    paddingVertical: Spacing.lg,
    backgroundColor: Colors.accent,
    borderRadius: Radii.lg,
    alignItems: 'center',
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 6,
  },
  saveBtnText: {
    fontSize: FontSize.base,
    fontWeight: '700',
    color: Colors.white,
  },
  discardBtn: {
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.xl,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: Radii.lg,
    alignItems: 'center',
  },
  discardBtnText: {
    fontSize: FontSize.base,
    fontWeight: '600',
    color: Colors.textMuted,
  },

  // ── Playing ────────────────────────────────────────────────────────────────

  playingContent: {
    gap: Spacing.xl,
    alignItems: 'center',
  },
  playingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    alignSelf: 'stretch',
    backgroundColor: Colors.accentLight,
    borderWidth: 1,
    borderColor: 'rgba(108,99,255,0.3)',
    borderRadius: Radii.lg,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.lg,
  },
  playingIcon: {
    fontSize: FontSize.lg,
    color: '#a78bfa',
  },
  playingName: {
    flex: 1,
    fontSize: FontSize.base + 1,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  playingMeta: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    fontFamily: 'monospace',
  },
  stopPlayBtn: {
    alignSelf: 'stretch',
    paddingVertical: Spacing.lg,
    backgroundColor: Colors.dangerLight,
    borderWidth: 1,
    borderColor: Colors.dangerBorder,
    borderRadius: Radii.lg,
    alignItems: 'center',
  },
  stopPlayBtnText: {
    fontSize: FontSize.base,
    fontWeight: '700',
    color: Colors.danger,
  },
});

