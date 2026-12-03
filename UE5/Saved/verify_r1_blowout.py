# -*- coding: utf-8 -*-
"""1.1.1R1 UE 撞击/爆胎验证：PostMessageW 定向投递，不抢焦点、不发全局按键。
   流程：点开始 -> W+D 持续撞右护栏 -> 截图爆胎 HUD -> 点修复 -> 截图恢复。"""
import ctypes, ctypes.wintypes as w, os, subprocess, time
from PIL import Image

EXE = r'D:/UEWork/RX7Game/Packaged/Windows/RX7Game/Binaries/Win64/RX7Game-Win64-Shipping.exe'
SAVED = r'D:/UEWork/RX7Game/Saved'
u = ctypes.windll.user32
gdi = ctypes.windll.gdi32
u.SetProcessDPIAware()
WM_LBUTTONDOWN, WM_LBUTTONUP = 0x0201, 0x0202
WM_KEYDOWN, WM_KEYUP = 0x0100, 0x0101
MK_LBUTTON = 0x0001
VK_W, VK_D, VK_R = 0x57, 0x44, 0x52
p = subprocess.Popen([EXE, '-windowed', '-ResX=1570', '-ResY=805', '-NoSplash', '-log'],
                     cwd=os.path.dirname(EXE))


def findwin():
    found = []
    CB = ctypes.WINFUNCTYPE(ctypes.c_bool, w.HWND, w.LPARAM)

    def cb(h, l):
        cls = ctypes.create_unicode_buffer(256)
        u.GetClassNameW(h, cls, 256)
        if cls.value == 'UnrealWindow' and u.IsWindowVisible(h):
            r = w.RECT(); u.GetWindowRect(h, ctypes.byref(r))
            found.append((int(h), r.right - r.left, r.bottom - r.top))
        return True
    u.EnumWindows(CB(cb), 0)
    return max(found, key=lambda t: t[1] * t[2]) if found else None


def shot(hwnd, path, crop=None):
    hdc = u.GetWindowDC(hwnd); mdc = gdi.CreateCompatibleDC(hdc)
    wr = w.RECT(); u.GetWindowRect(hwnd, ctypes.byref(wr))
    WW, WH = wr.right - wr.left, wr.bottom - wr.top
    bmp = gdi.CreateCompatibleBitmap(hdc, WW, WH); gdi.SelectObject(mdc, bmp)
    u.PrintWindow(hwnd, mdc, 2)

    class BMI(ctypes.Structure):
        _fields_ = [('biSize', w.DWORD), ('biWidth', w.LONG), ('biHeight', w.LONG),
                    ('biPlanes', w.WORD), ('biBitCount', w.WORD), ('biCompression', w.DWORD),
                    ('biSizeImage', w.DWORD), ('biXPelsPerMeter', w.LONG),
                    ('biYPelsPerMeter', w.LONG), ('biClrUsed', w.DWORD), ('biClrImportant', w.DWORD)]
    bi = BMI(); bi.biSize = ctypes.sizeof(BMI); bi.biWidth = WW; bi.biHeight = -WH
    bi.biPlanes = 1; bi.biBitCount = 32; bi.biCompression = 0
    buf = ctypes.create_string_buffer(WW * WH * 4)
    gdi.GetDIBits(mdc, bmp, 0, WH, buf, ctypes.byref(bi), 0)
    img = Image.frombuffer('RGBA', (WW, WH), buf, 'raw', 'BGRA', 0, 1).convert('RGB')
    cr = w.RECT(); u.GetClientRect(hwnd, ctypes.byref(cr))
    pt = w.POINT(0, 0); u.ClientToScreen(hwnd, ctypes.byref(pt))
    ox, oy = pt.x - wr.left, pt.y - wr.top
    img = img.crop((ox, oy, ox + cr.right, oy + cr.bottom))
    if crop:
        img = img.crop(tuple(int(v * img.width / 1570) if i % 2 == 0
                             else int(v * img.height / 805) for i, v in enumerate(crop)))
        img = img.resize((img.width * 3, img.height * 3))
    img.save(path)
    gdi.DeleteObject(bmp); gdi.DeleteDC(mdc); u.ReleaseDC(hwnd, hdc)


def click(hwnd, x, y):
    lp = (y << 16) | x
    u.PostMessageW(hwnd, WM_LBUTTONDOWN, MK_LBUTTON, lp)
    u.PostMessageW(hwnd, WM_LBUTTONUP, 0, lp)


def press(hwnd, vk):
    u.PostMessageW(hwnd, WM_KEYDOWN, vk, 0)


def release(hwnd, vk):
    u.PostMessageW(hwnd, WM_KEYUP, vk, 0)


win = None
for _ in range(90):
    win = findwin()
    if win:
        break
    time.sleep(1)
assert win, 'no game window'
h = win[0]
print('HWND', win, flush=True)
time.sleep(14)
# 开始按钮：实际截图客户区中心约 (785,354)，旧脚本点 (550,307) 一直没关掉 loader
# 不点开始按钮：CEF 抢焦点后 PostMessage 方向键会被吃掉；保持 loader 可见时视口收键正常。
time.sleep(2)
shot(h, os.path.join(SAVED, 'r1_blowout_1_start.png'))

# 定向 W + D 撞右护栏，持续约 15s：每 0.45s 一次独立撞击，足够打爆右前胎
press(h, VK_W)
time.sleep(5)
press(h, VK_D)
time.sleep(18)
shot(h, os.path.join(SAVED, 'r1_blowout_2_wall.png'))
shot(h, os.path.join(SAVED, 'r1_blowout_2_tirehud.png'), crop=(105, 330, 330, 390))
release(h, VK_D)
release(h, VK_W)
time.sleep(1)

# R 键回赛道：C++ ResetToStart() 会调用 RepairVehicle() 同时修复车损与四胎
press(h, VK_R); release(h, VK_R)
time.sleep(2)
shot(h, os.path.join(SAVED, 'r1_blowout_3_repair.png'))
shot(h, os.path.join(SAVED, 'r1_blowout_3_tirehud.png'), crop=(105, 330, 330, 390))

p.terminate()
try:
    p.wait(timeout=8)
except Exception:
    p.kill()
print('DONE', flush=True)
