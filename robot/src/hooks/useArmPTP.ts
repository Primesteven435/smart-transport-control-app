import { useCallback, useEffect, useRef, useState } from 'react';
import {
  anglesToCartesian,
  cartesianToAngles,
} from '@/utils/kinematics';

// Safe AsyncStorage Wrapper with memory fallback
let AsyncStorage: any = null;
try {
  AsyncStorage = require('@react-native-async-storage/async-storage').default;
} catch {
  // Use memory fallback if native storage is unavailable
}

const memoryStorage: Record<string, string> = {};

const safeStorage = {
  getItem: async (key: string): Promise<string | null> => {
    if (AsyncStorage) {
      try {
        return await AsyncStorage.getItem(key);
      } catch {
        /* fallback */
      }
    }
    return memoryStorage[key] || null;
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (AsyncStorage) {
      try {
        await AsyncStorage.setItem(key, value);
        return;
      } catch {
        /* fallback */
      }
    }
    memoryStorage[key] = value;
  },
};

export type GripperAction = 'open' | 'close' | 'none';

export interface PTPPoint {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  gripperAction: GripperAction;
  speed: number;
  delayMs: number;
  angles: number[];
}

export interface PTPProgram {
  id: string;
  name: string;
  createdAt: string;
  points: PTPPoint[];
}

const PTP_STORAGE_KEY = 'robot_ptp_programs';

function generateId(): string {
  return `ptp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// Predefined default program for Pick and Place sequence
const INITIAL_DEMO_PROGRAM: PTPProgram = {
  id: 'demo_pick_place',
  name: 'Pick & Place Sequence',
  createdAt: new Date().toISOString(),
  points: [
    {
      id: 'pt_1',
      name: 'Home Position',
      x: 0,
      y: 250,
      z: 140,
      gripperAction: 'open',
      speed: 70,
      delayMs: 500,
      angles: cartesianToAngles(0, 250, 140, 90, 45),
    },
    {
      id: 'pt_2',
      name: 'Pick Position',
      x: 100,
      y: 150,
      z: 30,
      gripperAction: 'close',
      speed: 50,
      delayMs: 800,
      angles: cartesianToAngles(100, 150, 30, 90, 180),
    },
    {
      id: 'pt_3',
      name: 'Lift Position',
      x: 100,
      y: 150,
      z: 120,
      gripperAction: 'none',
      speed: 60,
      delayMs: 400,
      angles: cartesianToAngles(100, 150, 120, 90, 180),
    },
    {
      id: 'pt_4',
      name: 'Drop Position',
      x: -100,
      y: 150,
      z: 120,
      gripperAction: 'none',
      speed: 60,
      delayMs: 400,
      angles: cartesianToAngles(-100, 150, 120, 90, 180),
    },
    {
      id: 'pt_5',
      name: 'Release Position',
      x: -100,
      y: 150,
      z: 30,
      gripperAction: 'open',
      speed: 50,
      delayMs: 800,
      angles: cartesianToAngles(-100, 150, 30, 90, 45),
    },
  ],
};

export type ExecutionState = 'idle' | 'running' | 'paused';

export function useArmPTP() {
  const [programs, setPrograms] = useState<PTPProgram[]>([]);
  const [activeProgramId, setActiveProgramId] = useState<string | null>(null);

  // Execution state
  const [executionState, setExecutionState] = useState<ExecutionState>('idle');
  const [currentExecutingIndex, setCurrentExecutingIndex] = useState(0);

  // Execution timer refs
  const isExecutingRef = useRef(false);
  const isPausedRef = useRef(false);
  const currentStepRef = useRef(0);
  const executionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load programs from storage on mount
  useEffect(() => {
    safeStorage.getItem(PTP_STORAGE_KEY).then((raw) => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setPrograms(parsed);
            setActiveProgramId(parsed[0].id);
            return;
          }
        } catch {
          /* ignore */
        }
      }
      // Set initial demo program if storage is empty
      setPrograms([INITIAL_DEMO_PROGRAM]);
      setActiveProgramId(INITIAL_DEMO_PROGRAM.id);
    });
  }, []);

  const persistPrograms = useCallback((list: PTPProgram[]) => {
    safeStorage.setItem(PTP_STORAGE_KEY, JSON.stringify(list)).catch(() => {});
  }, []);

  const activeProgram = programs.find((p) => p.id === activeProgramId) ?? null;

  // ── Program Management ─────────────────────────────────────────────────────

  const createProgram = useCallback(
    (name?: string) => {
      const newProg: PTPProgram = {
        id: generateId(),
        name: name?.trim() || `Program ${programs.length + 1}`,
        createdAt: new Date().toISOString(),
        points: [],
      };
      setPrograms((prev) => {
        const next = [newProg, ...prev];
        persistPrograms(next);
        return next;
      });
      setActiveProgramId(newProg.id);
    },
    [programs.length, persistPrograms],
  );

  const duplicateProgram = useCallback(
    (id: string) => {
      const prog = programs.find((p) => p.id === id);
      if (!prog) return;

      const dup: PTPProgram = {
        id: generateId(),
        name: `${prog.name} (Copy)`,
        createdAt: new Date().toISOString(),
        points: prog.points.map((pt) => ({ ...pt, id: generateId() })),
      };

      setPrograms((prev) => {
        const next = [dup, ...prev];
        persistPrograms(next);
        return next;
      });
      setActiveProgramId(dup.id);
    },
    [programs, persistPrograms],
  );

  const deleteProgram = useCallback(
    (id: string) => {
      setPrograms((prev) => {
        const next = prev.filter((p) => p.id !== id);
        persistPrograms(next);
        if (activeProgramId === id) {
          setActiveProgramId(next.length > 0 ? next[0].id : null);
        }
        return next;
      });
    },
    [activeProgramId, persistPrograms],
  );

  // ── Points Management ──────────────────────────────────────────────────────

  const addPointToActive = useCallback(
    (pointData: Partial<PTPPoint>, currentAngles: number[] = [90, 90, 90, 90, 45]) => {
      if (!activeProgramId) return;

      const x = pointData.x ?? 0;
      const y = pointData.y ?? 200;
      const z = pointData.z ?? 50;
      const gripperAction = pointData.gripperAction ?? 'none';

      let computedAngles = pointData.angles;
      if (!computedAngles) {
        let gripAngle = currentAngles[4] ?? 45;
        if (gripperAction === 'open') gripAngle = 45;
        if (gripperAction === 'close') gripAngle = 180;
        computedAngles = cartesianToAngles(x, y, z, currentAngles[3] ?? 90, gripAngle);
      }

      const newPoint: PTPPoint = {
        id: generateId(),
        name: pointData.name?.trim() || `Point ${activeProgram?.points.length ? activeProgram.points.length + 1 : 1}`,
        x,
        y,
        z,
        gripperAction,
        speed: pointData.speed ?? 70,
        delayMs: pointData.delayMs ?? 500,
        angles: computedAngles,
      };

      setPrograms((prev) => {
        const next = prev.map((prog) => {
          if (prog.id !== activeProgramId) return prog;
          return {
            ...prog,
            points: [...prog.points, newPoint],
          };
        });
        persistPrograms(next);
        return next;
      });
    },
    [activeProgramId, activeProgram, persistPrograms],
  );

  const captureCurrentPosition = useCallback(
    (
      name: string,
      currentAngles: number[],
      gripperAction: GripperAction = 'none',
      speed = 70,
      delayMs = 500,
    ) => {
      const cartesian = anglesToCartesian(currentAngles);
      addPointToActive(
        {
          name,
          x: cartesian.x,
          y: cartesian.y,
          z: cartesian.z,
          gripperAction,
          speed,
          delayMs,
          angles: currentAngles,
        },
        currentAngles,
      );
    },
    [addPointToActive],
  );

  const updatePointInActive = useCallback(
    (pointId: string, updatedData: Partial<PTPPoint>) => {
      if (!activeProgramId) return;

      setPrograms((prev) => {
        const next = prev.map((prog) => {
          if (prog.id !== activeProgramId) return prog;
          const updatedPoints = prog.points.map((pt) => {
            if (pt.id !== pointId) return pt;

            const newX = updatedData.x ?? pt.x;
            const newY = updatedData.y ?? pt.y;
            const newZ = updatedData.z ?? pt.z;
            const newGripperAction = updatedData.gripperAction ?? pt.gripperAction;

            let newAngles = updatedData.angles ?? pt.angles;
            if (
              updatedData.x !== undefined ||
              updatedData.y !== undefined ||
              updatedData.z !== undefined ||
              updatedData.gripperAction !== undefined
            ) {
              let gripAngle = pt.angles[4] ?? 45;
              if (newGripperAction === 'open') gripAngle = 45;
              if (newGripperAction === 'close') gripAngle = 180;
              newAngles = cartesianToAngles(
                newX,
                newY,
                newZ,
                pt.angles[3] ?? 90,
                gripAngle,
              );
            }

            return {
              ...pt,
              ...updatedData,
              x: newX,
              y: newY,
              z: newZ,
              gripperAction: newGripperAction,
              angles: newAngles,
            };
          });
          return { ...prog, points: updatedPoints };
        });
        persistPrograms(next);
        return next;
      });
    },
    [activeProgramId, persistPrograms],
  );

  const deletePointInActive = useCallback(
    (pointId: string) => {
      if (!activeProgramId) return;
      setPrograms((prev) => {
        const next = prev.map((prog) => {
          if (prog.id !== activeProgramId) return prog;
          return {
            ...prog,
            points: prog.points.filter((pt) => pt.id !== pointId),
          };
        });
        persistPrograms(next);
        return next;
      });
    },
    [activeProgramId, persistPrograms],
  );

  const duplicatePointInActive = useCallback(
    (pointId: string) => {
      if (!activeProgramId) return;
      setPrograms((prev) => {
        const next = prev.map((prog) => {
          if (prog.id !== activeProgramId) return prog;
          const idx = prog.points.findIndex((pt) => pt.id === pointId);
          if (idx < 0) return prog;
          const target = prog.points[idx];
          const dup: PTPPoint = {
            ...target,
            id: generateId(),
            name: `${target.name} (Copy)`,
          };
          const nextPoints = [...prog.points];
          nextPoints.splice(idx + 1, 0, dup);
          return { ...prog, points: nextPoints };
        });
        persistPrograms(next);
        return next;
      });
    },
    [activeProgramId, persistPrograms],
  );

  const reorderPointInActive = useCallback(
    (pointId: string, direction: 'up' | 'down') => {
      if (!activeProgramId) return;
      setPrograms((prev) => {
        const next = prev.map((prog) => {
          if (prog.id !== activeProgramId) return prog;
          const idx = prog.points.findIndex((pt) => pt.id === pointId);
          if (idx < 0) return prog;

          const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
          if (targetIdx < 0 || targetIdx >= prog.points.length) return prog;

          const nextPoints = [...prog.points];
          const [moved] = nextPoints.splice(idx, 1);
          nextPoints.splice(targetIdx, 0, moved);

          return { ...prog, points: nextPoints };
        });
        persistPrograms(next);
        return next;
      });
    },
    [activeProgramId, persistPrograms],
  );

  // ── Execution Engine ──────────────────────────────────────────────────────

  const stopExecution = useCallback(() => {
    isExecutingRef.current = false;
    isPausedRef.current = false;
    if (executionTimerRef.current) {
      clearTimeout(executionTimerRef.current);
      executionTimerRef.current = null;
    }
    setExecutionState('idle');
    setCurrentExecutingIndex(0);
    currentStepRef.current = 0;
  }, []);

  const pauseExecution = useCallback(() => {
    if (!isExecutingRef.current) return;
    isPausedRef.current = true;
    isExecutingRef.current = false;
    if (executionTimerRef.current) {
      clearTimeout(executionTimerRef.current);
      executionTimerRef.current = null;
    }
    setExecutionState('paused');
  }, []);

  const runStepLoop = useCallback(
    (
      sendJSON: (obj: object) => void,
      onAngleUpdate?: (angles: number[]) => void,
    ) => {
      if (!activeProgram || activeProgram.points.length === 0) {
        stopExecution();
        return;
      }

      const points = activeProgram.points;
      const index = currentStepRef.current;

      if (index >= points.length) {
        // Sequence completed successfully
        stopExecution();
        return;
      }

      if (isPausedRef.current || !isExecutingRef.current) {
        return;
      }

      const point = points[index];
      setCurrentExecutingIndex(index);

      // Compute target angles
      let targetAngles = [...point.angles];
      if (point.gripperAction === 'open') {
        targetAngles[4] = 45;
      } else if (point.gripperAction === 'close') {
        targetAngles[4] = 180;
      }

      // 1. Send servo speed
      sendJSON({ type: 'servo_speed', speed: point.speed });

      // 2. Send arm position
      sendJSON({ type: 'arm', angles: targetAngles });

      // Update local state preview
      if (onAngleUpdate) {
        onAngleUpdate(targetAngles);
      }

      // Estimate movement time based on speed & delay
      const stepDurationMs = Math.max(
        600,
        Math.round(2000 * ((101 - point.speed) / 100)) + point.delayMs,
      );

      // Schedule next point execution
      executionTimerRef.current = setTimeout(() => {
        if (isExecutingRef.current && !isPausedRef.current) {
          currentStepRef.current += 1;
          runStepLoop(sendJSON, onAngleUpdate);
        }
      }, stepDurationMs);
    },
    [activeProgram, stopExecution],
  );

  const startExecution = useCallback(
    (
      sendJSON: (obj: object) => void,
      onAngleUpdate?: (angles: number[]) => void,
    ) => {
      if (!activeProgram || activeProgram.points.length === 0) return;

      isExecutingRef.current = true;
      isPausedRef.current = false;
      currentStepRef.current = 0;
      setCurrentExecutingIndex(0);
      setExecutionState('running');

      runStepLoop(sendJSON, onAngleUpdate);
    },
    [activeProgram, runStepLoop],
  );

  const resumeExecution = useCallback(
    (
      sendJSON: (obj: object) => void,
      onAngleUpdate?: (angles: number[]) => void,
    ) => {
      if (!activeProgram || activeProgram.points.length === 0) return;

      isExecutingRef.current = true;
      isPausedRef.current = false;
      setExecutionState('running');

      runStepLoop(sendJSON, onAngleUpdate);
    },
    [activeProgram, runStepLoop],
  );

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (executionTimerRef.current) {
        clearTimeout(executionTimerRef.current);
      }
    };
  }, []);

  return {
    programs,
    activeProgramId,
    activeProgram,
    setActiveProgramId,
    createProgram,
    duplicateProgram,
    deleteProgram,

    // Points management
    addPointToActive,
    captureCurrentPosition,
    updatePointInActive,
    deletePointInActive,
    duplicatePointInActive,
    reorderPointInActive,

    // Execution
    executionState,
    currentExecutingIndex,
    startExecution,
    pauseExecution,
    resumeExecution,
    stopExecution,
  };
}
