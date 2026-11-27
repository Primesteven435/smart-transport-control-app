import { useCallback, useEffect, useRef, useState } from 'react';

// ─── Safe AsyncStorage Wrapper with In-Memory Fallback ─────────────────────────
let AsyncStorage: any = null;
try {
  AsyncStorage = require('@react-native-async-storage/async-storage').default;
} catch (e) {
  console.log('[AsyncStorage] Native module not available. Using in-memory fallback.');
}

const memoryStorage: Record<string, string> = {};

const safeStorage = {
  getItem: async (key: string): Promise<string | null> => {
    if (AsyncStorage) {
      try {
        return await AsyncStorage.getItem(key);
      } catch (e) {
        console.warn('[AsyncStorage] getItem failed:', e);
      }
    }
    return memoryStorage[key] || null;
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (AsyncStorage) {
      try {
        await AsyncStorage.setItem(key, value);
        return;
      } catch (e) {
        console.warn('[AsyncStorage] setItem failed:', e);
      }
    }
    memoryStorage[key] = value;
  }
};

// ─── Types ───────────────────────────────────────────────────────────────────

export interface RouteStep {
  relativeMs: number; // ms since recording started
  command: object;    // the JSON payload that was sent
}

export interface SavedRoute {
  id: string;
  name: string;
  createdAt: string;  // ISO date string
  durationMs: number;
  steps: RouteStep[];
}

const STORAGE_KEY = 'robot_saved_routes';

// ─── Helper ──────────────────────────────────────────────────────────────────

function generateId() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useRouteRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playingRouteId, setPlayingRouteId] = useState<string | null>(null);
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>([]);
  const [recordedSteps, setRecordedSteps] = useState<RouteStep[]>([]);
  const [recordingElapsedMs, setRecordingElapsedMs] = useState(0);
  const [stepCount, setStepCount] = useState(0);

  // Refs for recording
  const recordStartRef = useRef<number | null>(null);
  const stepsBufferRef = useRef<RouteStep[]>([]);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Refs for playback (so we can abort)
  const playbackTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  // ── Load saved routes from AsyncStorage on mount ──────────────────────────
  useEffect(() => {
    safeStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          const parsed: SavedRoute[] = JSON.parse(raw);
          setSavedRoutes(parsed);
        }
      })
      .catch(() => {/* ignore */});
  }, []);

  // ── Persist to AsyncStorage whenever savedRoutes changes ─────────────────
  const persistRoutes = useCallback((routes: SavedRoute[]) => {
    safeStorage.setItem(STORAGE_KEY, JSON.stringify(routes)).catch(() => {/* ignore */});
  }, []);

  // ── Start recording ───────────────────────────────────────────────────────
  const startRecording = useCallback(() => {
    stepsBufferRef.current = [];
    setRecordedSteps([]);
    setStepCount(0);
    setRecordingElapsedMs(0);
    recordStartRef.current = Date.now();
    setIsRecording(true);

    // Update elapsed counter every 100ms
    elapsedTimerRef.current = setInterval(() => {
      if (recordStartRef.current !== null) {
        setRecordingElapsedMs(Date.now() - recordStartRef.current);
      }
    }, 100);
  }, []);

  // ── Stop recording (returns to save dialog) ───────────────────────────────
  const stopRecording = useCallback(() => {
    setIsRecording(false);
    if (elapsedTimerRef.current) {
      clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
    // Freeze the snapshot into state for the save dialog
    setRecordedSteps([...stepsBufferRef.current]);
  }, []);

  // ── Discard the last recording ────────────────────────────────────────────
  const discardRecording = useCallback(() => {
    stepsBufferRef.current = [];
    setRecordedSteps([]);
    setStepCount(0);
    setRecordingElapsedMs(0);
    recordStartRef.current = null;
  }, []);

  // ── Save the buffered route with a name ───────────────────────────────────
  const saveRoute = useCallback(
    (name: string) => {
      const steps = [...stepsBufferRef.current];
      if (steps.length === 0) return;

      const durationMs =
        steps.length > 0 ? steps[steps.length - 1].relativeMs : 0;

      const newRoute: SavedRoute = {
        id: generateId(),
        name: name.trim() || `Route ${Date.now()}`,
        createdAt: new Date().toISOString(),
        durationMs,
        steps,
      };

      setSavedRoutes((prev) => {
        const next = [newRoute, ...prev];
        persistRoutes(next);
        return next;
      });

      // Clear buffer
      stepsBufferRef.current = [];
      setRecordedSteps([]);
      setStepCount(0);
      setRecordingElapsedMs(0);
      recordStartRef.current = null;
    },
    [persistRoutes],
  );

  // ── Delete a saved route ──────────────────────────────────────────────────
  const deleteRoute = useCallback(
    (id: string) => {
      setSavedRoutes((prev) => {
        const next = prev.filter((r) => r.id !== id);
        persistRoutes(next);
        return next;
      });
    },
    [persistRoutes],
  );

  // ── Stop playback ─────────────────────────────────────────────────────────
  const stopPlayback = useCallback(() => {
    playbackTimersRef.current.forEach(clearTimeout);
    playbackTimersRef.current = [];
    setIsPlaying(false);
    setPlayingRouteId(null);
  }, []);

  // ── Play a saved route ────────────────────────────────────────────────────
  const playRoute = useCallback(
    (route: SavedRoute, sendJSON: (obj: object) => void) => {
      if (isPlaying) stopPlayback();

      setIsPlaying(true);
      setPlayingRouteId(route.id);

      const timers: ReturnType<typeof setTimeout>[] = [];

      route.steps.forEach((step) => {
        const t = setTimeout(() => {
          sendJSON(step.command);
        }, step.relativeMs);
        timers.push(t);
      });

      // Auto-finish after last step
      const finishTimer = setTimeout(() => {
        setIsPlaying(false);
        setPlayingRouteId(null);
      }, (route.durationMs || 0) + 200);
      timers.push(finishTimer);

      playbackTimersRef.current = timers;
    },
    [isPlaying, stopPlayback],
  );

  // ── Wrapped sendJSON — intercepts while recording ─────────────────────────
  const wrapSendJSON = useCallback(
    (originalSendJSON: (obj: object) => void) => {
      return (cmd: object) => {
        // Always forward the command to the robot
        originalSendJSON(cmd);

        // If recording, capture it with a relative timestamp
        if (recordStartRef.current !== null) {
          const relativeMs = Date.now() - recordStartRef.current;
          stepsBufferRef.current.push({ relativeMs, command: cmd });
          setStepCount(stepsBufferRef.current.length);
        }
      };
    },
    [],
  );

  // ── Clean up timers on unmount ────────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
      playbackTimersRef.current.forEach(clearTimeout);
    };
  }, []);

  return {
    // Recording state
    isRecording,
    recordedSteps,
    recordingElapsedMs,
    stepCount,

    // Playback state
    isPlaying,
    playingRouteId,

    // Saved routes
    savedRoutes,

    // Actions
    startRecording,
    stopRecording,
    discardRecording,
    saveRoute,
    deleteRoute,
    playRoute,
    stopPlayback,
    wrapSendJSON,
  };
}

