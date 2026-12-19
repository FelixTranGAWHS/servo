# Servo — Project Guide for Claude Code

## What Servo is
Servo is a beginner-friendly **virtual robotics lab**. Students build robots from snap-together parts, wire electronics (controller, sensors, motors, power), and program them with **block coding or Python**, all in a 3D physics simulation.

**Mission:** close the gap between aspiring engineers and lack of resources. No hardware is needed, there are unlimited saves, and nobody has to take a robot apart to build the next one.

**First audience:** a high school engineering class running a one-period (45–55 min) standalone activity.

## Target machines
- **Development:** MacBook (Apple Silicon, M5), VS Code + Claude Code.
- **Deployment:** school Windows x64 desktops, **dual monitors**, strong CPUs (they run SolidWorks).
- Must build a **Windows installer** (electron-builder via GitHub Actions). Mac build is for development.
- Performance should be checked against school PCs, not only the Mac.

## Tech stack
- Electron + electron-vite + **TypeScript**
- **Three.js** for rendering
- **Rapier** (`@dimforge/rapier3d-compat`) for physics
- **Blockly** for block coding
- **Pyodide** for running student Python (later milestone)
- Git and GitHub (private repo)

Keep the stack as listed. Don't add frameworks (React and so on) unless asked.

## Core concepts

### Parts
Every part has a mesh, mass, center of mass, collider, and connection points. Part categories:
- **Structure:** chassis plates, beams, brackets (stud grid, LEGO-like)
- **Controller:** a Pi-like board with numbered GPIO pins
- **Actuators:** DC motors (with torque limit), servos, wheels
- **Sensors:** distance, color, button, sound, camera (later)
- **Power:** battery packs (voltage + capacity), solar panel, wind turbine (later)
- **Output:** LED, buzzer

### Mates (connections)
Use SolidWorks-style names, since students already know SolidWorks:
- **Fixed / coincident:** rigid snap on the stud grid
- **Hinge / revolute:** rotates on one axis (motor shafts, arms)
- **Concentric:** wheel on axle
Show a ghost preview where a part will snap. Mates become Rapier joints when simulation runs.

### Physics
- Gravity on, every part has mass and center of mass.
- Toggleable **center-of-mass marker** for the whole robot.
- Motors have torque limits, so heavy robots struggle on ramps.
- Wheel friction matters.

### Electricity (keep it simple, no real circuit simulation)
- Wires connect pins and terminals. They glow or animate when current flows.
- **Power budget meter:** battery voltage, current draw, estimated time left.
- Safe-to-fail mistakes: e.g. a motor wired straight to a GPIO pin "burns out" the pin, with a pop-up explaining why a motor driver is needed.
- **Unlimited power toggle** for beginners.

### Coding
- Block coding (Blockly) with a **"show Python" view** that displays the equivalent Python.
- Python API styled like real Raspberry Pi code (`gpiozero`-like), e.g. `Motor(forward=17, backward=18)`, `DistanceSensor(echo=24, trigger=23)`.
- Live sensor readout panel.

### UI layout (dual monitor)
- **Window 1:** 3D build and simulation view, with a part tree sidebar (like SolidWorks FeatureManager).
- **Window 2:** code editor, wiring view, sensor readouts, power meter.
- Must also work on one monitor (panels docked).

### Saves
Unlimited saves. Shareable save files so a teacher can hand out a half-built starter robot.

## Milestones (build in order, each fully working and committed before the next)
1. Floor and a box that falls onto it, with orbit camera
2. Two parts mated together (fixed mate on stud grid, ghost preview)
3. Motor that spins a wheel (hinge mate, torque limit), a robot that drives
4. Block code drives the motor (Blockly → simulation)
5. Battery and power budget meter, wires between pins
6. Sensors: distance and color, with live readouts
7. Save and load, starter files
8. **Delivery Bot mission:** carry a block from A to B, stop at a colored line, stay within power budget, scored by fewest parts / least energy
9. Python view (Pyodide), dual-monitor second window
10. Windows installer via GitHub Actions
Stretch: STL/STEP import from SolidWorks as custom parts with mass, solar/wind power, robot arms, camera sensor.

## Validation goal
Later, a matching **real robot** (Raspberry Pi + DC motors + battery) will be built and compared against its Servo version: drive distance over time, battery life, tip angle. Physics settings will be tuned to match. Keep physics constants (friction, motor torque, battery drain) in **one config file** so they're easy to tune.

## How to work with me (Felix)
- I'm an engineering applicant learning as I build. **Briefly explain what you wrote and why** after each feature, in plain language.
- Work one milestone at a time. Don't start the next one until I confirm the current one works.
- Suggest a git commit message when a milestone works.
- Keep code organized: separate folders for parts, physics, electricity, coding, and UI. Avoid giant files.
- If something will be hard (joints jittering, physics instability), tell me up front and propose the simplest approach.
