# -*- coding: utf-8 -*-
"""按 5 分类新规同步 RX7 软件到 桌面/我的应用/软件/RX7 ULTIMATE。
   源：InstallerBuild/dist/RX7安装程序.exe（含苹方 font_family 修复）
       桌面/我的游戏/游戏本体/RX7 UE5 安装程序/RX7Game.data（12 条目，最新 UI）
   目标：桌面/我的应用/软件/RX7 ULTIMATE/{RX7安装程序.exe, RX7Game.data, 同步校验.py}
   只写目标目录自身文件，不碰软件文件夹下其他软件。"""
import os, shutil, hashlib, winreg

with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
    r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders") as k:
    DESKTOP = os.path.expandvars(winreg.QueryValueEx(k, "Desktop")[0])

SRC_EXE = r"D:/UEWork/RX7Game/Saved/InstallerBuild/dist/RX7安装程序.exe"
SRC_DATA = os.path.join(DESKTOP, "我的游戏", "游戏本体", "RX7 UE5 安装程序", "RX7Game.data")
DST = os.path.join(DESKTOP, "我的应用", "软件", "RX7 ULTIMATE")

def md5(p):
    h = hashlib.md5()
    with open(p, "rb") as f:
        for c in iter(lambda: f.read(1 << 20), b""):
            h.update(c)
    return h.hexdigest()

os.makedirs(DST, exist_ok=True)
for src in (SRC_EXE, SRC_DATA):
    name = os.path.basename(src)
    dst = os.path.join(DST, name)
    if os.path.exists(dst) and md5(dst) == md5(src):
        print("SAME   ", name, md5(src))
        continue
    if os.path.exists(dst):
        os.remove(dst)
    shutil.copy2(src, dst)
    assert md5(dst) == md5(src), "MD5 MISMATCH " + name
    print("COPIED ", name, md5(src))

# 放一份可重复执行的同步/校验脚本到目标目录（用相对路径自解析，可整目录搬走）
checker = '''# -*- coding: utf-8 -*-
"""RX7 ULTIMATE 软件目录自检：校验安装器与数据包完整性。"""
import os, hashlib
HERE = os.path.dirname(os.path.abspath(__file__))
def md5(p):
    h = hashlib.md5()
    with open(p, "rb") as f:
        for c in iter(lambda: f.read(1 << 20), b""): h.update(c)
    return h.hexdigest()
for name in ("RX7安装程序.exe", "RX7Game.data"):
    p = os.path.join(HERE, name)
    print(name, "OK" if os.path.exists(p) else "MISSING", md5(p) if os.path.exists(p) else "")
'''
cp = os.path.join(DST, "同步校验.py")
with open(cp, "w", encoding="utf-8") as f:
    f.write(checker)

print("\n=== 目标目录自检 ===")
for name in sorted(os.listdir(DST)):
    p = os.path.join(DST, name)
    print(" ", name, os.path.getsize(p), md5(p) if os.path.isfile(p) else "")
print("DST", DST)
