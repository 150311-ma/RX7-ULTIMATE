#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 RX7-ULTIMATE 工作区镜像到真实桌面（注册表探测，不写死 C 盘）。

布局（2026-12-02 桌面新规后）：
  D:\\Desktop\\我的游戏\\游戏本体\\驾驶模拟器\\  <- 项目主体 + exe + APK 同级
（根目录只允许 5 个分类文件夹，散落的 exe/APK 下次整理会被整体搬走；
 脚本若还指着旧路径，校验会全绿但文件找不到，所以统一收进游戏本体分类。）

工作区是唯一真相源；逐文件 MD5 校验。--check 只校验不改动。
"""
import os
import sys
import hashlib
import shutil
import winreg

SRC = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOLDER = '驾驶模拟器'
# 2026-12-02 桌面新规：根目录只允许 5 个分类文件夹，产物不能再丢桌面根。
# 不改的后果：下次整理会被整体搬走，脚本指着旧路径、校验还全绿，文件找不到。
# 本项目是游戏，项目主体与 exe/APK 都归到 我的游戏\游戏本体\驾驶模拟器 同一目录。
# 桌面根仍由 desktop_path() 从注册表探测，不写死 C 盘。
EXCLUDE_DIRS = {'node_modules', '.test-profile', '.test-profile-drive',
                '.test-profile-auto', '.git', '__pycache__', 'android',
                'win-unpacked', '.trash-desktop'}
# 网关端口.txt 是 server.js 启动时写的运行时端口，每次测试端口都会变
# （18632 / 18708 / ...）。它属于临时产物，不该镜像到桌面，否则每次跑完
# 冒烟测试 --check 都会报一个假 mismatch。
EXCLUDE_FILES = {'smoke.png', '网关端口.txt', '验证页截图.png'}
STANDALONE_EXT = ('.exe', '.apk')
CHECK = '--check' in sys.argv
# Gradle 真正产出的 APK 在 android/ 构建目录里，被 EXCLUDE_DIRS 排除，
# 扫描式 standalone_files() 永远看不到它 —— 必须显式刷新项目根那份分发副本。
GRADLE_APK = os.path.join('mobile', 'android', 'app', 'build', 'outputs',
                          'apk', 'debug', 'app-debug.apk')
ROOT_APK = 'RX7-ULTIMATE.apk'


def desktop_path():
    with winreg.OpenKey(
        winreg.HKEY_CURRENT_USER,
        r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders"
    ) as k:
        return os.path.expandvars(winreg.QueryValueEx(k, 'Desktop')[0])


def md5(p):
    h = hashlib.md5()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def walk(base):
    out = []
    for root, dirs, files in os.walk(base):
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS
                   and not d.startswith('.test-profile') and d != '.video-frames']
        for f in files:
            if f in EXCLUDE_FILES or f.lower().endswith(STANDALONE_EXT):
                continue
            out.append(os.path.relpath(os.path.join(root, f), base))
    return sorted(out)


def standalone_files():
    out = []
    for root, dirs, files in os.walk(SRC):
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS
                   and not d.startswith('.test-profile') and d != '.video-frames']
        for f in files:
            if f.lower().endswith(STANDALONE_EXT) and not f.endswith('.blockmap'):
                out.append(os.path.join(root, f))
    return out


def refresh_standalone():
    """把 Gradle 新 APK 刷成项目根分发副本；否则桌面会一直拿上一轮的旧包。"""
    src = os.path.join(SRC, GRADLE_APK)
    dst = os.path.join(SRC, ROOT_APK)
    if not os.path.isfile(src):
        return
    if not os.path.isfile(dst) or md5(src) != md5(dst):
        shutil.copy2(src, dst)
        print('REFRESH APK -> ' + ROOT_APK)


def organize(old_dir, new_dir):
    """旧目录改名；exe/apk 留在项目目录内，不再往桌面根挪。"""
    if os.path.isdir(old_dir) and not os.path.isdir(new_dir):
        shutil.move(old_dir, new_dir)
        print('RENAMED -> ' + new_dir)
    if not os.path.isdir(new_dir):
        return
    for root, dirs, files in os.walk(new_dir):
        # 关键：跳过打包中间产物目录，否则 win-unpacked 里的
        # RX7 ULTIMATE.exe / elevate.exe 会被当成独立交付物再挪一次
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS
                   and not d.startswith('.test-profile') and d != '.video-frames']
        for f in list(files):
            if f.lower().endswith(STANDALONE_EXT) and not f.endswith('.blockmap'):
                src = os.path.join(root, f)
                dst = os.path.join(new_dir, f)
                if os.path.abspath(src) != os.path.abspath(dst):
                    shutil.move(src, dst)
                    print('MOVED -> ' + dst)


def main():
    desk = desktop_path()
    new_dir = os.path.join(desk, '我的游戏', '游戏本体', FOLDER)
    old_dir = os.path.join(desk, 'RX7-ULTIMATE')
    if not os.path.isdir(SRC) or not SRC.endswith('rx7-ultimate'):
        raise SystemExit('路径自检失败：源目录不是 rx7-ultimate，拒绝同步')
    if not CHECK:
        organize(old_dir, new_dir)
        refresh_standalone()
    os.makedirs(new_dir, exist_ok=True)
    rel = walk(SRC)
    bad = []
    for r in rel:
        a, b = os.path.join(SRC, r), os.path.join(new_dir, r)
        if CHECK:
            if not os.path.isfile(b) or md5(a) != md5(b):
                bad.append(r)
        else:
            os.makedirs(os.path.dirname(b), exist_ok=True)
            if not os.path.isfile(b) or md5(a) != md5(b):
                shutil.copy2(a, b)
    singles = standalone_files()
    for a in singles:
        b = os.path.join(new_dir, os.path.basename(a))
        if CHECK:
            if not os.path.isfile(b) or md5(a) != md5(b):
                bad.append(os.path.basename(a))
        else:
            if not os.path.isfile(b) or md5(a) != md5(b):
                shutil.copy2(a, b)
    # 权威源一致性：Gradle 产物 == 项目根副本 == 项目目录内 APK（三层全等才算交付）
    g = os.path.join(SRC, GRADLE_APK)
    if os.path.isfile(g):
        for p in (os.path.join(SRC, ROOT_APK), os.path.join(new_dir, ROOT_APK)):
            if not os.path.isfile(p) or md5(g) != md5(p):
                bad.append('[APK 源一致性] ' + os.path.relpath(p, SRC))
    print('%s: %d project files + %d standalone, %d mismatch' %
          ('CHECK' if CHECK else 'SYNC', len(rel), len(singles), len(bad)))
    for r in bad[:30]:
        print('  MISMATCH ' + r)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
