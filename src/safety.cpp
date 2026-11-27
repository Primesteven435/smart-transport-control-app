#include "safety.h"
#include <Arduino.h>
#include "config.h"
#include "arm.h"
#include "motors.h"
#include "auto_pickplace.h"
#include "comms.h"

void emergencyStop() {
  stopAllJoints();
  stopAllMotors();
  if (isAutoActive()) stopAuto();
  Serial.println(F("[EMERGENCY STOP] All joint motion & 4 DC motors halted immediately!"));
}

void checkWatchdog() {
  bool anyContinuousMoving = false;
  for (int i = 0; i < NUM_JOINTS; i++) {
    if (jointMoving[i]) anyContinuousMoving = true;
  }

  if ((isAnyMotorActive() || anyContinuousMoving) && (millis() - lastCommandTime > WATCHDOG_TIMEOUT_MS)) {
    Serial.println(F("[Watchdog] Timeout > 2s without command! Auto-stopping motors..."));
    emergencyStop();
  }
}