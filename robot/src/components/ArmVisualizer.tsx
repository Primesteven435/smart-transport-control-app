import React, { memo } from 'react';
import { Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { SharedClasses } from '@/constants/theme';
import { anglesToCartesian } from '@/utils/kinematics';

interface ArmVisualizerProps {
  angles: number[]; // [base, shoulder, elbow, wristRoll, gripper]
}

const DEG = Math.PI / 180;

// Arm segment lengths (relative SVG units)
const L1 = 70; // shoulder
const L2 = 60; // elbow
const L3 = 35; // wrist
const L4 = 28; // gripper jaw half-length

const JOINT_NAMES = ['Base', 'Shoulder', 'Elbow', 'W.Roll', 'Gripper'];

function ArmVisualizer({ angles }: ArmVisualizerProps) {
  const baseAngle = angles[0] ?? 90;
  const shoulder = angles[1] ?? 90;
  const elbow = angles[2] ?? 90;
  const wristRoll = angles[3] ?? 90;
  const gripper = angles[4] ?? 45;

  // Convert angles to radians, adjusting orientation so 90° = straight up
  const a1 = -(shoulder - 90) * DEG;
  const a2 = (elbow - 90) * DEG;
  const a3 = 0; // Wrist roll is axial angle

  // Origin point (base mount)
  const ox = 120;
  const oy = 200;

  // Shoulder joint
  const s1x = ox;
  const s1y = oy;

  // Elbow joint
  const s2x = s1x + L1 * Math.sin(a1);
  const s2y = s1y - L1 * Math.cos(a1);

  const a1_2 = a1 + a2;
  // Wrist joint
  const s3x = s2x + L2 * Math.sin(a1_2);
  const s3y = s2y - L2 * Math.cos(a1_2);

  const a1_2_3 = a1_2 + a3;
  // End effector tip
  const s4x = s3x + L3 * Math.sin(a1_2_3);
  const s4y = s3y - L3 * Math.cos(a1_2_3);

  // Gripper open amount: 45° = open, 180° = closed
  const gripOpen = Math.max(0, (1 - gripper / 180) * L4 * 1.2);

  // Gripper perpendicular direction
  const perpX = Math.cos(a1_2_3);
  const perpY = Math.sin(a1_2_3);

  // Jaw endpoint calculations — each jaw starts from its own offset base
  const jawLen = L4;
  const tipDirX = Math.sin(a1_2_3);
  const tipDirY = -Math.cos(a1_2_3);

  const jaw1BaseX = s4x + perpX * gripOpen;
  const jaw1BaseY = s4y + perpY * gripOpen;
  const jaw2BaseX = s4x - perpX * gripOpen;
  const jaw2BaseY = s4y - perpY * gripOpen;

  const jaw1TipX = jaw1BaseX + tipDirX * jawLen;
  const jaw1TipY = jaw1BaseY + tipDirY * jawLen;
  const jaw2TipX = jaw2BaseX + tipDirX * jawLen;
  const jaw2TipY = jaw2BaseY + tipDirY * jawLen;

  const joints = [
    { x: s1x, y: s1y },
    { x: s2x, y: s2y },
    { x: s3x, y: s3y },
  ];

  return (
    <View className={`${SharedClasses.card} gap-lg`}>
      {/* Header */}
      <View className="flex-row items-center gap-sm">
        <Text className="text-[20px]">📐</Text>
        <Text className={SharedClasses.cardTitle}>Arm Visualizer</Text>
        <Text className="ml-auto text-[11px] text-textDim font-mono">Side View</Text>
      </View>

      {/* SVG */}
      <View className="rounded-lg bg-black/20 border border-white/[0.05] overflow-hidden">
        <Svg viewBox="0 0 240 230" style={{ width: '100%', height: 220 }}>
          <Defs>
            <LinearGradient id="segGrad1" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#6c63ff" />
              <Stop offset="100%" stopColor="#a78bfa" />
            </LinearGradient>
            <LinearGradient id="segGrad2" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#a78bfa" />
              <Stop offset="100%" stopColor="#c4b5fd" />
            </LinearGradient>
            <LinearGradient id="segGrad3" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#c4b5fd" />
              <Stop offset="100%" stopColor="#ddd6fe" />
            </LinearGradient>
          </Defs>

          {/* Ground plane */}
          <Line x1={20} y1={210} x2={220} y2={210} stroke="rgba(255,255,255,0.1)" strokeWidth={1} />

          {/* Base pedestal */}
          <Rect
            x={ox - 18} y={200} width={36} height={10} rx={4}
            fill="rgba(108,99,255,0.25)" stroke="rgba(108,99,255,0.5)" strokeWidth={1.5}
          />

          {/* Shoulder segment */}
          <Line x1={s1x} y1={s1y} x2={s2x} y2={s2y}
            stroke="url(#segGrad1)" strokeWidth={8} strokeLinecap="round"
          />

          {/* Elbow segment */}
          <Line x1={s2x} y1={s2y} x2={s3x} y2={s3y}
            stroke="url(#segGrad2)" strokeWidth={6} strokeLinecap="round"
          />

          {/* Wrist segment */}
          <Line x1={s3x} y1={s3y} x2={s4x} y2={s4y}
            stroke="url(#segGrad3)" strokeWidth={4} strokeLinecap="round"
          />

          {/* Gripper jaws */}
          <Line x1={jaw1BaseX} y1={jaw1BaseY} x2={jaw1TipX} y2={jaw1TipY}
            stroke="#2ed573" strokeWidth={3} strokeLinecap="round"
          />
          <Line x1={jaw2BaseX} y1={jaw2BaseY} x2={jaw2TipX} y2={jaw2TipY}
            stroke="#2ed573" strokeWidth={3} strokeLinecap="round"
          />

          {/* Joint circles */}
          {joints.map((pt, i) => (
            <Circle key={i} cx={pt.x} cy={pt.y} r={5}
              fill={`rgba(108,99,255,${0.9 - i * 0.15})`}
              stroke="rgba(255,255,255,0.4)" strokeWidth={1.5}
            />
          ))}
          <Circle cx={s4x} cy={s4y} r={4}
            fill="rgba(167,139,250,0.8)" stroke="rgba(255,255,255,0.4)" strokeWidth={1.5}
          />

          {/* Angle labels */}
          <SvgText x={s1x + 12} y={s1y - 8} fill="rgba(255,255,255,0.5)" fontSize={8} fontFamily="monospace">
            S:{shoulder}° (2x)
          </SvgText>
          <SvgText x={s2x + 8} y={s2y - 6} fill="rgba(255,255,255,0.5)" fontSize={8} fontFamily="monospace">
            E:{elbow}° (2x)
          </SvgText>
          <SvgText x={s3x + 6} y={s3y - 4} fill="rgba(255,255,255,0.5)" fontSize={8} fontFamily="monospace">
            R:{wristRoll}°
          </SvgText>

          {/* Base rotation indicator */}
          <SvgText x={ox} y={218} textAnchor="middle" fill="rgba(108,99,255,0.7)" fontSize={7.5} fontFamily="monospace">
            BASE {baseAngle}°
          </SvgText>
        </Svg>
      </View>

      {/* Angle & Cartesian grid */}
      <View className="bg-accent/10 border border-accent/25 rounded-md py-[6px] px-md items-center gap-[2px]">
        <Text className="text-xs font-bold text-textDim">🎯 Cartesian (X,Y,Z):</Text>
        <Text className="text-sm font-extrabold font-mono text-accent">
          X: {anglesToCartesian(angles).x} mm  ·  Y: {anglesToCartesian(angles).y} mm  ·  Z: {anglesToCartesian(angles).z} mm
        </Text>
      </View>

      <View className="flex-row flex-wrap gap-sm">
        {JOINT_NAMES.map((name, i) => (
          <View key={i} className="basis-[30%] grow items-center bg-bgSurface rounded-sm py-sm px-sm border border-white/[0.06]">
            <Text className="text-xs text-textDim font-semibold uppercase tracking-wider">{name}</Text>
            <Text className="text-base font-bold font-mono text-accent">{angles[i]}°</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export default memo(ArmVisualizer, (prev, next) => {
  if (prev.angles === next.angles) return true;
  if (!prev.angles || !next.angles || prev.angles.length !== next.angles.length) return false;
  return prev.angles.every((val, i) => val === next.angles[i]);
});

