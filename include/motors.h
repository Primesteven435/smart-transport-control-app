#ifndef MOTORS_H
#define MOTORS_H

#include <Arduino.h>
#include "config.h"

extern int globalDriveSpeedPct;

void initMotors();
void setMecanumTargets(int fl, int fr, int rl, int rr);
void setMecanumMovement(const char *direction, int speedPercent);
void updateMotorRamping();
void stopAllMotors();
bool isAnyMotorActive();

#endif