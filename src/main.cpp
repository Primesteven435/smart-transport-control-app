#include <Arduino.h>
#include <Wire.h>
#include "config.h"
#include "arm.h"
#include "motors.h"
#include "network.h"
#include "comms.h"
#include "auto_pickplace.h"
#include "safety.h"

void setup() {
  Serial.begin(115200);

  Serial.println(F("=============================================="));
  Serial.println(F("  Pick & Place Robot — ESP32 Firmware (WiFi)  "));
  Serial.println(F("=============================================="));


  Serial.println();
  Serial.println("===== WIFI CONFIG =====");
  Serial.print("SSID: ");
  Serial.println(WIFI_SSID);
  Serial.print("Password: ");
  Serial.println(WIFI_PASS);
  Serial.println("=======================");
  Wire.setClock(100000);
  Serial.println(F(" I2C Bus Initialized"));

  initArm();
  initMotors();
  initAutoPickPlace();
  initNetwork();

  lastCommandTime = millis();
}

void loop() {
  webSocket.loop();
  checkWatchdog();
  updateMotorRamping();
  updateArmMotion();
  updateAutoStateMachine();
}