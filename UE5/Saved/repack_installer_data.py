# -*- coding: utf-8 -*-
"""重打包安装器数据 zip：Packaged/Windows/RX7Game 全量（排除 .pdb 与测试残留 km_cmd.txt），
   条目带 RX7Game/ 顶层，与安装器解压逻辑一致。"""
import os, zipfile, hashlib

SRC = r'D:/UEWork/RX7Game/Packaged/Windows/RX7Game'
OUT = r'D:/Desktop/我的游戏/游戏本体/RX7 UE5 安装程序/RX7Game.data'
EXCLUDE_NAMES = {'km_cmd.txt', 'km_ack.txt'}

def md5(p):
    h = hashlib.md5()
    with open(p, 'rb') as f:
        for c in iter(lambda: f.read(1 << 20), b''):
            h.update(c)
    return h.hexdigest()

entries = []
for root, dirs, files in os.walk(SRC):
    for f in files:
        if f.endswith('.pdb') or f in EXCLUDE_NAMES:
            continue
        full = os.path.join(root, f)
        rel = os.path.relpath(full, SRC).replace('\\', '/')
        entries.append((rel, full))
entries.sort()

tmp = OUT + '.tmp'
with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    for rel, full in entries:
        z.write(full, 'RX7Game/' + rel)
os.replace(tmp, OUT)

with zipfile.ZipFile(OUT) as z:
    names = z.namelist()
    ui = z.read('RX7Game/Content/RX7UI/ui.html')
    exe = z.read('RX7Game/Binaries/Win64/RX7Game-Win64-Shipping.exe')

print('ENTRIES', len(names))
print('SIZE', os.path.getsize(OUT))
print('MD5', md5(OUT))
print('ZIP_UI', hashlib.md5(ui).hexdigest())
print('ZIP_EXE', hashlib.md5(exe).hexdigest())
print('HAS_KM_CMD', any('km_cmd' in n for n in names))
