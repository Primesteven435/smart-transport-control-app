#ifndef NETWORK_H
#define NETWORK_H

#include <Arduino.h>
#include <WebSocketsServer.h>
#include "config.h"

extern WebSocketsServer webSocket;

void initNetwork();

#endif