# Servo's Python library, loaded before the student's program (see worker.ts). It looks like the real Raspberry Pi's:
#   from gpiozero import Motor, LED, Button, Buzzer, MotionSensor, LightSensor, LineSensor, DistanceSensor, AngularServo
#   from servo import ColorSensor        # gpiozero has no color sensor: this one is Servo's
#   from time import sleep
# The classes set the Servo Pi's GPIO pins and read its sensors through _servo, the worker's JavaScript side.

import sys
import time
import types

import _servo
from pyodide.ffi import run_sync


def _wait(seconds):
    """Pauses the program; the robot keeps moving, and fresh sensor readings (and Stop) get through meanwhile."""
    run_sync(_servo.sleep(seconds))


def sleep(seconds):
    if isinstance(seconds, bool) or not isinstance(seconds, (int, float)) or seconds < 0:
        raise ValueError(f"sleep needs a number of seconds (0 or more), but it was {seconds!r}")
    _wait(seconds)


time.sleep = sleep


def _pin(pin, name):
    if isinstance(pin, bool) or not isinstance(pin, int) or not 2 <= pin <= 27:
        raise ValueError(f"{name} must be a GPIO pin number from 2 to 27, but it was {pin!r}")
    return pin


def _speed(speed):
    if isinstance(speed, bool) or not isinstance(speed, (int, float)) or not 0 <= speed <= 1:
        raise ValueError(f"speed must be a number from 0 (stopped) to 1 (full speed), but it was {speed!r}")
    return speed


def _fresh():
    """A sensor read lets the latest readings in first, so even `while sensor.distance > 0.3: pass` sees the robot move."""
    run_sync(_servo.tick())


class Motor:
    """A DC motor on a Motor Driver: Motor(forward=17, backward=18)."""

    def __init__(self, forward, backward, **_):
        self._f = _pin(forward, "forward")
        self._b = _pin(backward, "backward")

    def forward(self, speed=1):
        _servo.set_pin(self._b, 0)
        _servo.set_pin(self._f, _speed(speed))

    def backward(self, speed=1):
        _servo.set_pin(self._f, 0)
        _servo.set_pin(self._b, _speed(speed))

    def stop(self):
        _servo.set_pin(self._f, 0)
        _servo.set_pin(self._b, 0)


class LED:
    """An LED on a GPIO pin: LED(4)."""

    def __init__(self, pin, **_):
        self._pin = _pin(pin, "LED pin")

    def on(self):
        _servo.set_pin(self._pin, 1)

    def off(self):
        _servo.set_pin(self._pin, 0)

    def toggle(self):
        _servo.set_pin(self._pin, 0 if self.is_lit else 1)

    @property
    def is_lit(self):
        return _servo.pin(self._pin) > 0


class OutputDevice(LED):
    """A Relay (or anything switched on and off) on a GPIO pin: OutputDevice(17). on() switches its Fan or Water Pump on."""

    def __init__(self, pin, **_):
        self._pin = _pin(pin, "OutputDevice pin")

    @property
    def is_active(self):
        return self.is_lit

    @property
    def value(self):
        return 1 if self.is_lit else 0

    @value.setter
    def value(self, v):
        self.on() if v else self.off()


class TemperatureSensor:
    """A Temperature Sensor on a GPIO pin: TemperatureSensor(4). .temperature is in °C."""

    def __init__(self, pin, **_):
        self._pin = _pin(pin, "TemperatureSensor pin")
        if not _servo.has_temp(self._pin):
            raise ValueError(
                f"No Temperature Sensor is wired to GPIO {self._pin}. Right-click your sensor and choose Properties to see its pin."
            )

    @property
    def temperature(self):
        _fresh()
        return _servo.temperature(self._pin)


class _Clock:
    """The clock: clock.hour is the time of day in hours (7.5 is 7:30), clock.minute the minutes. The ☀ Light panel's, or a story's."""

    @property
    def hour(self):
        _fresh()
        return _servo.hour()

    @property
    def minute(self):
        return int((self.hour % 1) * 60)


clock = _Clock()


class MCP3008:
    """The MCP3008 chip: a Pi has no analog pins, so knobs and joysticks go through its 8 channels. MCP3008(channel=0).value is 0 to 1."""

    def __init__(self, channel=0, **_):
        if isinstance(channel, bool) or not isinstance(channel, int) or not 0 <= channel <= 7:
            raise ValueError(f"channel must be a number from 0 to 7, but it was {channel!r}")
        if not _servo.has_adc():
            raise ValueError("No MCP3008 chip: add one (Parts › Advanced electronics). A Pi can't read a knob on its own.")
        self._channel = channel

    @property
    def value(self):
        _fresh()
        return _servo.analog(self._channel)


class OLED:
    """An OLED Screen on the I2C pins, so it needs no pin numbers: OLED().show('Hi'). print() shows on it too."""

    def __init__(self, **_):
        pass

    def show(self, text):
        """Big text, as big as fits. Use \\n for more lines. Shows until the next show() or print()."""
        _servo.screen(str(text))

    def clear(self):
        _servo.screen("")


class RGBLED:
    """An RGB LED on three GPIO pins: RGBLED(red=9, green=10, blue=11). .color = (1, 0, 1) mixes red and blue: purple."""

    def __init__(self, red, green, blue, **_):
        self._pins = (_pin(red, "red pin"), _pin(green, "green pin"), _pin(blue, "blue pin"))

    @property
    def color(self):
        return tuple(_servo.pin(p) for p in self._pins)

    @color.setter
    def color(self, value):
        try:
            parts = [float(v) for v in value]
        except TypeError:
            parts = []
        if len(parts) != 3 or not all(0 <= v <= 1 for v in parts):
            raise ValueError(f"color must be three numbers from 0 to 1, like (1, 0, 0) for red, but it was {value!r}")
        for p, v in zip(self._pins, parts):
            _servo.set_pin(p, v)

    def on(self):
        self.color = (1, 1, 1)

    def off(self):
        self.color = (0, 0, 0)

    @property
    def is_lit(self):
        return any(v > 0 for v in self.color)


class Button:
    """A Push Button on a GPIO pin: Button(5). .is_pressed is True while it's held down (click it, or hold B, during Play)."""

    def __init__(self, pin, **_):
        self._pin = _pin(pin, "Button pin")
        if not _servo.has_button(self._pin):
            raise ValueError(
                f"No Push Button is wired to GPIO {self._pin}. Right-click your button and choose Properties to see its pin."
            )

    @property
    def is_pressed(self):
        _fresh()
        return _servo.button(self._pin)

    def _wait_until(self, pressed, timeout):
        end = None if timeout is None else time.monotonic() + timeout
        while self.is_pressed != pressed:
            if end is not None and time.monotonic() >= end:
                return False
            _wait(0.01)
        return True

    def wait_for_press(self, timeout=None):
        """Waits until it's pressed (or timeout seconds pass). True if it was pressed."""
        return self._wait_until(True, timeout)

    def wait_for_release(self, timeout=None):
        return self._wait_until(False, timeout)


class LineSensor:
    """An infrared Line Sensor on a GPIO pin, looking down: LineSensor(17). .line_detected is True while it's over a dark line."""

    def __init__(self, pin, **_):
        self._pin = _pin(pin, "LineSensor pin")
        if not _servo.has_line(self._pin):
            raise ValueError(
                f"No Line Sensor is wired to GPIO {self._pin}. Right-click your sensor and choose Properties to see its pin."
            )

    @property
    def line_detected(self):
        _fresh()
        return _servo.line(self._pin)

    @property
    def value(self):
        return 1 if self.line_detected else 0

    def _wait_until(self, line, timeout):
        end = None if timeout is None else time.monotonic() + timeout
        while self.line_detected != line:
            if end is not None and time.monotonic() >= end:
                return False
            _wait(0.01)
        return True

    def wait_for_line(self, timeout=None):
        """Waits until it's over a line (or timeout seconds pass). True if it is."""
        return self._wait_until(True, timeout)

    def wait_for_no_line(self, timeout=None):
        """Waits until it's off the line (or timeout seconds pass). True if it is."""
        return self._wait_until(False, timeout)


class MotionSensor:
    """A PIR Motion Sensor on a GPIO pin: MotionSensor(4). .motion_detected is True while it sees a person or animal move."""

    def __init__(self, pin, **_):
        self._pin = _pin(pin, "MotionSensor pin")
        if not _servo.has_motion(self._pin):
            raise ValueError(
                f"No Motion Sensor is wired to GPIO {self._pin}. Right-click your sensor and choose Properties to see its pin."
            )

    @property
    def motion_detected(self):
        _fresh()
        return _servo.motion(self._pin)

    @property
    def value(self):
        return 1 if self.motion_detected else 0

    def _wait_until(self, motion, timeout):
        end = None if timeout is None else time.monotonic() + timeout
        while self.motion_detected != motion:
            if end is not None and time.monotonic() >= end:
                return False
            _wait(0.01)
        return True

    def wait_for_motion(self, timeout=None):
        """Waits until it sees movement (or timeout seconds pass). True if it did."""
        return self._wait_until(True, timeout)

    def wait_for_no_motion(self, timeout=None):
        return self._wait_until(False, timeout)


class LightSensor:
    """A Light Sensor (LDR) on a GPIO pin: LightSensor(18). .value is 0 (dark) to 1 (bright); .light_detected is True above threshold."""

    def __init__(self, pin, threshold=0.1, **_):
        self._pin = _pin(pin, "LightSensor pin")
        if not _servo.has_light(self._pin):
            raise ValueError(
                f"No Light Sensor is wired to GPIO {self._pin}. Right-click your sensor and choose Properties to see its pin."
            )
        if not 0 <= threshold <= 1:
            raise ValueError(f"threshold must be from 0 (dark) to 1 (bright), but it was {threshold}")
        self.threshold = threshold

    @property
    def value(self):
        _fresh()
        return _servo.light(self._pin)

    @property
    def light_detected(self):
        return self.value > self.threshold

    def _wait_until(self, light, timeout):
        end = None if timeout is None else time.monotonic() + timeout
        while self.light_detected != light:
            if end is not None and time.monotonic() >= end:
                return False
            _wait(0.01)
        return True

    def wait_for_light(self, timeout=None):
        """Waits until it's light (or timeout seconds pass). True if it got light."""
        return self._wait_until(True, timeout)

    def wait_for_dark(self, timeout=None):
        return self._wait_until(False, timeout)


class Buzzer:
    """An active Buzzer on a GPIO pin: Buzzer(6). on() and off(), or beep(on_time, off_time, n), which goes on by itself."""

    def __init__(self, pin, **_):
        self._pin = _pin(pin, "Buzzer pin")

    def on(self):
        _servo.stop_beep(self._pin)
        _servo.set_pin(self._pin, 1)

    def off(self):
        _servo.stop_beep(self._pin)
        _servo.set_pin(self._pin, 0)

    def toggle(self):
        if self.is_active:
            self.off()
        else:
            self.on()

    def beep(self, on_time=1, off_time=1, n=None):
        _servo.beep(self._pin, on_time, off_time, n)

    @property
    def is_active(self):
        return _servo.pin(self._pin) > 0


class DistanceSensor:
    """An ultrasonic Distance Sensor: DistanceSensor(echo=24, trigger=23). .distance is in meters, up to max_distance."""

    def __init__(self, echo, trigger, max_distance=1, **_):
        self._echo = _pin(echo, "echo")
        trigger = _pin(trigger, "trigger")
        self._max = max_distance
        if _servo.trigger_of(self._echo) != trigger:
            raise ValueError(
                f"No Distance Sensor is wired with its echo on GPIO {self._echo} and trigger on GPIO {trigger}. "
                "Right-click your sensor and choose Properties to see its pins."
            )

    @property
    def distance(self):
        _fresh()
        d = _servo.distance(self._echo)
        return self._max if d is None else min(self._max, d)


class ColorSensor:
    """The Color Sensor on the I2C pins (no pin numbers). .color is a name like 'red'; .rgb is (r, g, b), 0-255 each."""

    def __init__(self):
        if not _servo.has_color():
            raise RuntimeError("No Color Sensor is plugged in. Add one from Electronics: it wires itself to the Servo Pi.")

    @property
    def color(self):
        _fresh()
        return _servo.color()

    @property
    def rgb(self):
        _fresh()
        return tuple(_servo.rgb())


class AngularServo:
    """A Servo Motor on a GPIO pin: AngularServo(8, min_angle=0, max_angle=180). Set .angle and it turns there and holds.

    Like gpiozero, angles go from -90 to 90 unless you give min_angle and max_angle. Its pin sends a pulse every 20 ms,
    1 ms long for min_angle up to 2 ms for max_angle.
    """

    def __init__(self, pin, initial_angle=0.0, min_angle=-90, max_angle=90, **_):
        self._pin = _pin(pin, "AngularServo pin")
        for name, v in (("min_angle", min_angle), ("max_angle", max_angle)):
            if isinstance(v, bool) or not isinstance(v, (int, float)):
                raise ValueError(f"{name} must be a number, but it was {v!r}")
        if min_angle == max_angle:
            raise ValueError("min_angle and max_angle must be different")
        self._min, self._max = min_angle, max_angle
        self._angle = None
        self.angle = initial_angle  # like gpiozero, it goes there at once (None: it waits)

    @property
    def angle(self):
        return self._angle

    @angle.setter
    def angle(self, a):
        if a is None:
            self._angle = None
            _servo.set_pin(self._pin, 0)
            return
        lo, hi = min(self._min, self._max), max(self._min, self._max)
        if isinstance(a, bool) or not isinstance(a, (int, float)) or not lo <= a <= hi:
            hint = ". For 0 to 180, make it with AngularServo(pin, min_angle=0, max_angle=180)" if hi == 90 else ""
            raise ValueError(f"AngularServo angle must be from {lo} to {hi}, but it was {a!r}{hint}")
        self._angle = a
        _servo.set_pin(self._pin, (1 + (a - self._min) / (self._max - self._min)) / 20)  # 1-2 ms of every 20 ms

    def min(self):
        self.angle = self._min

    def mid(self):
        self.angle = (self._min + self._max) / 2

    def max(self):
        self.angle = self._max

    def detach(self):
        """Stops the pulses: the servo goes limp (like angle = None)."""
        self.angle = None


class Claw(AngularServo):
    """A Claw: a gripper worked by its own little servo on one pin. open() spreads its jaws (90°), close() shuts them (0°)."""

    def __init__(self, pin, **_):
        super().__init__(pin, initial_angle=90, min_angle=0, max_angle=180)

    def open(self):
        self.angle = 90

    def close(self):
        self.angle = 0


class Servo:
    """A Continuous Servo on a GPIO pin, like gpiozero's Servo: set .value from -1 (full backward) to 1 (full forward); 0 stops.

    Its pin sends the same pulses as an AngularServo's: 1 ms is -1, 1.5 ms is 0, 2 ms is 1.
    """

    def __init__(self, pin, initial_value=0.0, **_):
        self._pin = _pin(pin, "Servo pin")
        self._value = None
        self.value = initial_value

    @property
    def value(self):
        return self._value

    @value.setter
    def value(self, v):
        if v is None:
            self._value = None
            _servo.set_pin(self._pin, 0)
            return
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not -1 <= v <= 1:
            raise ValueError(f"Servo value must be from -1 (full backward) to 1 (full forward), but it was {v!r}")
        self._value = v
        _servo.set_pin(self._pin, (1.5 + v / 2) / 20)  # 1-2 ms of every 20 ms

    def min(self):
        self.value = -1

    def mid(self):
        self.value = 0

    def max(self):
        self.value = 1

    def detach(self):
        """Stops the pulses: it goes limp (like value = None)."""
        self.value = None


class Stepper:
    """A Stepper Motor on a GPIO pin: Stepper(17).step(200) turns it exactly one turn (200 steps) and waits until it's there.

    step(-50) turns it back a quarter turn. .position is the step it's at (0 where it started).
    """

    def __init__(self, pin, **_):
        self._pin = _pin(pin, "Stepper pin")
        self._at = 0
        _servo.set_pin(self._pin, 0)

    def step(self, steps=1):
        if isinstance(steps, bool) or not isinstance(steps, int):
            raise ValueError(f"steps must be a whole number (200 is one turn), but it was {steps!r}")
        self._at += steps
        _servo.set_pin(self._pin, self._at)
        sleep(abs(steps) / _servo.stepper_rate)  # it steps at a set rate: wait until it's there

    @property
    def position(self):
        return self._at


class WheelEncoder:
    """A Wheel Encoder on a GPIO pin, against a Gear Motor: .steps counts the motor's turns, 20 steps a turn.

    It counts up whichever way the motor turns (one light gate can't tell). reset() starts again from 0.
    """

    def __init__(self, pin, **_):
        self._pin = _pin(pin, "WheelEncoder pin")
        if not _servo.has_encoder(self._pin):
            raise RuntimeError(f"No Wheel Encoder is wired to GPIO {self._pin}. Right-click it and choose Properties to see its pin.")
        self._zero = 0

    @property
    def steps(self):
        _fresh()
        return _servo.encoder(self._pin) - self._zero

    def reset(self):
        _fresh()
        self._zero = _servo.encoder(self._pin)


class LinearActuator:
    """A Linear Actuator on a GPIO pin: extend() pushes its top out, retract() pulls it in, .position = 0.5 goes halfway.

    It moves slowly (about 2 cm a second) and its screw holds it there. Its pin sends servo pulses: 1 ms in, 2 ms out.
    """

    def __init__(self, pin, **_):
        self._pin = _pin(pin, "LinearActuator pin")
        self._at = None

    @property
    def position(self):
        return self._at

    @position.setter
    def position(self, v):
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 <= v <= 1:
            raise ValueError(f"LinearActuator position must be from 0 (in) to 1 (all the way out), but it was {v!r}")
        self._at = v
        _servo.set_pin(self._pin, (1 + v) / 20)  # 1-2 ms of every 20 ms

    def extend(self):
        self.position = 1

    def retract(self):
        self.position = 0


class Solenoid:
    """A Solenoid on a GPIO pin: on() pushes its plunger out at once, off() lets its spring pull it back in."""

    def __init__(self, pin, **_):
        self._pin = _pin(pin, "Solenoid pin")
        _servo.set_pin(self._pin, 0)

    def on(self):
        _servo.set_pin(self._pin, 1)

    def off(self):
        _servo.set_pin(self._pin, 0)

    @property
    def is_active(self):
        return _servo.pin(self._pin) > 0


gpiozero = types.ModuleType("gpiozero")
gpiozero.Motor, gpiozero.LED, gpiozero.Button, gpiozero.Buzzer, gpiozero.DistanceSensor = Motor, LED, Button, Buzzer, DistanceSensor
servo = types.ModuleType("servo")
servo.Motor, servo.LED, servo.Button, servo.Buzzer, servo.DistanceSensor = Motor, LED, Button, Buzzer, DistanceSensor
servo.ColorSensor, servo.sleep = ColorSensor, sleep
gpiozero.MotionSensor = servo.MotionSensor = MotionSensor
gpiozero.LightSensor = servo.LightSensor = LightSensor
gpiozero.LineSensor = servo.LineSensor = LineSensor
gpiozero.RGBLED = servo.RGBLED = RGBLED
gpiozero.MCP3008 = servo.MCP3008 = MCP3008
gpiozero.OutputDevice = servo.OutputDevice = OutputDevice
servo.TemperatureSensor = TemperatureSensor
servo.clock = clock
servo.OLED = OLED
oled = types.ModuleType("oled")
oled.OLED = OLED
sys.modules["oled"] = oled
gpiozero.AngularServo = servo.AngularServo = AngularServo
servo.Claw = Claw
gpiozero.Servo = servo.Servo = Servo
servo.Stepper = Stepper
servo.LinearActuator, servo.Solenoid, servo.WheelEncoder = LinearActuator, Solenoid, WheelEncoder
sys.modules["gpiozero"] = gpiozero
sys.modules["servo"] = servo
