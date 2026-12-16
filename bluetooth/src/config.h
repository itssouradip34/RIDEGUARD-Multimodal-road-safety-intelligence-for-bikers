#pragma once
#include <Arduino.h>

// Nordic UART Service UUIDs. The phone dashboard filters on BLE_SERVICE_UUID.
static const char* const BLE_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
static const char* const BLE_RX_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"; // phone -> module (write), reserved
static const char* const BLE_TX_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"; // module -> phone (notify)
static const char* const BLE_DEVICE_NAME = "RIDERGUARD";

// The bridge sends one frame every FRAME_INTERVAL_MS. 200 ms = 5 frames per second.
static const uint32_t FRAME_INTERVAL_MS = 200;

// Negotiated ATT MTU and notification payload size. Each chunk must stay below MTU - 3.
// If the phone shows dropped frames, lower BLE_CHUNK_BYTES to 20.
static const uint16_t BLE_MTU = 247;
static const size_t BLE_CHUNK_BYTES = 64;

static const uint32_t SERIAL_BAUD = 115200;

// Maximum number of detections kept in one frame (radar and camera hosts together).
static const size_t MAX_DETECTIONS = 8;

// A detection from a sensor host is dropped when it is older than this.
static const uint32_t DETECTION_TTL_MS = 1500;

// I2C pins reserved for future helmet IMU and light-sensor drivers on an ESP32 dev board.
static const int I2C_SDA_PIN = 21;
static const int I2C_SCL_PIN = 22;
