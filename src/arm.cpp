#include "arm.h"
#include <Wire.h>
#include <Adafruit_PWMServoDriver.h>

static Adafruit_PWMServoDriver pwm = Adafruit_PWMServoDriver(PCA9685_I2C_ADDRESS);

int currentAngles[NUM_JOINTS] = { SERVO_BASE_DEFAULT, SERVO_SHOULDER_DEFAULT, SERVO_ELBOW_DEFAULT, SERVO_WRIST_ROLL_DEFAULT, SERVO_GRIPPER_DEFAULT };
int targetAngles[NUM_JOINTS]  = { SERVO_BASE_DEFAULT, SERVO_SHOULDER_DEFAULT, SERVO_ELBOW_DEFAULT, SERVO_WRIST_ROLL_DEFAULT, SERVO_GRIPPER_DEFAULT };
int jointSpeed[NUM_JOINTS] = { SERVO_SPEED_DEFAULT, SERVO_SPEED_DEFAULT, SERVO_SPEED_DEFAULT, SERVO_SPEED_DEFAULT, SERVO_SPEED_DEFAULT };
bool jointMoving[NUM_JOINTS] = { false, false, false, false, false };
int jointDirection[NUM_JOINTS] = { 0, 0, 0, 0, 0 };

static bool jointInitialized[NUM_JOINTS] = { false, false, false, false, false };
static unsigned long lastStepTime[NUM_JOINTS] = { 0, 0, 0, 0, 0 };

int constrainJointAngle(uint8_t jointIndex, int angle) {
  if (jointIndex >= NUM_JOINTS) return 90;
  return constrain(angle, JOINT_MIN_ANGLES[jointIndex], JOINT_MAX_ANGLES[jointIndex]);
}

static int calculateStepDelay(int speedPercent) {
  speedPercent = constrain(speedPercent, 1, 100);
  return map(speedPercent, 1, 100, MAX_STEP_DELAY_MS, MIN_STEP_DELAY_MS);
}

static int getEasedDelayMs(uint8_t jointIndex) {
  int dist = abs(targetAngles[jointIndex] - currentAngles[jointIndex]);
  int baseDelay = calculateStepDelay(jointSpeed[jointIndex]);
  if (dist > 15) return baseDelay;
  if (dist > 5)  return baseDelay + 4;
  return baseDelay + 8;
}

static void writeChannelPulse(uint8_t channel, int angle) {
  angle = constrain(angle, 0, 180);
  int pulseUs = map(angle, 0, 180, SERVO_PULSE_MIN, SERVO_PULSE_MAX);
  pwm.writeMicroseconds(channel, pulseUs);
}

static void writeJointRaw(uint8_t jointIndex, int angle) {
  angle = constrainJointAngle(jointIndex, angle);
  if (jointInitialized[jointIndex] && currentAngles[jointIndex] == angle) return;

  switch (jointIndex) {
    case 0: writeChannelPulse(SERVO_BASE_CHANNEL, angle); break;
    case 1:
      writeChannelPulse(SERVO_SHOULDER_PRIMARY_CH, angle);
      writeChannelPulse(SERVO_SHOULDER_SECONDARY_CH, 180 - angle);
      break;
    case 2:
      writeChannelPulse(SERVO_ELBOW_PRIMARY_CH, angle);
      writeChannelPulse(SERVO_ELBOW_SECONDARY_CH, 180 - angle);
      break;
    case 3: writeChannelPulse(SERVO_WRIST_ROLL_CHANNEL, angle); break;
    case 4: writeChannelPulse(SERVO_GRIPPER_CHANNEL, angle); break;
    default: return;
  }
  currentAngles[jointIndex] = angle;
  jointInitialized[jointIndex] = true;
}

void writeJoint(uint8_t jointIndex, int targetAngle) {
  if (jointIndex >= NUM_JOINTS) return;
  targetAngles[jointIndex] = constrainJointAngle(jointIndex, targetAngle);
}

void setSpeedMatchedTarget(const int targets[NUM_JOINTS]) {
  int maxDist = 0;
  for (int i = 0; i < NUM_JOINTS; i++) {
    int safe = constrainJointAngle(i, targets[i]);
    int dist = abs(safe - currentAngles[i]);
    if (dist > maxDist) maxDist = dist;
  }
  for (int i = 0; i < NUM_JOINTS; i++) {
    int safe = constrainJointAngle(i, targets[i]);
    int dist = abs(safe - currentAngles[i]);
    jointSpeed[i] = (maxDist > 0 && dist > 0) ? max(5, (dist * 80) / maxDist) : 80;
    targetAngles[i] = safe;
  }
}

bool allJointsReached() {
  for (int i = 0; i < NUM_JOINTS; i++) {
    if (currentAngles[i] != targetAngles[i]) return false;
  }
  return true;
}

void stopAllJoints() {
  for (int i = 0; i < NUM_JOINTS; i++) {
    jointMoving[i] = false;
    jointDirection[i] = 0;
    targetAngles[i] = currentAngles[i];
  }
}

void stopJointHold(uint8_t jointIndex) {
  if (jointIndex >= NUM_JOINTS) return;
  jointMoving[jointIndex] = false;
  jointDirection[jointIndex] = 0;
  targetAngles[jointIndex] = currentAngles[jointIndex];
}

void initArm() {
  Wire.beginTransmission(PCA9685_I2C_ADDRESS);
  if (Wire.endTransmission() == 0) {
    Serial.println(F("[OK] PCA9685 Servo Driver found at I2C Address 0x40"));
  } else {
    Serial.println(F("[ERROR] PCA9685 NOT found at 0x40! Check wiring."));
  }

  pwm.begin();
  pwm.setOscillatorFrequency(25000000);
  pwm.setPWMFreq(SERVO_PWM_FREQ);
  delay(10);

  for (int i = 0; i < NUM_JOINTS; i++) {
    currentAngles[i] = constrainJointAngle(i, currentAngles[i]);
    targetAngles[i] = currentAngles[i];
    writeJointRaw(i, currentAngles[i]);
  }
  Serial.println(F("Servos initialized safely (Redundant I2C Write Protection Active)"));
}

void updateArmMotion() {
  unsigned long now = millis();
  for (int i = 0; i < NUM_JOINTS; i++) {
    if (jointMoving[i]) {
      int stepDelay = calculateStepDelay(jointSpeed[i]);
      if (now - lastStepTime[i] >= (unsigned long)stepDelay) {
        int nextAngle = currentAngles[i] + jointDirection[i];
        int safeAngle = constrainJointAngle(i, nextAngle);
        if (safeAngle != currentAngles[i]) {
          writeJointRaw(i, safeAngle);
          targetAngles[i] = safeAngle;
          lastStepTime[i] = now;
        } else {
          jointMoving[i] = false;
        }
      }
    } else if (currentAngles[i] != targetAngles[i]) {
      int stepDelay = getEasedDelayMs(i);
      if (now - lastStepTime[i] >= (unsigned long)stepDelay) {
        int dir = (targetAngles[i] > currentAngles[i]) ? 1 : -1;
        int nextAngle = currentAngles[i] + dir;
        writeJointRaw(i, nextAngle);
        lastStepTime[i] = now;
      }
    }
  }
}
