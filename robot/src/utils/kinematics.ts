/**
 * Robot Arm Kinematics (Forward & Inverse) and Trajectory Interpolation
 * Designed for 5-DOF Pick & Place Robotic Arm
 */

// Link dimensions in mm
export const LINK_L1 = 100; // Upper arm (Shoulder -> Elbow)
export const LINK_L2 = 100; // Forearm (Elbow -> Wrist)
export const LINK_L3 = 50;  // Wrist -> Gripper tip
export const BASE_HEIGHT = 40; // Base height offset

export interface CartesianPoint {
  x: number;
  y: number;
  z: number;
}

export interface ArmJointAngles {
  base: number;
  shoulder: number;
  elbow: number;
  wristRoll: number;
  gripper: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

/**
 * Forward Kinematics (FK): Converts joint angles [base, shoulder, elbow, wristRoll, gripper]
 * into 3D Cartesian coordinates (X, Y, Z) in mm.
 */
export function anglesToCartesian(angles: number[]): CartesianPoint {
  const baseDeg = angles[0] ?? 90;
  const shoulderDeg = angles[1] ?? 90;
  const elbowDeg = angles[2] ?? 90;

  // Base angle in radians (0° = +X right, 90° = +Y forward, 180° = -X left)
  const baseRad = baseDeg * DEG_TO_RAD;

  // Shoulder angle from horizontal plane
  const theta1 = shoulderDeg * DEG_TO_RAD;

  // Elbow relative angle offset (90° servo = straight extension)
  const thetaElbowRel = (elbowDeg - 90) * DEG_TO_RAD;
  const theta2 = theta1 + thetaElbowRel;

  // Planar reach R in 2D (Base to Tip)
  const R =
    LINK_L1 * Math.cos(theta1) +
    LINK_L2 * Math.cos(theta2) +
    LINK_L3 * Math.cos(theta2);

  // Height Z in 3D
  const Z =
    BASE_HEIGHT +
    LINK_L1 * Math.sin(theta1) +
    LINK_L2 * Math.sin(theta2) +
    LINK_L3 * Math.sin(theta2);

  // 3D Cartesian X, Y
  const X = R * Math.cos(baseRad);
  const Y = R * Math.sin(baseRad);

  return {
    x: Math.round(X),
    y: Math.round(Y),
    z: Math.round(Z),
  };
}

/**
 * Inverse Kinematics (IK): Converts 3D Cartesian coordinates (X, Y, Z)
 * into target 5-DOF joint angles [base, shoulder, elbow, wristRoll, gripper].
 */
export function cartesianToAngles(
  x: number,
  y: number,
  z: number,
  currentWristRoll = 90,
  currentGripper = 45,
): number[] {
  // 1. Base Angle
  let baseDeg = 90;
  if (x === 0 && y === 0) {
    baseDeg = 90;
  } else {
    const baseRad = Math.atan2(y, x);
    baseDeg = Math.round(baseRad * RAD_TO_DEG);
    if (baseDeg < 0) baseDeg += 360;
  }
  baseDeg = clamp(baseDeg, 0, 180);

  // 2. Planar Reach & Height
  const R = Math.sqrt(x * x + y * y);
  const zRel = z - BASE_HEIGHT;

  // Target wrist position (subtracting end-effector link L3)
  const Rw = R - LINK_L3;
  const Zw = zRel;
  const D = Math.sqrt(Rw * Rw + Zw * Zw);

  // Clamp distance within physical reach of L1 & L2
  const minD = Math.abs(LINK_L1 - LINK_L2) + 1;
  const maxD = LINK_L1 + LINK_L2 - 1;
  const Dclamped = clamp(D, minD, maxD);

  // 3. Elbow Angle (Law of Cosines)
  const cosElbow =
    (LINK_L1 * LINK_L1 + LINK_L2 * LINK_L2 - Dclamped * Dclamped) /
    (2 * LINK_L1 * LINK_L2);
  const gamma = Math.acos(clamp(cosElbow, -1, 1));
  const elbowDeg = clamp(Math.round(180 - gamma * RAD_TO_DEG), 0, 180);

  // 4. Shoulder Angle
  const alpha = Math.atan2(Zw, Rw);
  const cosBeta =
    (LINK_L1 * LINK_L1 + Dclamped * Dclamped - LINK_L2 * LINK_L2) /
    (2 * LINK_L1 * Dclamped);
  const beta = Math.acos(clamp(cosBeta, -1, 1));
  const theta1 = alpha + beta;
  const shoulderDeg = clamp(Math.round(theta1 * RAD_TO_DEG), 0, 180);

  return [baseDeg, shoulderDeg, elbowDeg, currentWristRoll, currentGripper];
}

/**
 * Generate interpolated Cartesian trajectory steps between two 3D points
 */
export function interpolateCartesianPoints(
  start: CartesianPoint,
  end: CartesianPoint,
  stepsCount = 5,
): CartesianPoint[] {
  if (stepsCount <= 1) return [end];

  const points: CartesianPoint[] = [];
  for (let i = 1; i <= stepsCount; i++) {
    const t = i / stepsCount;
    points.push({
      x: Math.round(start.x + (end.x - start.x) * t),
      y: Math.round(start.y + (end.y - start.y) * t),
      z: Math.round(start.z + (end.z - start.z) * t),
    });
  }

  return points;
}
