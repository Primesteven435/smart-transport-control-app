#ifndef AUTO_PICKPLACE_H
#define AUTO_PICKPLACE_H

#include <Arduino.h>
#include "config.h"

void initAutoPickPlace();
void startAuto(int requestedPlace); // 1, 2, or 3
void stopAuto();
void updateAutoStateMachine();      // call every loop()
bool isAutoActive();

#endif