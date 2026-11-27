#include "network.h"
#include <WiFi.h>
#include <esp_wifi.h>
#include "comms.h" // for webSocketEvent()

WebSocketsServer webSocket = WebSocketsServer(WEBSOCKET_PORT);

void initNetwork() {
  WiFi.persistent(false);
  WiFi.mode(WIFI_AP);
  delay(100);

  IPAddress apIP(192, 168, 4, 1);
  IPAddress gateway(192, 168, 4, 1);
  IPAddress subnet(255, 255, 255, 0);
  WiFi.softAPConfig(apIP, gateway, subnet);

  if (WiFi.softAP(WIFI_SSID, WIFI_PASS, 1, 0, 4)) {
    Serial.print(F("[Wi-Fi] Access Point Started! SSID: "));
    Serial.println(WIFI_SSID);
    Serial.print(F("   AP IP Address: "));
    Serial.println(WiFi.softAPIP());
  } else {
    Serial.println(F("[Wi-Fi ERROR] Failed to start Wi-Fi Access Point!"));
  }

  esp_wifi_set_ps(WIFI_PS_NONE);
  WiFi.setTxPower(WIFI_POWER_19_5dBm);

  webSocket.begin();
  webSocket.onEvent(webSocketEvent);

  Serial.println(F("ESP32 WiFi Access Point & WebSocket Server Started!"));
}