#include "sensors.h"
#include "config.h"
#include <ArduinoJson.h>
#include <math.h>

static bool isValidPose(const String& pose) {
  return pose == "road" || pose == "left_mirror" || pose == "right_mirror" || pose == "down";
}

static void addSourcesCsv(DetectionInput& d, const JsonObjectConst& obj) {
  JsonArrayConst arr = obj["sources"].as<JsonArrayConst>();
  if (arr.isNull()) return;
  d.sources = "";
  bool first = true;
  for (JsonVariantConst v : arr) {
    if (!v.is<const char*>()) continue;
    if (!first) d.sources += ",";
    d.sources += v.as<const char*>();
    first = false;
  }
  if (first) d.sources = "camera";
}

void SensorHub::begin() {
#if defined(RG_BENCH_DEMO) && RG_BENCH_DEMO != 0
  bench_ = true;
#else
  bench_ = false;
#endif
  lightLux_ = 500.0f;
  headPose_ = "road";
  awaySinceMs_ = 0;
  detCount_ = 0;
}

void SensorHub::update(uint32_t nowMs) {
  if (bench_) {
    // Scripted bench data so the phone dashboard can be tested without sensors.
    // One vehicle closes from 40 m at 6 m/s in an 8 s loop.
    float cycleS = fmod(nowMs / 1000.0f, 8.0f);
    float range = 40.0f - 5.0f * cycleS;
    float closing = 6.0f;

    lightLux_ = 420.0f + 160.0f * sinf(nowMs / 3000.0f);
    if (lightLux_ < 0) lightLux_ = 0;
    headPose_ = "road";
    awaySinceMs_ = 0;

    DetectionInput d;
    d.id = "bench-radar-1";
    d.kind = "vehicle";
    d.label = "Car (bench radar)";
    d.detail = "Bench demo target from the Bluetooth bridge. Not a real measurement.";
    d.bearing = -8.0f;
    d.distance = range;
    d.closing = closing;
    d.hasTtc = true;
    d.ttc = range / closing;
    d.module = 2;
    d.severity = 0.75f;
    d.probability = 0.6f;
    d.confidence = 0.75f;
    d.sources = "radar";
    d.fromRadar = true;
    d.seenAtMs = nowMs;
    detCount_ = 1;
    dets_[0] = d;
    return;
  }

  // Drop detections that no sensor refreshed recently.
  size_t w = 0;
  for (size_t i = 0; i < detCount_; i++) {
    if (nowMs - dets_[i].seenAtMs <= DETECTION_TTL_MS) {
      if (w != i) dets_[w] = dets_[i];
      w++;
    }
  }
  detCount_ = w;
}

float SensorHub::lookAwayS(uint32_t nowMs) const {
  if (awaySinceMs_ == 0) return 0.0f;
  return (nowMs - awaySinceMs_) / 1000.0f;
}

void SensorHub::setHeadPose(const String& pose, uint32_t nowMs) {
  if (!isValidPose(pose)) return;
  if (pose == headPose_) return;
  headPose_ = pose;
  if (pose == "road") {
    awaySinceMs_ = 0;
  } else if (awaySinceMs_ == 0) {
    awaySinceMs_ = nowMs;
  }
}

void SensorHub::addDetection(const DetectionInput& d) {
  // Replace a detection with the same id, so a repeated host line updates it.
  for (size_t i = 0; i < detCount_; i++) {
    if (dets_[i].id == d.id) {
      dets_[i] = d;
      return;
    }
  }
  if (detCount_ < MAX_DETECTIONS) {
    dets_[detCount_++] = d;
    return;
  }
  // Full: overwrite the oldest entry.
  size_t oldest = 0;
  for (size_t i = 1; i < detCount_; i++) {
    if (dets_[i].seenAtMs < dets_[oldest].seenAtMs) oldest = i;
  }
  dets_[oldest] = d;
}

void SensorHub::addRadarTargets(const JsonArrayConst& targets, uint32_t nowMs) {
  // A new radar list replaces the previous radar detections.
  size_t w = 0;
  for (size_t i = 0; i < detCount_; i++) {
    if (!dets_[i].fromRadar) {
      if (w != i) dets_[w] = dets_[i];
      w++;
    }
  }
  detCount_ = w;

  size_t index = 0;
  for (JsonObjectConst t : targets) {
    float range = t["rangeM"] | 0.0f;
    float radialSpeed = t["radialSpeedMs"] | 0.0f;
    float azimuth = t["azimuthDeg"] | 0.0f;
    float snr = t["snr"] | 0.0f;
    if (range <= 0.0f) continue;

    DetectionInput d;
    d.id = String("radar-") + index;
    d.kind = "vehicle";
    d.label = "Radar target";
    d.detail = "Rear radar target. Range and radial speed only.";
    d.bearing = azimuth;
    d.distance = range;
    d.closing = radialSpeed;
    d.hasTtc = radialSpeed > 0.1f;
    d.ttc = d.hasTtc ? range / radialSpeed : 0.0f;
    d.module = 2;
    // Prototype severity and probability values. Tune them with logged rides.
    d.severity = 0.65f;
    d.probability = 0.55f;
    d.confidence = snr > 0.0f ? constrain(snr / 25.0f, 0.2f, 0.95f) : 0.6f;
    d.sources = "radar";
    d.fromRadar = true;
    d.seenAtMs = nowMs;
    addDetection(d);
    index++;
  }
}

void SensorHub::addVisionDetection(const JsonObjectConst& obj, uint32_t nowMs) {
  if (!obj["id"].is<const char*>() || !obj["kind"].is<const char*>()) return;
  DetectionInput d;
  d.id = obj["id"].as<const char*>();
  d.kind = obj["kind"].as<const char*>();
  d.label = obj["label"] | obj["kind"].as<const char*>();
  d.detail = obj["detail"] | "Camera detection from the vision host";
  d.bearing = obj["bearing"] | 0.0f;
  d.distance = obj["distance"] | 0.0f;
  d.closing = obj["closing"] | 0.0f;
  JsonVariantConst ttc = obj["ttc"];
  d.hasTtc = ttc.is<float>();
  d.ttc = d.hasTtc ? ttc.as<float>() : 0.0f;
  d.module = obj["module"] | 1;
  if (d.module < 1) d.module = 1;
  if (d.module > 6) d.module = 6;
  d.severity = obj["severity"] | 0.5f;
  d.probability = obj["probability"] | 0.5f;
  d.confidence = obj["confidence"] | 0.5f;
  d.sources = "camera";
  addSourcesCsv(d, obj);
  d.fromRadar = false;
  d.seenAtMs = nowMs;
  addDetection(d);
}

void SensorHub::feedLine(const char* line, uint32_t nowMs) {
  if (line == nullptr || line[0] == '\0') return;
  JsonDocument doc;
  if (deserializeJson(doc, line) != DeserializationError::Ok) return;
  JsonObjectConst root = doc.as<JsonObjectConst>();
  if (root.isNull()) return;

  if (!bench_ && root["lightLux"].is<float>()) {
    float lux = root["lightLux"].as<float>();
    lightLux_ = lux < 0.0f ? 0.0f : lux;
  }
  if (root["headPose"].is<const char*>()) {
    setHeadPose(String(root["headPose"].as<const char*>()), nowMs);
  }
  if (root["radar"].is<JsonArrayConst>()) {
    addRadarTargets(root["radar"].as<JsonArrayConst>(), nowMs);
  }
  if (root["detection"].is<JsonObjectConst>()) {
    addVisionDetection(root["detection"].as<JsonObjectConst>(), nowMs);
  }
}
