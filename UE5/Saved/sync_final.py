# -*- coding: utf-8 -*-
"""最终交付同步：Packaged/Windows/RX7Game -> 桌面绿色版（用户已重组到 我的游戏/游戏本体）。
   逐文件 MD5 校验，删除源中已不存在的多余文件（不碰桌面其他分类目录）。"""
import os
import shutil
import hashlib

SRC = r'D:/UEWork/RX7Game/Packaged/Windows/RX7Game'
DST = r'D:/Desktop/我的游戏/游戏本体/旋七虚幻五版 2.1.0/RX7Game'


def md5(p):
    h = hashlib.md5()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


# 收集源文件
src_files = {}
for root, dirs, files in os.walk(SRC):
    for f in files:
        if f.endswith('.pdb'):
            continue  # 调试符号不交付
        full = os.path.join(root, f)
        rel = os.path.relpath(full, SRC)
        src_files[rel] = full

# 复制 / 校验
copied = 0
same = 0
for rel, sp in src_files.items():
    dp = os.path.join(DST, rel)
    os.makedirs(os.path.dirname(dp), exist_ok=True)
    if os.path.exists(dp) and md5(dp) == md5(sp):
        same += 1
        continue
    if os.path.exists(dp):
        os.remove(dp)
    shutil.copy2(sp, dp)
    copied += 1
    assert md5(dp) == md5(sp), 'MD5 MISMATCH ' + rel

# 删除桌面多出的文件
removed = 0
for root, dirs, files in os.walk(DST):
    for f in files:
        full = os.path.join(root, f)
        rel = os.path.relpath(full, DST)
        if rel not in src_files:
            os.remove(full)
            removed += 1

# 最终校验
bad = []
for rel, sp in src_files.items():
    dp = os.path.join(DST, rel)
    if not os.path.exists(dp) or md5(dp) != md5(sp):
        bad.append(rel)

# 根目录中文启动器：复制（不改名）launcher stub，保留原英文壳作为兼容入口。
root_dir = os.path.dirname(DST)
stub_src = os.path.join(root_dir, 'RX7Game.exe')
stub_cn = os.path.join(root_dir, '旋七驾驶.exe')
if os.path.isfile(stub_src):
    if not os.path.isfile(stub_cn) or md5(stub_cn) != md5(stub_src):
        shutil.copy2(stub_src, stub_cn)

print('SRC_FILES', len(src_files))
print('COPIED', copied, 'SAME', same, 'REMOVED_EXTRA', removed)
print('VERIFY_BAD', bad)
print('FINAL_EXE', md5(os.path.join(DST, 'Binaries/Win64/RX7Game-Win64-Shipping.exe')))
print('FINAL_UI', md5(os.path.join(DST, 'Content/RX7UI/ui.html')))
