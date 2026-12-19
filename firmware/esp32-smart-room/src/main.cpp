#include <Arduino.h>
#include <ArduinoJson.h>
#include <PubSubClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <DHT.h>
#include <time.h>

// Replace these defaults only in local/secrets configuration; never commit production credentials.
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* MQTT_HOST = "127.0.0.1";
const uint16_t MQTT_PORT = 1883;
const char* MQTT_USERNAME = "";
const char* MQTT_PASSWORD = "";
const bool MQTT_TLS_ENABLED = false;
const char* MQTT_ROOT_CA = "paste_local_root_ca_certificate";
const char* DEVICE_CODE = "ESP32-001";
const char* DEVICE_CREDENTIAL = "replace_with_provisioned_device_credential";

#define DHT_PIN 4
#define LED_PIN 2
#define RELAY_PIN 5
#define DHT_TYPE DHT22

DHT dht(DHT_PIN, DHT_TYPE);
WiFiClient wifiClient;
WiFiClientSecure tlsClient;
PubSubClient mqtt(wifiClient);

String commandTopic;
String telemetryTopic;
String stateTopic;
String availabilityTopic;
String lastCommandId;
unsigned long lastTelemetryMs = 0;
unsigned long reconnectDelayMs = 1000;
const time_t MINIMUM_VALID_TIME = 1700000000;

bool ledState = false;
bool fanState = false;

bool getTimestamp(char* buffer, size_t bufferSize) {
  const time_t now = time(nullptr);
  if (now < MINIMUM_VALID_TIME) return false;
  struct tm utcTime;
  if (!gmtime_r(&now, &utcTime)) return false;
  return strftime(buffer, bufferSize, "%Y-%m-%dT%H:%M:%SZ", &utcTime) > 0;
}

void publishAvailability(bool online) {
  char timestamp[25];
  if (!getTimestamp(timestamp, sizeof(timestamp))) return;
  JsonDocument payload;
  payload["device_credential"] = DEVICE_CREDENTIAL;
  payload["status"] = online ? "online" : "offline";
  payload["timestamp"] = timestamp;
  char body[256];
  serializeJson(payload, body);
  mqtt.publish(availabilityTopic.c_str(), body, false);
}

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

void publishState(const char* actuator, bool value, bool success, const char* commandId) {
  char timestamp[25];
  if (!getTimestamp(timestamp, sizeof(timestamp))) return;
  JsonDocument payload;
  payload["device_credential"] = DEVICE_CREDENTIAL;
  payload["command_id"] = commandId;
  payload["schema_version"] = 1;
  payload["actuator"] = actuator;
  payload["value"] = value;
  payload["success"] = success;
  payload["timestamp"] = timestamp;
  char body[320];
  serializeJson(payload, body);
  mqtt.publish(stateTopic.c_str(), body, false);
}

void handleCommand(char* data, unsigned int length) {
  JsonDocument command;
  DeserializationError error = deserializeJson(command, data, length);
  if (error) return;
  if (command["schema_version"] != 1) return;
  const char* commandId = command["command_id"] | "";
  const char* actuator = command["actuator"] | "";
  if (!*commandId || lastCommandId == commandId) return;

  const char* expiresAt = command["expires_at"] | "";
  int year, month, day, hour, minute, second;
  if (sscanf(expiresAt, "%4d-%2d-%2dT%2d:%2d:%2d",
             &year, &month, &day, &hour, &minute, &second) != 6) return;
  struct tm expiry = {};
  expiry.tm_year = year - 1900;
  expiry.tm_mon = month - 1;
  expiry.tm_mday = day;
  expiry.tm_hour = hour;
  expiry.tm_min = minute;
  expiry.tm_sec = second;
  if (time(nullptr) >= mktime(&expiry)) return;
  lastCommandId = commandId;

  bool success = false;
  bool value = command["value"].as<bool>();

  if (strcmp(actuator, "led") == 0) {
    ledState = value;
    digitalWrite(LED_PIN, ledState ? HIGH : LOW);
    success = true;
  } else if (strcmp(actuator, "fan") == 0) {
    fanState = value;
    digitalWrite(RELAY_PIN, fanState ? HIGH : LOW);
    success = true;
  }

  publishState(actuator, value, success, commandId);
}

void mqttCallback(char* topic, byte* payload, unsigned int length) {
  if (String(topic) == commandTopic) handleCommand((char*)payload, length);
}

void connectMqtt() {
  if (mqtt.connected()) return;
  String clientId = String("esp32-") + DEVICE_CODE;
  if (MQTT_TLS_ENABLED) {
    tlsClient.setCACert(MQTT_ROOT_CA);
    mqtt.setClient(tlsClient);
  } else {
    mqtt.setClient(wifiClient);
  }
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(mqttCallback);

  char timestamp[25];
  if (!getTimestamp(timestamp, sizeof(timestamp))) return;
  String lastWill = String("{\"device_credential\":\"") + DEVICE_CREDENTIAL +
                    "\",\"status\":\"offline\",\"timestamp\":\"" + timestamp + "\"}";
  if (mqtt.connect(clientId.c_str(), MQTT_USERNAME, MQTT_PASSWORD,
                   availabilityTopic.c_str(), 1, false,
                   lastWill.c_str())) {
    mqtt.subscribe(commandTopic.c_str(), 1);
    publishAvailability(true);
    reconnectDelayMs = 1000;
  } else {
    reconnectDelayMs = min(reconnectDelayMs * 2UL, 30000UL);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);
  digitalWrite(RELAY_PIN, LOW);
  dht.begin();
  setenv("TZ", "UTC0", 1);
  tzset();
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");

  commandTopic = String("iot/v1/devices/") + DEVICE_CODE + "/commands";
  telemetryTopic = String("iot/v1/devices/") + DEVICE_CODE + "/telemetry";
  stateTopic = String("iot/v1/devices/") + DEVICE_CODE + "/state";
  availabilityTopic = String("iot/v1/devices/") + DEVICE_CODE + "/availability";
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    connectWiFi();
  } else if (!mqtt.connected()) {
    static unsigned long lastRetry = 0;
    if (millis() - lastRetry > reconnectDelayMs) {
      lastRetry = millis();
      connectMqtt();
    }
  } else {
    mqtt.loop();
  }

  if (mqtt.connected() && millis() - lastTelemetryMs >= 10000) {
    lastTelemetryMs = millis();
    float temperature = dht.readTemperature();
    float humidity = dht.readHumidity();
    if (isnan(temperature) || isnan(humidity)) {
      Serial.println("Invalid DHT reading");
      return;
    }

    JsonDocument payload;
    char timestamp[25];
    if (!getTimestamp(timestamp, sizeof(timestamp))) return;
    payload["device_credential"] = DEVICE_CREDENTIAL;
    payload["message_id"] = String(millis());
    payload["schema_version"] = 1;
    payload["timestamp"] = timestamp;
    JsonObject values = payload["values"].to<JsonObject>();
    values["temperature"] = temperature;
    values["humidity"] = humidity;
    char body[256];
    serializeJson(payload, body);
    mqtt.publish(telemetryTopic.c_str(), body, false);
  }
}
