#ifndef CONFIG_H
#define CONFIG_H

#include <Arduino.h>

// ══════════════════════════════════════════════════════════════════════
// ESP32 Configuration (ESP32-Only Firmware — WiFi/WebSocket control only)
// ══════════════════════════════════════════════════════════════════════

// Wi-Fi Configuration
#define WIFI_SSID "ESP32-STEM"
#define WIFI_PASS "pre26"
#define WEBSOCKET_PORT 81

// I2C Pins for ESP32
#define I2C_SDA_PIN           21
#define I2C_SCL_PIN           22



// --- 4 DC Motor Driver Configuration (Mecanum Drive) ---
#define FL_MOTOR_PWM_PIN      14
#define FL_MOTOR_IN1_PIN      27
#define FL_MOTOR_IN2_PIN      26

#define RL_MOTOR_PWM_PIN      32
#define RL_MOTOR_IN1_PIN      33
#define RL_MOTOR_IN2_PIN      25

#define FR_MOTOR_PWM_PIN      13
#define FR_MOTOR_IN1_PIN      15
#define FR_MOTOR_IN2_PIN      5

#define RR_MOTOR_PWM_PIN      4
#define RR_MOTOR_IN1_PIN      18
#define RR_MOTOR_IN2_PIN      19

#define MOTOR_PWM_FREQ        5000
#define MOTOR_PWM_RES         8
#define MOTOR_PWM_CH_FL       8
#define MOTOR_PWM_CH_RL       9
#define MOTOR_PWM_CH_FR       10
#define MOTOR_PWM_CH_RR       11

// --- PCA9685 I2C Servo Driver ---
#define PCA9685_I2C_ADDRESS   0x40
#define SERVO_PWM_FREQ        50

#define SERVO_STEP_SIZE       1
#define SERVO_SPEED_DEFAULT   50
#define MIN_STEP_DELAY_MS     3
#define MAX_STEP_DELAY_MS     35

#define WATCHDOG_TIMEOUT_MS    2000
#define MAX_SERIAL_BUFFER_SIZE 256
#define MOTOR_ACCEL_STEP       25

#define SERVO_PULSE_MIN       500
#define SERVO_PULSE_MAX       2400

#define SERVO_BASE_CHANNEL           0
#define SERVO_SHOULDER_PRIMARY_CH    1
#define SERVO_SHOULDER_SECONDARY_CH  2
#define SERVO_ELBOW_PRIMARY_CH       3
#define SERVO_ELBOW_SECONDARY_CH     4
#define SERVO_WRIST_ROLL_CHANNEL     5
#define SERVO_GRIPPER_CHANNEL        6

#define NUM_JOINTS                   5

#define SERVO_BASE_DEFAULT        90
#define SERVO_SHOULDER_DEFAULT    90
#define SERVO_ELBOW_DEFAULT       90
#define SERVO_WRIST_ROLL_DEFAULT  90
#define SERVO_GRIPPER_DEFAULT     45

const int JOINT_MIN_ANGLES[NUM_JOINTS] = { 10,  10, 10, 0,  0  };
const int JOINT_MAX_ANGLES[NUM_JOINTS] = { 150, 150, 150, 150, 90 };

// ══════════════════════════════════════════════════════════════════════
// IR Sensor — Auto Pick & Place (3 app-selectable drop positions)
// ══════════════════════════════════════════════════════════════════════
#define IR_SENSOR_PIN              23
#define IR_CONFIRM_COUNT           5
#define IR_CONFIRM_INTERVAL_MS     200
#define AUTO_SEARCH_TIMEOUT_MS     5000UL

#define AUTO_PNP_GRIP_SETTLE_MS    200
#define AUTO_PNP_ARM_SETTLE_MS     100

#define GRIPPER_OPEN_ANGLE         45
#define GRIPPER_CLOSE_ANGLE        0

// TUNE THESE to your arm's physical reach.
#define AUTO_SEARCH_BASE      90
#define AUTO_SEARCH_SHOULDER  70
#define AUTO_SEARCH_ELBOW     150
#define AUTO_SEARCH_WRIST     90

#define AUTO_LIFT_ELBOW       120

// 3 selectable drop positions, chosen by the app: {"type":"auto_start","place":1|2|3}
#define AUTO_NUM_PLACES        3

#define AUTO_DROP1_BASE        160
#define AUTO_DROP1_SHOULDER    90
#define AUTO_DROP1_ELBOW       90
#define AUTO_DROP1_WRIST       90

#define AUTO_DROP2_BASE        120
#define AUTO_DROP2_SHOULDER    90
#define AUTO_DROP2_ELBOW       90
#define AUTO_DROP2_WRIST       90

#define AUTO_DROP3_BASE        90
#define AUTO_DROP3_SHOULDER    90
#define AUTO_DROP3_ELBOW       90
#define AUTO_DROP3_WRIST       90

#endif // CONFIG_H