#ifndef COMMS_H
#define COMMS_H

#include <Arduino.h>
#include <WebSocketsServer.h>
#include "config.h"

extern unsigned long lastCommandTime;

void handleCommand(uint8_t *payload, size_t length);
void sendStatusBroadcast();
void webSocketEvent(uint8_t num, WStype_t type, uint8_t *payload, size_t length);


#endif