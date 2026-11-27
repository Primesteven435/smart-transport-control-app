#include "motors.h"

static int targetMotorSpeed[4]  = {0, 0, 0, 0}; // FL, RL, FR, RR
static int currentMotorSpeed[4] = {0, 0, 0, 0};
int globalDriveSpeedPct = 80;
static unsigned long lastMotorRampTime = 0;

static void setSingleHardwareMotor(uint8_t pinIn1, uint8_t pinIn2, uint8_t pwmCh, int speed) {
  speed = constrain(speed, -255, 255);
  if (speed > 0) { digitalWrite(pinIn1, HIGH); digitalWrite(pinIn2, LOW); }
  else if (speed < 0) { digitalWrite(pinIn1, LOW); digitalWrite(pinIn2, HIGH); }
  else { digitalWrite(pinIn1, LOW); digitalWrite(pinIn2, LOW); }
  ledcWrite(pwmCh, abs(speed));
}

void setMecanumTargets(int fl, int fr, int rl, int rr) {
  targetMotorSpeed[0] = constrain(fl, -255, 255);
  targetMotorSpeed[1] = constrain(rl, -255, 255);
  targetMotorSpeed[2] = constrain(fr, -255, 255);
  targetMotorSpeed[3] = constrain(rr, -255, 255);
}

void setMecanumMovement(const char *direction, int speedPercent) {
  speedPercent = constrain(speedPercent, 0, 100);
  int pwmVal = map(speedPercent, 0, 100, 0, 255);
  if (strcmp(direction, "forward") == 0) setMecanumTargets(pwmVal, pwmVal, pwmVal, pwmVal);
  else if (strcmp(direction, "backward") == 0) setMecanumTargets(-pwmVal, -pwmVal, -pwmVal, -pwmVal);
  else if (strcmp(direction, "left") == 0) setMecanumTargets(-pwmVal, pwmVal, pwmVal, -pwmVal);
  else if (strcmp(direction, "right") == 0) setMecanumTargets(pwmVal, -pwmVal, -pwmVal, pwmVal);
  else if (strcmp(direction, "rotate_left") == 0) setMecanumTargets(-pwmVal, pwmVal, -pwmVal, pwmVal);
  else if (strcmp(direction, "rotate_right") == 0) setMecanumTargets(pwmVal, -pwmVal, pwmVal, -pwmVal);
  else setMecanumTargets(0, 0, 0, 0);
}

void updateMotorRamping() {
  unsigned long now = millis();
  if (now - lastMotorRampTime < 10) return;
  lastMotorRampTime = now;

  uint8_t in1Pins[4] = { FL_MOTOR_IN1_PIN, RL_MOTOR_IN1_PIN, FR_MOTOR_IN1_PIN, RR_MOTOR_IN1_PIN };
  uint8_t in2Pins[4] = { FL_MOTOR_IN2_PIN, RL_MOTOR_IN2_PIN, FR_MOTOR_IN2_PIN, RR_MOTOR_IN2_PIN };
  uint8_t pwmChannels[4] = { MOTOR_PWM_CH_FL, MOTOR_PWM_CH_RL, MOTOR_PWM_CH_FR, MOTOR_PWM_CH_RR };

  for (int i = 0; i < 4; i++) {
    if (currentMotorSpeed[i] < targetMotorSpeed[i]) {
      currentMotorSpeed[i] += MOTOR_ACCEL_STEP;
      if (currentMotorSpeed[i] > targetMotorSpeed[i]) currentMotorSpeed[i] = targetMotorSpeed[i];
    } else if (currentMotorSpeed[i] > targetMotorSpeed[i]) {
      currentMotorSpeed[i] -= MOTOR_ACCEL_STEP;
      if (currentMotorSpeed[i] < targetMotorSpeed[i]) currentMotorSpeed[i] = targetMotorSpeed[i];
    }
    setSingleHardwareMotor(in1Pins[i], in2Pins[i], pwmChannels[i], currentMotorSpeed[i]);
  }
}

void stopAllMotors() {
  setMecanumTargets(0, 0, 0, 0);
  for (int i = 0; i < 4; i++) currentMotorSpeed[i] = 0;
}

bool isAnyMotorActive() {
  for (int i = 0; i < 4; i++) {
    if (targetMotorSpeed[i] != 0 || currentMotorSpeed[i] != 0) return true;
  }
  return false;
}

void initMotors() {
  pinMode(FL_MOTOR_IN1_PIN, OUTPUT);
  pinMode(FL_MOTOR_IN2_PIN, OUTPUT);
  pinMode(RL_MOTOR_IN1_PIN, OUTPUT);
  pinMode(RL_MOTOR_IN2_PIN, OUTPUT);
  pinMode(FR_MOTOR_IN1_PIN, OUTPUT);
  pinMode(FR_MOTOR_IN2_PIN, OUTPUT);
  pinMode(RR_MOTOR_IN1_PIN, OUTPUT);
  pinMode(RR_MOTOR_IN2_PIN, OUTPUT);

  ledcSetup(MOTOR_PWM_CH_FL, MOTOR_PWM_FREQ, MOTOR_PWM_RES);
  ledcAttachPin(FL_MOTOR_PWM_PIN, MOTOR_PWM_CH_FL);
  ledcSetup(MOTOR_PWM_CH_RL, MOTOR_PWM_FREQ, MOTOR_PWM_RES);
  ledcAttachPin(RL_MOTOR_PWM_PIN, MOTOR_PWM_CH_RL);
  ledcSetup(MOTOR_PWM_CH_FR, MOTOR_PWM_FREQ, MOTOR_PWM_RES);
  ledcAttachPin(FR_MOTOR_PWM_PIN, MOTOR_PWM_CH_FR);
  ledcSetup(MOTOR_PWM_CH_RR, MOTOR_PWM_FREQ, MOTOR_PWM_RES);
  ledcAttachPin(RR_MOTOR_PWM_PIN, MOTOR_PWM_CH_RR);

  stopAllMotors();
  Serial.println(F("4 DC Motor Drivers Initialized (Safe Stopped State)"));
}