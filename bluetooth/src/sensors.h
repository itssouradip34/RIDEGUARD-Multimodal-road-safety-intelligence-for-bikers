#pragma once
#include <Arduino.h>
#include <ArduinoJson.h>
#include "config.h"

/**
 * One detection ready to be written into a SensorFrame. The phone dashboard
 * validates every field again with parseFrame(), so bad lines are dropped there.
 */
struct DetectionInput {
  String id;
  String kind;
  String label;
  String detail;
  float bearing = 0;
  float distance = 0;
  float closing = 0;
  bool hasTtc = false;
  float ttc = 0;
  int module = 2;
  float severity = 0.6f;
  float probability = 0.5f;
  float confidence = 0.7f;
  String sources = "radar";
  bool fromRadar = false;
  uint32_t seenAtMs = 0;
};

/**
 * Collects inputs from all sensors into one place:
 *  - light sensor (ambient lux) and helmet head pose, set by JSON lines or sensor drivers;
 *  - radar target lists from the radar host (JSON lines);
 *  - camera detections from the vision host (JSON lines);
 *  - a scripted bench demo when RG_BENCH_DEMO is 1 (no hardware needed).
 * Line input arrives on the USB serial port at SERIAL_BAUD, one JSON object per line.
 */
class SensorHub {
 public:
  void begin();
  void update(uint32_t nowMs);
  /** Reads one JSON line from a sensor host. Unknown keys are ignored. */
  void feedLine(const char* line, uint32_t nowMs);

  bool benchDemo() const { return bench_; }
  float lightLux() const { return lightLux_; }
  const String& headPose() const { return headPose_; }
  float lookAwayS(uint32_t nowMs) const;
  size_t detectionCount() const { return detCount_; }
  const DetectionInput& detection(size_t i) const { return dets_[i]; }

 private:
  void setHeadPose(const String& pose, uint32_t nowMs);
  void addDetection(const DetectionInput& d);
  void addRadarTargets(const JsonArrayConst& targets, uint32_t nowMs);
  void addVisionDetection(const JsonObjectConst& obj, uint32_t nowMs);

  bool bench_ = false;
  float lightLux_ = 500.0f;
  String headPose_ = "road";
  uint32_t awaySinceMs_ = 0;
  DetectionInput dets_[MAX_DETECTIONS];
  size_t detCount_ = 0;
};
