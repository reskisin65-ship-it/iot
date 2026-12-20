#include <Arduino.h>
#include <ArduinoJson.h>
#include <PubSubClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <DHT.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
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
#define LDR_PIN 34
#define PIR_PIN 27
#define BUZZER_PIN 25
#define OLED_SDA_PIN 21
#define OLED_SCL_PIN 22
#define DHT_TYPE DHT22

const int LDR_DARK_THRESHOLD = 2000;
const int LDR_DARK_HYSTERESIS = 100;
const bool LDR_DARK_WHEN_BELOW_THRESHOLD = true;
const float BUZZER_TEMP_ON_C = 30.0;
const float BUZZER_TEMP_OFF_C = 29.0;
const unsigned long MOTION_HOLD_MS = 30000;
const unsigned long SENSOR_INTERVAL_MS = 100;
const unsigned long DHT_INTERVAL_MS = 2000;
const unsigned long TELEMETRY_INTERVAL_MS = 3000;

DHT dht(DHT_PIN, DHT_TYPE);
Adafruit_SSD1306 display(128, 64, &Wire, -1);
WiFiClient wifiClient;
WiFiClientSecure tlsClient;
PubSubClient mqtt(wifiClient);

String commandTopic;
String telemetryTopic;
String stateTopic;
String availabilityTopic;
String lastCommandId;
unsigned long lastSensorMs = 0;
unsigned long lastSensorLogMs = 0;
unsigned long lastDhtMs = 0;
unsigned long lastTelemetryMs = 0;
unsigned long lastMotionMs = 0;
unsigned long reconnectDelayMs = 1000;
const time_t MINIMUM_VALID_TIME = 1700000000;

bool ledState = false;
bool buzzerState = false;
bool autoMode = true;
bool dhtValid = false;
bool displayAvailable = false;
bool motionDetected = false;
bool isDark = false;
int lightRaw = 0;
float temperature = 0.0;
float humidity = 0.0;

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

void applyLed(bool value) {
  ledState = value;
  digitalWrite(LED_PIN, ledState ? HIGH : LOW);
}

void updateBuzzer() {
  if (!dhtValid) {
    buzzerState = false;
    digitalWrite(BUZZER_PIN, LOW);
    return;
  }
  if (temperature > BUZZER_TEMP_ON_C) {
    buzzerState = true;
  } else if (temperature <= BUZZER_TEMP_OFF_C) {
    buzzerState = false;
  }
  digitalWrite(BUZZER_PIN, buzzerState ? HIGH : LOW);
}

void updateAutomaticLighting() {
  if (autoMode) applyLed(isDark && motionDetected);
}

void refreshDisplay() {
  if (!displayAvailable) return;

  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.print("Smart Room");
  display.setCursor(0, 10);
  display.print("Temp: ");
  if (dhtValid) {
    display.print(temperature, 1);
    display.print(" C");
  } else {
    display.print("sensor error");
  }
  display.setCursor(0, 20);
  display.print("Humidity: ");
  if (dhtValid) {
    display.print(humidity, 1);
    display.print(" %");
  } else {
    display.print("--");
  }
  display.setCursor(0, 30);
  display.print("Light ADC: ");
  display.print(lightRaw);
  display.print(isDark ? " Dark" : " Bright");
  display.setCursor(0, 40);
  display.print("Motion: ");
  display.print(motionDetected ? "YES" : "NO");
  display.print(" LED: ");
  display.print(ledState ? "ON" : "OFF");
  display.setCursor(0, 50);
  display.print("Buzzer: ");
  display.print(buzzerState ? "ON" : "OFF");
  display.print(" Auto: ");
  display.print(autoMode ? "ON" : "OFF");
  display.display();
}

void readSensors() {
  const unsigned long now = millis();
  lightRaw = analogRead(LDR_PIN);
  if (LDR_DARK_WHEN_BELOW_THRESHOLD) {
    if (isDark) {
      if (lightRaw > LDR_DARK_THRESHOLD + LDR_DARK_HYSTERESIS) isDark = false;
    } else if (lightRaw < LDR_DARK_THRESHOLD - LDR_DARK_HYSTERESIS) {
      isDark = true;
    }
  } else if (isDark) {
    if (lightRaw < LDR_DARK_THRESHOLD - LDR_DARK_HYSTERESIS) isDark = false;
  } else if (lightRaw > LDR_DARK_THRESHOLD + LDR_DARK_HYSTERESIS) {
    isDark = true;
  }

  if (digitalRead(PIR_PIN) == HIGH) lastMotionMs = now;
  motionDetected =
      lastMotionMs != 0 && now - lastMotionMs < MOTION_HOLD_MS;

  if (now - lastDhtMs >= DHT_INTERVAL_MS) {
    lastDhtMs = now;
    const float newTemperature = dht.readTemperature();
    const float newHumidity = dht.readHumidity();
    if (!isnan(newTemperature) && !isnan(newHumidity)) {
      temperature = newTemperature;
      humidity = newHumidity;
      dhtValid = true;
    } else {
      dhtValid = false;
      Serial.println("Invalid DHT reading; retaining last valid values");
    }
  }

  updateAutomaticLighting();
  updateBuzzer();
  refreshDisplay();
  if (now - lastSensorLogMs >= 1000) {
    lastSensorLogMs = now;
    Serial.printf("[SENSORS] light_adc=%d dark=%d motion=%d led=%d buzzer=%d dht_valid=%d\n",
                  lightRaw, isDark, motionDetected, ledState, buzzerState,
                  dhtValid);
  }
}

void handleCommand(char* data, unsigned int length) {
  JsonDocument command;
  DeserializationError error = deserializeJson(command, data, length);
  if (error) return;
  if (command["schema_version"].as<int>() != 1) return;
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
  if (!command["value"].is<bool>()) {
    Serial.println("Rejected actuator command with non-boolean value");
    return;
  }
  const bool value = command["value"].as<bool>();
  lastCommandId = commandId;
  bool success = true;

  if (strcmp(actuator, "led") == 0) {
    autoMode = false;
    applyLed(value);
  } else if (strcmp(actuator, "auto_mode") == 0) {
    autoMode = value;
    updateAutomaticLighting();
  } else {
    success = false;
  }

  refreshDisplay();
  publishState(actuator, value, success, commandId);
}

void mqttCallback(char* topic, byte* payload, unsigned int length) {
  if (String(topic) == commandTopic) handleCommand((char*)payload, length);
}

void connectMqtt() {
  if (mqtt.connected()) return;
  mqtt.setBufferSize(512);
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
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(LDR_PIN, INPUT);
  pinMode(PIR_PIN, INPUT);
  digitalWrite(LED_PIN, LOW);
  digitalWrite(BUZZER_PIN, LOW);
  dht.begin();
  analogReadResolution(12);
  Wire.begin(OLED_SDA_PIN, OLED_SCL_PIN);
  displayAvailable = display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  if (!displayAvailable) Serial.println("OLED not found at I2C address 0x3C");
  readSensors();
  setenv("TZ", "UTC0", 1);
  tzset();
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");

  commandTopic = String("iot/v1/devices/") + DEVICE_CODE + "/commands";
  telemetryTopic = String("iot/v1/devices/") + DEVICE_CODE + "/telemetry";
  stateTopic = String("iot/v1/devices/") + DEVICE_CODE + "/state";
  availabilityTopic = String("iot/v1/devices/") + DEVICE_CODE + "/availability";
}

void loop() {
  const unsigned long now = millis();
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

  if (now - lastSensorMs >= SENSOR_INTERVAL_MS) {
    lastSensorMs = now;
    readSensors();
  }

  if (mqtt.connected() && now - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryMs = now;
    JsonDocument payload;
    char timestamp[25];
    if (!getTimestamp(timestamp, sizeof(timestamp))) return;
    payload["device_credential"] = DEVICE_CREDENTIAL;
    payload["message_id"] = String(millis());
    payload["schema_version"] = 1;
    payload["timestamp"] = timestamp;
    JsonObject values = payload["values"].to<JsonObject>();
    if (dhtValid) {
      values["temperature"] = temperature;
      values["humidity"] = humidity;
    }
    values["dht_valid"] = dhtValid;
    values["light"] = lightRaw;
    values["dark"] = isDark;
    values["motion"] = motionDetected;
    values["led"] = ledState;
    values["buzzer"] = buzzerState;
    values["auto_mode"] = autoMode;
    char body[512];
    serializeJson(payload, body);
    if (!mqtt.publish(telemetryTopic.c_str(), body, false)) {
      Serial.println("MQTT telemetry publish failed");
    }
  }
}
