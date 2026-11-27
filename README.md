# 🤖 Pick & Place Robot — ESP32 + React Native

A WiFi/Bluetooth-controlled **mecanum-wheeled mobile robot** with a **5-DOF servo arm** and **autonomous pick-and-place** capability, built on an ESP32 microcontroller and controlled from a cross-platform React Native mobile app.

---

## 📸 Overview

| Component | Description |
|---|---|
| **Microcontroller** | ESP32 (WiFi AP + WebSocket server) |
| **Drive System** | 4× DC motors with H-bridge drivers (mecanum wheels — omni-directional) |
| **Robotic Arm** | 5-DOF: Base, Shoulder (2× servo), Elbow (2× servo), Wrist Roll, Gripper — driven by PCA9685 I2C PWM servo driver |
| **Sensor** | IR proximity sensor (GPIO 23) for object detection |
| **Mobile App** | React Native (iOS & Android) with WiFi (WebSocket) and Bluetooth (BLE + HC-05 Classic) connectivity |

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────┐
│              React Native App                   │
│  ┌────────┐ ┌────────┐ ┌──────────┐ ┌────────┐ │
│  │ Drive  │ │  Arm   │ │   Auto   │ │ Route  │ │
│  │ Panel  │ │ Panel  │ │ PickPlace│ │Recorder│ │
│  └───┬────┘ └───┬────┘ └────┬─────┘ └───┬────┘ │
│      │          │           │            │      │
│      └──────────┴─────┬─────┴────────────┘      │
│                       │                         │
│          ┌────────────┴────────────┐             │
│          │  WiFi (WebSocket :81)   │             │
│          │  Bluetooth (BLE / SPP)  │             │
│          └────────────┬────────────┘             │
└───────────────────────┼─────────────────────────┘
                        │ JSON Commands
┌───────────────────────┼─────────────────────────┐
│                   ESP32 Firmware                 │
│  ┌────────┐ ┌────────┐ ┌──────┐ ┌────────────┐  │
│  │ Motors │ │  Arm   │ │Safety│ │Auto Pick &  │  │
│  │(H-Brg) │ │(PCA96) │ │(WDog)│ │Place (FSM)  │  │
│  └────────┘ └────────┘ └──────┘ └────────────┘  │
│              I2C Bus (SDA:21, SCL:22)            │
└──────────────────────────────────────────────────┘
```

---

## 📂 Project Structure

```
Pick_Place_rb/
├── platformio.ini             # PlatformIO build config (ESP32, Arduino framework)
├── include/
│   ├── config.h               # Pin definitions, WiFi creds, servo limits, IR settings
│   ├── arm.h                  # Arm control API declarations
│   ├── motors.h               # Mecanum motor API declarations
│   ├── comms.h                # WebSocket command handler declarations
│   ├── network.h              # WiFi AP + WebSocket server declarations
│   ├── auto_pickplace.h       # Autonomous pick & place state machine declarations
│   └── safety.h               # Emergency stop & watchdog declarations
├── src/
│   ├── main.cpp               # Entry point — setup() and loop()
│   ├── arm.cpp                # 5-DOF servo arm control (PCA9685, speed-matched PTP, easing)
│   ├── motors.cpp             # 4× DC motor control with acceleration ramping
│   ├── comms.cpp              # JSON command parser (WebSocket payload → actions)
│   ├── network.cpp            # WiFi Access Point + WebSocket server initialization
│   ├── auto_pickplace.cpp     # Autonomous pick & place finite state machine (IR sensor)
│   └── safety.cpp             # Emergency stop + 2-second watchdog timer
└── robot/                     # React Native mobile app
    ├── package.json
    ├── src/
    │   ├── app/
    │   │   ├── _layout.tsx
    │   │   └── index.tsx      # Main screen — assembles all control panels
    │   ├── components/
    │   │   ├── ConnectionBar.tsx      # WiFi/BLE connection UI with device picker
    │   │   ├── DrivePanel.tsx         # Mecanum D-pad with per-wheel PWM visualization
    │   │   ├── ArmPanel.tsx           # 5-joint slider/button arm controls
    │   │   ├── ArmVisualizer.tsx      # Real-time SVG side-view of the arm kinematics
    │   │   ├── ArmPTPPanel.tsx        # Cartesian point-to-point programming (FK/IK)
    │   │   ├── AutonomousPanel.tsx    # Auto pick & place config, search area, IR status
    │   │   ├── PositionSaverPanel.tsx # Save/recall Pick & Place joint positions
    │   │   └── RouteRecorderPanel.tsx # Record & replay mixed arm+drive sequences
    │   ├── hooks/
    │   │   ├── useRobotConnection.ts  # Unified WiFi/BLE connection abstraction
    │   │   ├── useWebSocket.ts        # WebSocket client with auto-reconnect
    │   │   ├── useBluetooth.ts        # BLE + HC-05 Classic Bluetooth with rate limiting
    │   │   ├── useArmPTP.ts           # PTP program storage & execution engine
    │   │   └── useRouteRecorder.ts    # Route recording & timed playback engine
    │   ├── utils/
    │   │   └── kinematics.ts          # Forward & inverse kinematics (FK/IK)
    │   └── constants/
    │       └── theme.ts               # App-wide color palette & shared Tailwind classes
    └── android/ & ios/                # Native platform projects
```

---

## ⚙️ Firmware (ESP32)

### Key Features

- **WiFi Access Point** — ESP32 creates its own WiFi network (`ESP32-STEM`), no router required
- **WebSocket Server** (port 81) — real-time bidirectional JSON communication
- **5-DOF Arm Control** via PCA9685 I2C PWM driver (7 servo channels: shoulder & elbow each use 2 servos in opposite directions for torque)
- **Mecanum Omni-directional Drive** — forward, backward, strafe left/right, rotate left/right
- **Motor Acceleration Ramping** — smooth 10ms ramp steps for all 4 DC motors
- **Servo Easing** — deceleration near target angle for smooth arm motion
- **Speed-Matched Point-to-Point** — all joints arrive at target simultaneously, proportional speed scaling
- **Autonomous Pick & Place** — IR sensor-based finite state machine with:
  - Configurable search position
  - Multi-read confirmation (5 consecutive IR detections at 200ms intervals)
  - 3 selectable drop positions
  - Full state lifecycle: Search → Confirm → Pick → Lift → Move-to-Drop → Release → Return Home
- **Safety Watchdog** — auto-stops all motors and joints after 2 seconds without commands
- **Emergency Stop** — immediately halts all motion (joints + motors + auto mode)
- **Status Broadcasting** — periodic telemetry (joint angles, auto state, IR status) to all connected clients

### JSON Command Protocol

| Command Type | Fields | Description |
|---|---|---|
| `arm` | `angles: [5]` | Set all 5 joint angles simultaneously |
| `arm_joint` | `index`, `angle` | Set a single joint angle |
| `arm_joint_step` | `index`, `step` | Increment/decrement a joint by step degrees |
| `joint_move` | `index`, `direction`, `speed` | Continuous joint movement (hold button) |
| `joint_stop` | `index` | Stop continuous movement on a joint |
| `servo_speed` | `speed` | Set global servo speed (1–100%) |
| `movement` | `direction`, `speed` | Drive: forward/backward/left/right/rotate_left/rotate_right/stop |
| `drive` | `fl`, `fr`, `rl`, `rr` | Raw per-wheel PWM values (−255 to 255) |
| `speed` | `value` | Set global drive speed (0–100%) |
| `auto_start` | `place` | Start autonomous pick & place (drop at place 1/2/3) |
| `auto_stop` | — | Stop autonomous mode |
| `emergency_stop` | — | Halt all motion immediately |

---

## 📱 Mobile App (React Native)

### Key Features

- **Dual Connectivity** — WiFi (WebSocket) with auto-reconnect + Bluetooth (BLE and HC-05 Classic SPP) with rate-limited writes
- **Mecanum Drive D-Pad** — touch-and-hold directional buttons with 100ms keep-alive heartbeat, per-wheel PWM visualization bars
- **5-Joint Arm Control** — slider mode, button mode (tap for step, hold for continuous), or both; configurable step size (1°/5°/10°)
- **Real-Time Arm Visualizer** — SVG side-view rendering with joint angle labels, gripper animation, and live Cartesian coordinate display (X, Y, Z in mm)
- **Forward & Inverse Kinematics** — convert between joint angles and 3D Cartesian coordinates with configurable link lengths
- **Cartesian PTP Programming** — teach & record Cartesian points, create multi-step programs with gripper open/close actions, speed control, and inter-step delays; sequential execution with pause/resume/stop
- **Position Saver** — save and recall Pick and Place arm positions with per-joint editing and one-tap send to robot
- **Route Recorder** — capture mixed arm + drive commands in real time with timestamps, save named routes, and replay them with original timing
- **Autonomous Panel** — configure serpentine search area (start/end positions, base/shoulder step), edit generated search positions, set global & search joint safety limits, select 1 of 3 drop positions, monitor live auto state and IR sensor status
- **Responsive Layout** — portrait and landscape modes with toggle; landscape splits Drive and Arm panels into two scrollable columns
- **Safety** — 2-second watchdog display, emergency stop button, motor auto-stop on signal loss, emergency stop on WebSocket disconnect

### Tech Stack

| Layer | Technology |
|---|---|
| Framework | React Native 0.86 |
| Language | TypeScript |
| Navigation | Expo Router |
| Styling | NativeWind (Tailwind CSS) |
| BLE | `react-native-ble-plx` |
| Classic Bluetooth | `react-native-bluetooth-classic` |
| Persistence | `@react-native-async-storage/async-storage` |
| SVG | `react-native-svg` |
| Animations | `react-native-reanimated` |

---

## 🔧 Hardware Wiring

### DC Motors (H-Bridge Drivers)

| Motor | PWM Pin | IN1 Pin | IN2 Pin |
|---|---|---|---|
| Front-Left | GPIO 14 | GPIO 27 | GPIO 26 |
| Rear-Left | GPIO 32 | GPIO 33 | GPIO 25 |
| Front-Right | GPIO 13 | GPIO 15 | GPIO 5 |
| Rear-Right | GPIO 4 | GPIO 18 | GPIO 19 |

### PCA9685 Servo Channels

| Channel | Joint | Notes |
|---|---|---|
| 0 | Base | 1× servo |
| 1 | Shoulder Primary | 2× servos (opposite direction) |
| 2 | Shoulder Secondary | Mirrored: `180 - angle` |
| 3 | Elbow Primary | 2× servos (opposite direction) |
| 4 | Elbow Secondary | Mirrored: `180 - angle` |
| 5 | Wrist Roll | 1× servo |
| 6 | Gripper | 1× servo (0° = closed, 45° = open) |

### Other

| Component | Pin |
|---|---|
| I2C SDA | GPIO 21 |
| I2C SCL | GPIO 22 |
| IR Sensor | GPIO 23 (LOW = object detected) |

---

## 🚀 Getting Started

### Prerequisites

- [PlatformIO](https://platformio.org/) (for firmware)
- [Node.js](https://nodejs.org/) ≥ 22.11.0 (for mobile app)
- Android Studio or Xcode (for mobile app deployment)

### Flash the Firmware

```bash
# From the project root
pio run -t upload
pio device monitor -b 115200
```

### Run the Mobile App

```bash
cd robot
npm install

# Android
npx react-native run-android

# iOS
cd ios && pod install && cd ..
npx react-native run-ios
```

### Connect

1. **WiFi:** Connect your phone to the `ESP32-STEM` WiFi network (password: `pre26`), then open the app and tap **Connect** (default IP: `192.168.4.1:81`)
2. **Bluetooth:** Switch to BLE mode in the app, tap **Scan**, and select your ESP32 or HC-05 device

---

## 🛡️ Safety Features

- **2-Second Watchdog** — if no command is received for 2 seconds, all motors and continuous joint movements are automatically stopped
- **Emergency Stop** — available in the app UI; halts all joints, motors, and autonomous mode instantly
- **WebSocket Disconnect Stop** — if the WebSocket client disconnects, an emergency stop is triggered automatically
- **Joint Angle Limits** — configurable min/max per joint (default: 10°–150° for most joints) enforced in firmware
- **Motor Acceleration Ramping** — prevents sudden jerks from instant speed changes
- **BLE Write Rate Limiting** — 50ms minimum interval between Bluetooth writes to prevent buffer overflow disconnects

---

## 📄 License

This project is for educational and personal use.
