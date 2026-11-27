#include "auto_pickplace.h"
#include <ArduinoJson.h>
#include "arm.h"
#include "network.h"

enum AutoState {
  AUTO_IDLE, AUTO_MOVING_TO_SEARCH, AUTO_WAITING_FOR_OBJECT, AUTO_CONFIRMING,
  AUTO_PICKING, AUTO_LIFTING, AUTO_MOVING_TO_DROP, AUTO_RELEASING,
  AUTO_RETURNING_HOME, AUTO_COMPLETE, AUTO_STOPPED
};

static AutoState autoState = AUTO_IDLE;
static int autoConfirmCount = 0;
static int autoSelectedPlace = 0;
static unsigned long autoStateStartedAt = 0;
static unsigned long autoLastConfirmAt = 0;
static unsigned long autoLastStatusAt = 0;
static unsigned long autoSettleStartedAt = 0;
static bool autoSettling = false;
static bool autoTargetAssigned = false;

static int autoDropPoses[AUTO_NUM_PLACES][4] = {
  { AUTO_DROP1_BASE, AUTO_DROP1_SHOULDER, AUTO_DROP1_ELBOW, AUTO_DROP1_WRIST },
  { AUTO_DROP2_BASE, AUTO_DROP2_SHOULDER, AUTO_DROP2_ELBOW, AUTO_DROP2_WRIST },
  { AUTO_DROP3_BASE, AUTO_DROP3_SHOULDER, AUTO_DROP3_ELBOW, AUTO_DROP3_WRIST }
};

static const char *autoStateName(AutoState state) {
  switch (state) {
    case AUTO_IDLE: return "IDLE";
    case AUTO_MOVING_TO_SEARCH: return "MOVING_TO_SEARCH";
    case AUTO_WAITING_FOR_OBJECT: return "WAITING_FOR_OBJECT";
    case AUTO_CONFIRMING: return "CONFIRMING";
    case AUTO_PICKING: return "PICKING";
    case AUTO_LIFTING: return "LIFTING";
    case AUTO_MOVING_TO_DROP: return "MOVING_TO_DROP";
    case AUTO_RELEASING: return "RELEASING";
    case AUTO_RETURNING_HOME: return "RETURNING_HOME";
    case AUTO_COMPLETE: return "COMPLETE";
    case AUTO_STOPPED: return "STOPPED";
    default: return "UNKNOWN";
  }
}

static bool isObjectDetected() {
  return digitalRead(IR_SENSOR_PIN) == LOW;
}

static void enterAutoState(AutoState nextState);

static void broadcastAutoStatus(bool force = false) {
  unsigned long now = millis();
  if (!force && now - autoLastStatusAt < 250) return;
  autoLastStatusAt = now;

  JsonDocument doc;
  doc["type"] = "auto_status";
  doc["state"] = autoStateName(autoState);
  doc["irDetected"] = isObjectDetected();
  doc["confirmCount"] = autoConfirmCount;
  doc["place"] = autoSelectedPlace + 1;

  String output;
  serializeJson(doc, output);
  webSocket.broadcastTXT(output);
  
}

static void enterAutoState(AutoState nextState) {
  autoState = nextState;
  autoStateStartedAt = millis();
  autoTargetAssigned = false;
  autoSettling = false;
  Serial.print(F("[AUTO] State -> "));
  Serial.println(autoStateName(nextState));
  broadcastAutoStatus(true);
}

static bool settleThenContinue(unsigned long settleMs, AutoState nextState) {
  if (!allJointsReached()) return false;
  if (!autoSettling) {
    autoSettling = true;
    autoSettleStartedAt = millis();
    return false;
  }
  if (millis() - autoSettleStartedAt >= settleMs) {
    enterAutoState(nextState);
    return true;
  }
  return false;
}

void stopAuto() {
  autoConfirmCount = 0;
  autoTargetAssigned = false;
  autoSettling = false;
  enterAutoState(AUTO_STOPPED);
}

void startAuto(int requestedPlace) {
  if (autoState != AUTO_IDLE && autoState != AUTO_STOPPED && autoState != AUTO_COMPLETE) return;
  autoSelectedPlace = constrain(requestedPlace - 1, 0, AUTO_NUM_PLACES - 1);
  autoConfirmCount = 0;
  enterAutoState(AUTO_MOVING_TO_SEARCH);
}

bool isAutoActive() {
  return autoState != AUTO_IDLE && autoState != AUTO_STOPPED;
}

void updateAutoStateMachine() {
  if (autoState == AUTO_IDLE || autoState == AUTO_STOPPED) return;

  switch (autoState) {
    case AUTO_MOVING_TO_SEARCH: {
      if (!autoTargetAssigned) {
        int targets[NUM_JOINTS] = { AUTO_SEARCH_BASE, AUTO_SEARCH_SHOULDER, AUTO_SEARCH_ELBOW, AUTO_SEARCH_WRIST, GRIPPER_OPEN_ANGLE };
        setSpeedMatchedTarget(targets);
        autoTargetAssigned = true;
      }
      settleThenContinue(AUTO_PNP_ARM_SETTLE_MS, AUTO_WAITING_FOR_OBJECT);
      break;
    }
    case AUTO_WAITING_FOR_OBJECT: {
      broadcastAutoStatus();
      if (millis() - autoStateStartedAt > AUTO_SEARCH_TIMEOUT_MS) {
        Serial.println(F("[AUTO] No object detected — timed out, returning home"));
        enterAutoState(AUTO_RETURNING_HOME);
        break;
      }
      if (millis() - autoLastConfirmAt >= IR_CONFIRM_INTERVAL_MS) {
        autoLastConfirmAt = millis();
        if (isObjectDetected()) enterAutoState(AUTO_CONFIRMING);
      }
      break;
    }
    case AUTO_CONFIRMING: {
      broadcastAutoStatus();
      if (millis() - autoLastConfirmAt >= IR_CONFIRM_INTERVAL_MS) {
        autoLastConfirmAt = millis();
        if (isObjectDetected()) {
          autoConfirmCount++;
          if (autoConfirmCount >= IR_CONFIRM_COUNT) enterAutoState(AUTO_PICKING);
        } else {
          autoConfirmCount = 0;
          enterAutoState(AUTO_WAITING_FOR_OBJECT);
        }
      }
      break;
    }
    case AUTO_PICKING: {
      if (!autoTargetAssigned) {
        int targets[NUM_JOINTS] = { currentAngles[0], currentAngles[1], currentAngles[2], currentAngles[3], GRIPPER_CLOSE_ANGLE };
        setSpeedMatchedTarget(targets);
        autoTargetAssigned = true;
      }
      settleThenContinue(AUTO_PNP_GRIP_SETTLE_MS, AUTO_LIFTING);
      break;
    }
    case AUTO_LIFTING: {
      if (!autoTargetAssigned) {
        int targets[NUM_JOINTS] = { AUTO_SEARCH_BASE, AUTO_SEARCH_SHOULDER, AUTO_LIFT_ELBOW, AUTO_SEARCH_WRIST, GRIPPER_CLOSE_ANGLE };
        setSpeedMatchedTarget(targets);
        autoTargetAssigned = true;
      }
      settleThenContinue(AUTO_PNP_ARM_SETTLE_MS, AUTO_MOVING_TO_DROP);
      break;
    }
    case AUTO_MOVING_TO_DROP: {
      if (!autoTargetAssigned) {
        int targets[NUM_JOINTS] = {
          autoDropPoses[autoSelectedPlace][0], autoDropPoses[autoSelectedPlace][1],
          autoDropPoses[autoSelectedPlace][2], autoDropPoses[autoSelectedPlace][3],
          GRIPPER_CLOSE_ANGLE
        };
        setSpeedMatchedTarget(targets);
        autoTargetAssigned = true;
      }
      settleThenContinue(AUTO_PNP_ARM_SETTLE_MS, AUTO_RELEASING);
      break;
    }
    case AUTO_RELEASING: {
      if (!autoTargetAssigned) {
        int targets[NUM_JOINTS] = {
          autoDropPoses[autoSelectedPlace][0], autoDropPoses[autoSelectedPlace][1],
          autoDropPoses[autoSelectedPlace][2], autoDropPoses[autoSelectedPlace][3],
          GRIPPER_OPEN_ANGLE
        };
        setSpeedMatchedTarget(targets);
        autoTargetAssigned = true;
      }
      settleThenContinue(AUTO_PNP_GRIP_SETTLE_MS, AUTO_RETURNING_HOME);
      break;
    }
    case AUTO_RETURNING_HOME: {
      if (!autoTargetAssigned) {
        int targets[NUM_JOINTS] = { SERVO_BASE_DEFAULT, SERVO_SHOULDER_DEFAULT, SERVO_ELBOW_DEFAULT, SERVO_WRIST_ROLL_DEFAULT, GRIPPER_OPEN_ANGLE };
        setSpeedMatchedTarget(targets);
        autoTargetAssigned = true;
      }
      settleThenContinue(AUTO_PNP_ARM_SETTLE_MS, AUTO_COMPLETE);
      break;
    }
    case AUTO_COMPLETE: {
      broadcastAutoStatus(true);
      enterAutoState(AUTO_IDLE);
      break;
    }
    default: break;
  }
}

void initAutoPickPlace() {
  pinMode(IR_SENSOR_PIN, INPUT_PULLUP);
  Serial.print(F("IR Sensor initialized on GPIO "));
  Serial.print(IR_SENSOR_PIN);
  Serial.println(F(" (LOW = object detected)"));
}