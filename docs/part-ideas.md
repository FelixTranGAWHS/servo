# Servo part ideas: what real kits have, and what to add

Research notes from December 2026, for planning milestones 6–9 and later. Prices and kit contents vary by seller,
so treat the kit lists as "what's typical", not a sales ranking.

## What real kits contain

**Raspberry Pi robot kits.** The kit most often recommended for beginners is the CamJam EduKit #3. It's a good
picture of a "first Pi robot":
- a motor controller board that sits on the Pi's GPIO header, with screw terminals;
- two DC gear motors and wheels, and a ball caster;
- an ultrasonic distance sensor and a line-following sensor;
- a 4 × AA battery box for the motors (the Pi runs from a USB power bank);
- ten worksheets that walk from driving, to distance, to line following.

Other kits (Pimoroni Trilobot, SunFounder PiCar-X, pi-top) add a camera, servos for steering or a pan-tilt head,
encoder motors and more sensors.

**Arduino starter kits.** These usually contain:
- an Uno-class board, a breadboard, jumper wires and resistors;
- LEDs, RGB LEDs, push buttons and potentiometers;
- a light sensor (photoresistor), a temperature sensor and a piezo buzzer;
- a small servo, a DC motor with an H-bridge chip, a relay and a 16×2 LCD.

The official kit has a 15-project book, for example a "knock lock" and a "touch lamp".

**"37 sensor" kits** (they work with both Pi and Arduino) include:
- ultrasonic distance, PIR motion, and IR obstacle and line-tracking sensors;
- a temperature and humidity sensor (DHT11), sound and flame sensors, and tilt and vibration switches;
- a rotary encoder, a joystick and a relay;
- a real-time clock and an accelerometer/gyro (GY-521).

**School robotics structure kits** (VEX, Studica) include:
- aluminum C-channel and U-channel, flat beams, standoffs, axles and collars;
- gears (12, 36 and 60 teeth are common), sprockets and chain, rack and pinion;
- omni wheels, and claws or lift arms.

## What Servo has now (after milestone 5)

| Group | Parts |
|---|---|
| Structure | Plates (4 sizes), bricks (4 sizes), metal bars (2 sizes) |
| Motion | TT gear motor, wheel, free axle (can be driven in line by a motor), ball caster |
| Electronics | Servo Pi, Motor Driver (2 channels), Battery Pack (4 × AA or 2-cell Li-ion) |
| Electricity | Motor wires, driver signal wires, battery lead, power meter, burnt-pin pop-up, unlimited power |

## Ideas, grouped, with how hard each is to fake well

Difficulty: ★ = a day or less, ★★ = a few days, ★★★ = a milestone of its own.
"Code" is the gpiozero-style class students would use, so the Python view stays real.

### Sensors (milestone 7)
| Part | Like the real | Teaches | How Servo fakes it | Code | ★ |
|---|---|---|---|---|---|
| Distance sensor | HC-SR04 ultrasonic | measuring, if/else, stopping before walls | one raycast forward each step; cm reading with a little noise; max range 4 m | `DistanceSensor(echo=24, trigger=23)` | ★ |
| Line sensor | IR line follower | following a line, feedback loops | sample the floor's color under the sensor (needs floor tape/paint) | `LineSensor(4)` | ★★ |
| Color sensor | TCS34725-style | sorting, stopping at a colored line (Delivery Bot) | same floor sample, returns red/green/blue | `ColorSensor()` | ★★ |
| Button / bump switch | microswitch | inputs, events | contact between the switch and anything else | `Button(2)` | ★ |
| Light sensor | photoresistor | analog readings | brightness from the scene's lights at that spot | `LightSensor(18)` | ★★ |
| Tilt / accelerometer | GY-521 | angles, tip warning (validation goal: tip angle!) | read the body's rotation from Rapier | `Accelerometer()` | ★ |
| Wheel encoder | slotted-disc encoder | counting turns, driving exact distances | count the wheel's rotation from the joint | `RotaryEncoder(a=20, b=21)` | ★ |
| PIR motion | HC-SR501 | alarms | anything moving in a cone in front | `MotionSensor(4)` | ★★ |
| Camera | Pi camera | vision (later) | render a small image from the robot's view | later | ★★★ |

### Outputs
| Part | Teaches | How Servo fakes it | Code | ★ |
|---|---|---|---|---|
| LED (colors) | the first program everyone writes; GPIO limits (an LED is fine on a pin) | emissive glow; 10–20 mA in the power meter | `LED(17)`, `PWMLED(17)` | ★ |
| RGB LED | mixing colors, PWM | three emissive channels | `RGBLED(red=9, green=10, blue=11)` | ★ |
| Buzzer | sound, timing | Web Audio beep (works without the internet) | `Buzzer(3)`, `TonalBuzzer(3)` | ★ |
| OLED screen 128×64 | displays, text, I²C | canvas texture on the screen part | `oled.text('Hi', 0, 0)` | ★★ |
| Servo (SG90-style) | angles vs speed, arms, steering | position-controlled hinge (Rapier joint motor at a target angle) | `Servo(12)`, `AngularServo(12)` | ★★ |

### Motion and structure (milestone 6 and later)
| Part | Teaches | How Servo fakes it | ★ |
|---|---|---|---|
| Gear pairs (12/36/60 teeth) | ratio: speed ↔ torque, direction flips | ratio between two shafts (already planned, no teeth simulated) | ★★ |
| Upright mounting / angle bracket | building in 3D, vertical electronics plate | studs on any face (already planned) | ★★★ |
| Standoffs and spacers | mounting boards above a plate | a short part that holds a plate up off another | ★ |
| C-channel (hole grid, 3 sides) | strong frames | like the bar, with side walls | ★ |
| Omni wheel | strafing, holonomic drive | wheel with low sideways friction (anisotropic friction is hard in Rapier, so fake it with rollers or a friction trick) | ★★ |
| Sprocket and chain | moving power far away | same ratio trick as gears | ★★ |
| Claw / gripper | picking up the Delivery Bot block | a servo-driven pair of fingers | ★★ |
| Lift arm | arms, levers, torque | a hinge with a motor or servo | ★★ |
| Tank tread | rough ground | several small wheels in a row | ★★ |

### Electronics and power
| Part | Teaches | How Servo fakes it | ★ |
|---|---|---|---|
| Breadboard | prototyping, rows and rails | a part with clickable holes that join wires | ★★★ |
| Buck converter with voltage display | stepping voltage down | shows its output voltage; efficiency loss in the meter | ★ |
| Power switch | breaking a circuit | battery on/off (already in Properties): a real switch part | ★ |
| USB power bank | separate power for the Pi | a second battery that powers only the Pi | ★★ |
| Solar panel / wind turbine | renewable energy (stretch goal) | charges the battery depending on light or wind | ★★ |
| Fuse / current limit | over-current safety | the driver trips past 1.5 A per channel | ★ |

## Suggested order

1. **Milestone 6:** gears, plus upright mounting with an angle bracket and standoffs.
2. **Milestone 7:** distance sensor, color/line sensor, button, plus LED and buzzer (cheap and very motivating),
   and the live readout panel.
3. **Milestone 9 (Delivery Bot):** color sensor at the stop line, and a claw or a simple bucket to carry the block.
4. **Later:** servo, OLED, encoder, accelerometer (for the tip-angle validation), breadboard, camera.

## Notes from the research that matter for Servo

- **Motor driver choice.** A TT motor at 6 V draws about 0.16 A free and up to 1.5 A stalled (Adafruit's measurements).
  Old L298N-style drivers lose 2–3 V, which is half the battery on 4 × AA. That's why Servo's driver is MOSFET-style
  (0.3 V drop). The loss would make a good lesson later, if we add an "old driver" part.
- **GPIO limit.** About 16 mA per pin, and 50–100 mA for all pins together (sources disagree by model). Fine for an LED
  with a resistor, never for a motor.
- **Pi power.** A Pi 4 idles at about 2.85 W (0.57 A at 5 V). Plan for 3 A peaks. A 10 Ah power bank ran one for about 15 hours.
- **AA cells at robot currents** give much less than their label: about 1400 mAh at 0.5 A instead of 2900 mAh at
  25 mA. Their voltage sags, too. Servo uses 1500 mAh for the pack.
- **2-cell Li-ion packs:** 8.4 V full, 7.4 V nominal, 6.0 V empty, with much lower internal resistance (much less sag).

## Sources
- [Robotics for beginners: CamJam EduKit robot (Raspberry Pi Magazine)](https://magazine.raspberrypi.com/r//robotics-beginners/)
- [CamJam EduKit #3 Robotics (The Pi Hut)](https://thepihut.com/collections/camjam-edukit/products/camjam-edukit-3-robotics)
- [Best Raspberry Pi robot kits (RaspberryTips)](https://raspberrytips.com/best-raspberry-pi-robots-kits/?al=1)
- [Arduino Starter Kit (Mouser)](https://www.mouser.in/arduino-starter-kit)
- [Best Arduino starter kits (Popular Science)](https://www.popsci.com/best-arduino-starter-kits/)
- [Gravity 37 sensor set (DFRobot)](https://wiki.dfrobot.com/kit0150/)
- [37-in-1 sensor kit contents (Makers Electronics)](https://makerselectronics.com/ar/product/37-in-1-sensor-module-board-set-kit-for-arduino/)
- [Studica Robotics Classroom Kit parts list](https://www.studica.com/images/uploaded/70405-Studica-Robotics-Classroom-Kit.pdf)
- [VEX kit contents (SJSU)](https://phones.sjsu.edu/e10/docs/Vex_Kit_Contents.pdf)
- [DC Gearbox "TT" Motor measurements (Adafruit)](https://www.adafruit.com/products/3777)
- [Motor driver voltage drop comparison (Zbotic)](https://zbotic.in/motor-driver-voltage-current-rating-how-to-choose-safely/)
- [Raspberry Pi GPIO max current (element14)](https://community.element14.com/products/raspberry-pi/f/forum/19953/raspberry-pi-gpio-pin-max-current)
- [Pi current limits (Practical Python Programming for IoT)](https://subscription.packtpub.com/book/iot-and-hardware/9781838982461/8/ch08lvl1sec92/factoring-in-the-raspberry-pi-s-current-limits)
- [Pi 4 power measurements (RasPi.TV)](https://raspi.tv/2019/how-much-power-does-the-pi4b-use-power-measurements)
- [Battery-powered Pi (element14)](https://community.element14.com/products/raspberry-pi/f/forum/18536/battery-powered-pi)
- [AA battery tests (PowerStream)](https://powerstream.com/AA-tests.htm)
- [Comparison of AA chemistries (BudgetLightForum)](https://budgetlightforum.com/t/comparison-of-aa-battery-chemistries/20290)
- [2S Li-ion battery notes (NHRL wiki)](https://wiki.nhrl.io/wiki/index.php/Batteries)
