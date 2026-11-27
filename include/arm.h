#ifndef ARM_H
#define ARM_H

#include <Arduino.h>
#include "config.h"

extern int currentAngles[NUM_JOINTS];
extern int targetAngles[NUM_JOINTS];
extern int jointSpeed[NUM_JOINTS];
extern bool jointMoving[NUM_JOINTS];
extern int jointDirection[NUM_JOINTS];

void initArm();
int constrainJointAngle(uint8_t jointIndex, int angle);
void writeJoint(uint8_t jointIndex, int targetAngle);
void setSpeedMatchedTarget(const int targets[NUM_JOINTS]);
bool allJointsReached();
void stopAllJoints();
void stopJointHold(uint8_t jointIndex);
void updateArmMotion(); // call every loop()

#endif