/**
 * RIDERGUARD Bluetooth sensor bridge (ESP32, Arduino framework).
 *
 * Reads sensor data, builds one SensorFrame JSON object every FRAME_INTERVAL_MS
 * and sends it to the phone dashboard over BLE notifications (Nordic UART
 * Service). The phone shows alerts from the same risk engine as Live mode.
 *
 * Not tested on real hardware. See bluetooth/README.md for wiring, input lines
 * and limits.
 */
#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <ArduinoJson.h>
#include "config.h"
#include "sensors.h"

static BLEServer* bleServer = nullptr;
static BLECharacteristic* txCharacteristic = nullptr;
static volatile bool phoneConnected = false;
static bool wasConnected = false;
static SensorHub hub;
static uint32_t lastFrameMs = 0;

class BridgeServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer*) override {
    phoneConnected = true;
    Serial.println("[ble] phone connected");
  }
  void onDisconnect(BLEServer*) override {
    phoneConnected = false;
    Serial.println("[ble] phone disconnected");
  }
};

/** Sends one line as a series of notification chunks. The phone joins them by newline. */
static void sendLine(const String& line) {
  if (!phoneConnected || txCharacteristic == nullptr) return;
  String out = line + "\n";
  size_t offset = 0;
  while (offset < out.length()) {
    size_t n = out.length() - offset;
    if (n > BLE_CHUNK_BYTES) n = BLE_CHUNK_BYTES;
    txCharacteristic->setValue((uint8_t*)out.c_str() + offset, n);
    txCharacteristic->notify();
    offset += n;
    delay(4); // give the BLE stack time to queue the notification
  }
}

static String buildFrame(uint32_t nowMs) {
  JsonDocument doc;
  doc["time"] = nowMs / 1000.0;

  JsonObject env = doc["environment"].to<JsonObject>();
  env["riderSpeed"] = 0; // the phone fills speed and position from its GPS
  env["fog"] = 0;        // no fog sensor; fixed placeholder
  env["ambientLight"] = hub.lightLux();
  env["headPose"] = hub.headPose();
  env["rain"] = 0;       // no rain sensor; fixed placeholder

  JsonArray dets = doc["detections"].to<JsonArray>();
  for (size_t i = 0; i < hub.detectionCount(); i++) {
    const DetectionInput& d = hub.detection(i);
    JsonObject o = dets.add<JsonObject>();
    o["id"] = d.id;
    o["kind"] = d.kind;
    o["label"] = d.label;
    o["detail"] = d.detail;
    o["bearing"] = d.bearing;
    o["distance"] = d.distance;
    o["closing"] = d.closing;
    if (d.hasTtc) o["ttc"] = d.ttc;
    else o["ttc"] = nullptr;
    o["module"] = d.module;
    o["severity"] = d.severity;
    o["probability"] = d.probability;
    o["confidence"] = d.confidence;

    JsonArray sources = o["sources"].to<JsonArray>();
    int start = 0;
    int len = (int)d.sources.length();
    while (start <= len) {
      int comma = d.sources.indexOf(',', start);
      if (comma < 0) comma = len;
      String s = d.sources.substring(start, comma);
      if (s.length() > 0) sources.add(s);
      start = comma + 1;
      if (comma == len) break;
    }
  }

  doc["curve"] = nullptr;
  doc["phase"] = hub.benchDemo() ? "Bluetooth bridge (bench demo)" : "Bluetooth sensor bridge";
  doc["lookAwayS"] = hub.lookAwayS(nowMs);

  String out;
  serializeJson(doc, out);
  return out;
}

void setup() {
  Serial.begin(SERIAL_BAUD);
  hub.begin();

  BLEDevice::init(BLE_DEVICE_NAME);
  BLEDevice::setMTU(BLE_MTU);

  bleServer = BLEDevice::createServer();
  bleServer->setCallbacks(new BridgeServerCallbacks());

  BLEService* service = bleServer->createService(BLE_SERVICE_UUID);
  txCharacteristic = service->createCharacteristic(BLE_TX_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  txCharacteristic->addDescriptor(new BLE2902());
  BLECharacteristic* rxCharacteristic = service->createCharacteristic(BLE_RX_UUID, BLECharacteristic::PROPERTY_WRITE);
  (void)rxCharacteristic; // reserved for commands from the phone
  service->start();

  BLEAdvertising* advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(BLE_SERVICE_UUID);
  advertising->setScanResponse(true);
  advertising->setMinPreferred(0x06); // helps some phones connect faster
  advertising->setMinPreferred(0x12);
  BLEDevice::startAdvertising();

  Serial.println("[ble] advertising as RIDERGUARD");
  Serial.println(hub.benchDemo() ? "[mode] bench demo (scripted data)" : "[mode] sensor input over serial JSON lines");
  lastFrameMs = millis();
}

void loop() {
  uint32_t nowMs = millis();

  while (Serial.available()) {
    String line = Serial.readStringUntil('\n');
    line.trim();
    if (line.length() > 0) hub.feedLine(line.c_str(), nowMs);
  }

  hub.update(nowMs);

  if (phoneConnected && !wasConnected) {
    wasConnected = true;
  } else if (!phoneConnected && wasConnected) {
    wasConnected = false;
    delay(500);
    BLEDevice::startAdvertising();
    Serial.println("[ble] advertising again");
  }

  if (nowMs - lastFrameMs >= FRAME_INTERVAL_MS) {
    lastFrameMs = nowMs;
    if (phoneConnected) sendLine(buildFrame(nowMs));
  }

  delay(2);
}
