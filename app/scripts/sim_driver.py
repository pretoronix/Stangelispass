"""Drives the app in the iOS simulator with AXe and prepares data in the LOCAL database.

Used by sim-test.py. Python standard library only.
"""

import json
import os
import re
import shutil
import struct
import subprocess
import tempfile
import time

BUNDLE_ID = "com.stangelispass.app"
DB_PREFIX = "supabase_db_"


class CheckFailed(AssertionError):
    pass


def run(*args, stdin=None, timeout=60):
    done = subprocess.run(
        args, input=stdin, capture_output=True, text=True, timeout=timeout
    )
    if done.returncode != 0:
        raise RuntimeError(f"{' '.join(args[:4])}: {(done.stderr or done.stdout).strip()[-600:]}")
    return done.stdout


class Database:
    """psql inside the local Supabase container; there is no way to pass a remote host."""

    def __init__(self, container=None):
        names = [n for n in run("docker", "ps", "--format", "{{.Names}}").split() if n.startswith(DB_PREFIX)]
        if container:
            names = [n for n in names if n == container]
        if len(names) != 1:
            raise SystemExit(f"Need exactly one running local Supabase database ({DB_PREFIX}*), found: {names or 'none'}")
        self.container = names[0]

    def sql(self, text):
        return run(
            "docker", "exec", "-i", self.container,
            "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt", "--single-transaction",
            stdin=text,
        ).strip()


class Element:
    def __init__(self, node):
        frame = node.get("frame") or {}
        self.label = node.get("AXLabel") or ""
        self.value = str(node.get("AXValue") or "")
        self.id = node.get("AXUniqueId") or ""
        self.type = node.get("type") or ""
        self.enabled = node.get("enabled", True)
        self.x, self.y = frame.get("x", 0), frame.get("y", 0)
        self.w, self.h = frame.get("width", 0), frame.get("height", 0)

    @property
    def center(self):
        return self.x + self.w / 2, self.y + self.h / 2

    def __repr__(self):
        return f"{self.type} {self.label!r} #{self.id} @{round(self.x)},{round(self.y)} {round(self.w)}x{round(self.h)}"


class Simulator:
    def __init__(self, name, shots):
        devices = json.loads(run("xcrun", "simctl", "list", "devices", "-j"))["devices"]
        found = [d for group in devices.values() for d in group if name in (d["name"], d["udid"])]
        if len(found) != 1:
            raise SystemExit(f"Need exactly one simulator called {name!r}, found {len(found)}")
        self.udid, self.shots = found[0]["udid"], shots
        self.axe = os.environ.get("AXE") or shutil.which("axe")
        if not self.axe:
            raise SystemExit("AXe is missing: install it (github.com/cameroncooke/AXe) or set AXE=/path/to/axe")
        if found[0]["state"] != "Booted":
            run("xcrun", "simctl", "boot", self.udid)
        run("xcrun", "simctl", "bootstatus", self.udid, "-b", timeout=300)
        self.refuse_remote_backend()

    def refuse_remote_backend(self):
        """The tests write data: the installed build must talk to this machine only."""
        app = run("xcrun", "simctl", "get_app_container", self.udid, BUNDLE_ID, "app").strip()
        with open(os.path.join(app, "main.jsbundle"), "rb") as file:
            bundle = file.read()
        if b"http://127.0.0.1:54321" not in bundle or re.search(rb"https://[a-z]{20}\.supabase\.co", bundle):
            raise SystemExit("The installed build does not use the local Supabase. Build it with scripts/sim-build.sh.")

    # --- app -------------------------------------------------------------
    def stop(self):
        subprocess.run(["xcrun", "simctl", "terminate", self.udid, BUNDLE_ID], capture_output=True)

    def launch(self):
        self.stop()
        run("xcrun", "simctl", "launch", self.udid, BUNDLE_ID)

    def reinstall(self):
        """The same build on a phone that has never seen it. iOS keeps the keychain of a deleted app."""
        with tempfile.TemporaryDirectory() as folder:
            installed = run("xcrun", "simctl", "get_app_container", self.udid, BUNDLE_ID, "app").strip()
            copy = shutil.copytree(installed, os.path.join(folder, os.path.basename(installed)), symlinks=True)
            self.stop()
            run("xcrun", "simctl", "uninstall", self.udid, BUNDLE_ID)
            run("xcrun", "simctl", "keychain", self.udid, "reset")
            run("xcrun", "simctl", "install", self.udid, copy, timeout=180)

    def running(self):
        jobs = run("xcrun", "simctl", "spawn", self.udid, "launchctl", "list")
        return any(BUNDLE_ID in line and line.split()[0] != "-" for line in jobs.splitlines())

    def open_url(self, url):
        run("xcrun", "simctl", "openurl", self.udid, url)

    def text_size(self, size):
        run("xcrun", "simctl", "ui", self.udid, "content_size", size)

    # --- reading ---------------------------------------------------------
    def elements(self):
        for attempt in range(3):
            try:
                tree = json.loads(run(self.axe, "describe-ui", "--udid", self.udid))
                break
            except (RuntimeError, ValueError):
                if attempt == 2:
                    raise
                time.sleep(0.5)
        found = []

        def walk(node):
            if isinstance(node, list):
                for child in node:
                    walk(child)
                return
            found.append(Element(node))
            walk(node.get("children") or [])

        walk(tree)
        return found

    def find(self, *, id=None, label=None, match=None):
        for element in self.elements():
            if id is not None and element.id != id:
                continue
            if label is not None and element.label != label:
                continue
            if match is not None and not re.search(match, element.label):
                continue
            return element
        return None

    def wait(self, timeout=12, **selector):
        deadline = time.monotonic() + timeout
        while True:
            element = self.find(**selector)
            if element:
                return element
            if time.monotonic() > deadline:
                raise CheckFailed(f"not on screen after {timeout} s: {selector}")
            time.sleep(0.3)

    def wait_gone(self, timeout=8, **selector):
        deadline = time.monotonic() + timeout
        while self.find(**selector):
            if time.monotonic() > deadline:
                raise CheckFailed(f"still on screen after {timeout} s: {selector}")
            time.sleep(0.3)

    # --- acting ----------------------------------------------------------
    def input(self, *args):
        """AXe gives up now and then ("Input stopped"). Repeats once and says so: a tap may then have arrived twice."""
        try:
            run(self.axe, *args, "--udid", self.udid)
        except RuntimeError as error:
            if "Input stopped" not in str(error):
                raise
            print(f"  AXe stopped, repeated: {' '.join(args)}", flush=True)
            time.sleep(1)
            run(self.axe, *args, "--udid", self.udid)

    def tap(self, timeout=12, hold=None, **selector):
        element = self.settled(timeout, **selector)
        self.tap_at(*element.center, hold)
        return element

    def tap_beside(self, label, neighbour):
        """Taps a button of an alert; the sheet below may have one with the same label."""
        y = self.settled(label=neighbour).center[1]
        button = min((e for e in self.elements() if e.label == label), key=lambda e: abs(e.center[1] - y))
        self.tap_at(*button.center)

    def settled(self, timeout=12, **selector):
        """Waits until a scroll or a sheet animation is over: a tap meanwhile misses."""
        element = self.wait(timeout, **selector)
        while (later := self.wait(timeout, **selector)).center != element.center:
            element = later
        return element

    def toggle(self, element):
        """A native switch ignores the simulated tap; it follows a drag."""
        x, y = element.center
        reach = 25 if element.value == "0" else -25
        self.input(
            "drag", "--start-x", str(round(x - reach)), "--start-y", str(round(y)),
            "--end-x", str(round(x + reach)), "--end-y", str(round(y)),
        )

    def tap_at(self, x, y, hold=None):
        extra = ["--hold", str(hold)] if hold else []
        self.input("tap", "-x", str(round(x)), "-y", str(round(y)), *extra)

    def type(self, text):
        run(self.axe, "type", "--udid", self.udid, "--", text)  # the text may start with a minus

    def swipe(self, start_y, end_y, x=200, duration=0.4):
        self.input(
            "swipe", "--start-x", str(x), "--start-y", str(start_y), "--end-x", str(x),
            "--end-y", str(end_y), "--duration", str(duration), "--post-delay", "0.6",
        )

    def swipe_sideways(self, start_x, end_x, y, duration=0.4):
        self.input(
            "swipe", "--start-x", str(start_x), "--start-y", str(round(y)), "--end-x", str(end_x),
            "--end-y", str(round(y)), "--duration", str(duration), "--post-delay", "0.8",
        )

    def scroll_to(self, top=130, bottom=740, **selector):
        """Lists report rows below the fold too; tapping needs them on screen."""
        for _ in range(12):
            element = self.settled(**selector)
            y = element.center[1]
            if top <= y <= bottom:
                return element
            distance = max(-420, min(420, y - (top + bottom) / 2))
            # A fast swipe carries on after the finger is gone. Close to the target
            # that would jump over it, back and forth.
            self.swipe(435 + distance / 2, 435 - distance / 2, duration=0.4 if abs(distance) == 420 else 1.2)
        raise CheckFailed(f"cannot scroll to {selector}")

    # --- pixels ----------------------------------------------------------
    def screenshot(self, name):
        path = os.path.join(self.shots, f"{name}.png")
        run("xcrun", "simctl", "io", self.udid, "screenshot", path)
        return path

    def pixels(self, name):
        """Returns pixel(x, y) in points for a new screenshot."""
        width_points = next(e.w for e in self.elements() if e.type == "Application")
        path = self.screenshot(name)
        with tempfile.TemporaryDirectory() as folder:
            bitmap = os.path.join(folder, "screen.bmp")
            run("sips", "-s", "format", "bmp", path, "--out", bitmap)
            with open(bitmap, "rb") as file:
                data = file.read()
        offset = struct.unpack_from("<I", data, 10)[0]
        width, height = struct.unpack_from("<ii", data, 18)
        size = struct.unpack_from("<H", data, 28)[0] // 8
        stride = (width * size + 3) // 4 * 4
        scale = width / width_points

        def pixel(x, y):
            column, row = int(x * scale), int(y * scale)
            if height > 0:
                row = height - 1 - row
            start = offset + row * stride + column * size
            blue, green, red = data[start:start + 3]
            return red, green, blue

        return pixel
