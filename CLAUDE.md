# Servo — Project Guide for Claude Code

## What Servo is
Servo is a beginner-friendly **virtual robotics lab**. Students build robots from snap-together parts, wire electronics (controller, sensors, motors, power), and program them with **block coding or Python**, all in a 3D physics simulation.

**Main focus:** a general engineering-project builder (like Tinkercad, plus electronics and code). Robotics is one feature, not the whole app. The **Raspberry Pi** is the centerpiece: most projects start from a Pi and connect parts to it (sensors, screens, LEDs, buzzers, motors). Keep part, wiring and coding systems general. Don't build them around "a robot that drives".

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

### Brands and copying
Servo's parts are inspired by real kits (LEGO, VEX, Raspberry Pi) but are our own designs:
- No brand names or logos on parts or in the UI (no "VEX", "LEGO", Raspberry Pi logo). Use our own names, e.g. "Servo Pi board".
- Never import a company's CAD files or 3D models as parts. Model our own.
- Generic ideas are fine: stud grid, hole-grid metal channel, omni wheels, gears, a Pi-like pin layout and gpiozero-style code.

### Keep a lighter version possible
A lighter build may come later (a browser version, or a slimmer desktop shell for weaker computers). To keep that cheap:
- Only `src/main/` may use Electron or Node. Everything in `src/renderer/` (parts, physics, coding, UI) must be plain browser code.
- Desktop-only features (file save/load, the second window) go through one small platform file in the renderer, so a lighter build can swap in browser versions (download/upload, docked panels).
- Settings that cost performance (pixel ratio, antialiasing, shadows, physics substeps) live in one place so they can be turned down.

## Core concepts

### Parts
Every part has a mesh, mass, center of mass, collider, and connection points. Part categories:
- **Structure:** plates in several sizes, bricks (risers, spacers, walls) and metal bars with a hole grid (stud grid, LEGO-like). Later: upright mounting on any face, brackets, chain and sprockets, lift arms, claws.
- **Gears:** gear pairs on parallel shafts with a ratio (small drives big = slower, more torque, opposite direction). Faked as a ratio between shafts, not simulated teeth, so they stay stable.
- **Wheels and axles:** motor-driven wheels, free-spinning axles, later omni wheels. A motor alone spins its own body around the wheel (reaction torque), so a drivable robot needs a chassis touching the ground at 3+ points.
- **Controller:** student picks a board: Raspberry Pi-like, Arduino-like, or a generic board, each with numbered pins. All are coded in Python or blocks.
- **Electronics:** breadboard, voltage regulator (buck converter with a voltage display), OLED screen. These mount onto stud plates like in a real LEGO + Pi robot.
- **Actuators:** DC motors (with torque limit, e.g. yellow TT gear motor), servos, wheels, robot arms
- **Sensors:** distance, color, button, sound, camera (later)
- **Power:** battery packs (voltage + capacity), solar panel, wind turbine (later)
- **Output:** LED, buzzer

### Mates (connections)
Use SolidWorks-style names, since students already know SolidWorks:
- **Fixed / coincident:** rigid snap on the stud grid, on any face (plates can stand upright, like a vertical baseplate holding the electronics)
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
6. Gears: gear pairs with ratios (speed ↔ torque), and upright mounting on any face
7. Sensors: distance and color, with live readouts
8. Save and load, starter files
9. **Delivery Bot mission:** carry a block from A to B, stop at a colored line, stay within power budget, scored by fewest parts / least energy
10. Python view (Pyodide), dual-monitor second window
11. Windows installer via GitHub Actions
Stretch: STL/STEP import from SolidWorks as custom parts with mass, solar/wind power, robot arms, camera sensor.

## Validation goal
Later, a matching **real robot** (Raspberry Pi + DC motors + battery) will be built and compared against its Servo version: drive distance over time, battery life, tip angle. Physics settings will be tuned to match. Keep physics constants (friction, motor torque, battery drain) in **one config file** so they're easy to tune.

## How to work with me (Felix)
- I'm an engineering applicant learning as I build. **Briefly explain what you wrote and why** after each feature, in plain language.
- Work one milestone at a time. Don't start the next one until I confirm the current one works.
- Suggest a git commit message when a milestone works.
- Keep code organized: separate folders for parts, physics, electricity, coding, and UI. Avoid giant files.
- If something will be hard (joints jittering, physics instability), tell me up front and propose the simplest approach.
