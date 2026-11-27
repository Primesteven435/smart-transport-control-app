#include "comms.h"
#include <ArduinoJson.h>
#include "arm.h"
#include "motors.h"
#include "network.h"
#include "auto_pickplace.h"
#include "safety.h"

unsigned long lastCommandTime = 0;
static String serialBuffer = "";

void sendStatusBroadcast() {
  static unsigned long lastBroadcastTime = 0;
  unsigned long now = millis();
  if (now - lastBroadcastTime < 150) return;
  lastBroadcastTime = now;

  JsonDocument doc;
  doc["type"] = "status_update";
  doc["speed"] = jointSpeed[1];

  JsonArray anglesArr = doc["angles"].to<JsonArray>();
  for (int i = 0; i < NUM_JOINTS; i++) anglesArr.add(currentAngles[i]);

  String output;
  serializeJson(doc, output);
  webSocket.broadcastTXT(output);

}

void handleCommand(uint8_t *payload, size_t length) {
  if (length == 0 || length > MAX_SERIAL_BUFFER_SIZE) return;

  for (size_t i = 0; i < length; i++) {
    uint8_t b = payload[i];
    if (b < 0x20 && b != '\r' && b != '\n' && b != '\t') {
      Serial.println(F("[Corrupted Serial] Non-printable byte dropped"));
      return;
    }
  }

  size_t startIdx = 0;
  while (startIdx < length && isspace(payload[startIdx])) startIdx++;
  if (startIdx >= length || payload[startIdx] != '{') {
    Serial.println(F("[Corrupted Payload] Missing JSON '{' start byte"));
    return;
  }

  JsonDocument doc;
  DeserializationError error = deserializeJson(doc, payload + startIdx, length - startIdx);
  if (error) {
    Serial.print(F("[JSON Error] Deserialization failed: "));
    Serial.println(error.f_str());
    return;
  }

  lastCommandTime = millis();

  const char *type = doc["type"];
  if (type == nullptr) return;

  if (strcmp(type, "arm") == 0) {
    JsonArray angles = doc["angles"];
    if (angles.size() >= NUM_JOINTS) {
      for (int i = 0; i < NUM_JOINTS; i++) writeJoint(i, angles[i].as<int>());
      Serial.println(F("[CMD] Set All Arm Angles"));
      sendStatusBroadcast();
    }

  } else if (strcmp(type, "arm_joint") == 0) {
    int index = doc["index"] | -1;
    if (index >= 0 && index < NUM_JOINTS) {
      int angle = doc["angle"] | currentAngles[index];
      writeJoint((uint8_t)index, angle);
      Serial.print(F("[CMD] Joint #"));
      Serial.print(index);
      Serial.print(F(" -> "));
      Serial.print(targetAngles[index]);
      Serial.println(F(" deg"));
      sendStatusBroadcast();
    }

  } else if (strcmp(type, "servo_speed") == 0) {
    int speed = constrain((int)(doc["speed"] | SERVO_SPEED_DEFAULT), 1, 100);
    for (int i = 0; i < NUM_JOINTS; i++) jointSpeed[i] = speed;
    Serial.print(F("[CMD] Global Speed -> "));
    Serial.print(speed);
    Serial.println(F("%"));
    sendStatusBroadcast();

  } else if (strcmp(type, "joint_speed") == 0) {
    int index = doc["index"] | -1;
    int speed = doc["speed"] | SERVO_SPEED_DEFAULT;
    if (index >= 0 && index < NUM_JOINTS) {
      jointSpeed[index] = constrain(speed, 1, 100);
      sendStatusBroadcast();
    }

  } else if (strcmp(type, "joint_move") == 0) {
    int index = doc["index"] | -1;
    const char *direction = doc["direction"] | "positive";
    int speed = doc["speed"] | (index >= 0 ? jointSpeed[index] : SERVO_SPEED_DEFAULT);
    if (index >= 0 && index < NUM_JOINTS) {
      jointSpeed[index] = constrain(speed, 1, 100);
      jointMoving[index] = true;
      jointDirection[index] = (strcmp(direction, "positive") == 0) ? 1 : -1;
    }

  } else if (strcmp(type, "joint_stop") == 0) {
    int index = doc["index"] | -1;
    if (index >= 0 && index < NUM_JOINTS) {
      stopJointHold((uint8_t)index);
      sendStatusBroadcast();
    }

  } else if (strcmp(type, "arm_joint_step") == 0) {
    int index = doc["index"] | -1;
    int step = doc["step"] | 5;
    if (index >= 0 && index < NUM_JOINTS) {
      writeJoint((uint8_t)index, currentAngles[index] + step);
      sendStatusBroadcast();
    }

  } else if (strcmp(type, "movement") == 0) {
    const char *direction = doc["direction"] | "stop";
    int speed = doc["speed"] | globalDriveSpeedPct;
    globalDriveSpeedPct = constrain(speed, 0, 100);
    setMecanumMovement(direction, globalDriveSpeedPct);
    Serial.print(F("[CMD] Movement -> "));
    Serial.print(direction);
    Serial.print(F(" @ "));
    Serial.print(globalDriveSpeedPct);
    Serial.println(F("%"));

  } else if (strcmp(type, "speed") == 0) {
    globalDriveSpeedPct = constrain((int)(doc["value"] | 80), 0, 100);
    Serial.print(F("[CMD] Drive Speed -> "));
    Serial.print(globalDriveSpeedPct);
    Serial.println(F("%"));

  } else if (strcmp(type, "drive") == 0) {
    int fl = doc["fl"] | 0;
    int fr = doc["fr"] | 0;
    int rl = doc["rl"] | 0;
    int rr = doc["rr"] | 0;
    setMecanumTargets(fl, fr, rl, rr);

  } else if (strcmp(type, "emergency_stop") == 0) {
    emergencyStop();
    sendStatusBroadcast();

  } else if (strcmp(type, "auto_start") == 0) {
    int place = doc["place"] | 1;
    startAuto(place);

  } else if (strcmp(type, "auto_stop") == 0) {
    stopAuto();
  }
}

void webSocketEvent(uint8_t num, WStype_t type, uint8_t *payload, size_t length) {
  switch (type) {
    case WStype_DISCONNECTED:
      Serial.print(F("[WS] Client Disconnected #"));
      Serial.println(num);
      emergencyStop();
      break;
    case WStype_CONNECTED:
      Serial.print(F("[WS] Client Connected #"));
      Serial.println(num);
      sendStatusBroadcast();
      break;
    case WStype_TEXT:
      handleCommand(payload, length);
      break;
    default:
      break;
  }
}

