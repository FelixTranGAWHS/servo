# Servo's Python library, loaded before the student's program (see worker.ts). It looks like the real Raspberry Pi's:
#   from gpiozero import Motor, LED, Button, Buzzer, DistanceSensor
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


gpiozero = types.ModuleType("gpiozero")
gpiozero.Motor, gpiozero.LED, gpiozero.Button, gpiozero.Buzzer, gpiozero.DistanceSensor = Motor, LED, Button, Buzzer, DistanceSensor
servo = types.ModuleType("servo")
servo.Motor, servo.LED, servo.Button, servo.Buzzer, servo.DistanceSensor = Motor, LED, Button, Buzzer, DistanceSensor
servo.ColorSensor, servo.sleep = ColorSensor, sleep
gpiozero.MotionSensor = servo.MotionSensor = MotionSensor
sys.modules["gpiozero"] = gpiozero
sys.modules["servo"] = servo
