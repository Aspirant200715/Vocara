"""Phase 0 spike: prove we can drive a real app. Focus it, type text, press Enter.

Usage: python hands/spike.py "hello from Vocara"
Open a text field (Notepad, a chat box) first; you get a 5 second countdown.
Slam the mouse into a screen corner to abort (pyautogui failsafe).
"""
import sys
import time

import pyautogui

pyautogui.FAILSAFE = True
pyautogui.PAUSE = 0.2

text = sys.argv[1] if len(sys.argv) > 1 else "hello from Vocara"
for n in range(5, 0, -1):
    print(f"Click into a text field... typing in {n}")
    time.sleep(1)

pyautogui.write(text, interval=0.03)
pyautogui.press("enter")
print("done")
