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
# 12-05 全中文命名：桌面交付目录与交付文件不再保留英文外壳。
FOLDER = '旋七轻量版'
OLD_FOLDERS = ('驾驶模拟器', 'RX7-ULTIMATE')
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

# 只映射「用户一眼看得到」的交付名；源码内部文件依赖原路径，不能在真相源改名。
NAME_MAP = {
    'RX7-ULTIMATE.apk': '旋七安卓版.apk',
    'RX7 ULTIMATE 1.0.0.exe': '旋七轻量版 1.0.0.exe',
    'RX7 ULTIMATE 1.1.1-R1.exe': '旋七轻量版 1.1.1修订1.exe',
    'RX7 ULTIMATE Setup 1.0.0.exe': '旋七安装版 1.0.0.exe',
    'RX7 ULTIMATE Setup 1.1.1-R1.exe': '旋七安装版 1.1.1修订1.exe',
    'RX7安装程序.exe': '旋七虚幻五安装程序.exe',
    'GIT_PAGE.html': '仓库状态页.html',
    'rx7_source.html': '旋七网页源码.html',
    'NOTICES.txt': '版权声明.txt',
}
DIR_MAP = {
    'desktop': '桌面镜像',
    'dist': '构建产物',
    'github-export': '上传仓库',
    'mobile': '手机端',
    'server': '服务器',
    'src': '源码',
    'tools': '工具',
    'Saved': '存档',
}


def map_rel(rel):
    parts = str(rel).replace('\\', '/').split('/')
    parts = [DIR_MAP.get(p, NAME_MAP.get(p, p)) for p in parts]
    return os.path.join(*parts)


def rename_existing(new_dir):
    for old, new in list(NAME_MAP.items()) + list(DIR_MAP.items()):
        o = os.path.join(new_dir, old)
        n = os.path.join(new_dir, new)
        if old != new and os.path.exists(o) and not os.path.exists(n):
            os.rename(o, n)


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


def organize(old_dirs, new_dir):
    """旧目录改名；exe/apk 留在项目目录内，不再往桌面根挪。"""
    for old_dir in old_dirs:
        if os.path.isdir(old_dir) and not os.path.isdir(new_dir):
            shutil.move(old_dir, new_dir)
            print('RENAMED -> ' + new_dir)
            break
        if os.path.isdir(old_dir) and os.path.isdir(new_dir):
            # 目标已存在时只合并空缺项，不覆盖，也不删任何用户文件。
            for item in os.listdir(old_dir):
                s = os.path.join(old_dir, item)
                d = os.path.join(new_dir, item)
                if not os.path.exists(d):
                    shutil.move(s, d)
                    print('MERGED -> ' + d)
    if not os.path.isdir(new_dir):
        return
    rename_existing(new_dir)
    for root, dirs, files in os.walk(new_dir):
        # 关键：跳过打包中间产物目录，否则 win-unpacked 里的
        # 英文 exe 会被当成独立交付物再挪一次
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS
                   and not d.startswith('.test-profile') and d != '.video-frames']
        for f in list(files):
            if f.lower().endswith(STANDALONE_EXT) and not f.endswith('.blockmap'):
                src = os.path.join(root, f)
                dst = os.path.join(new_dir, map_rel(f))
                if os.path.abspath(src) != os.path.abspath(dst) and not os.path.exists(dst):
                    shutil.move(src, dst)
                    print('MOVED -> ' + dst)


def main():
    desk = desktop_path()
    new_dir = os.path.join(desk, '我的游戏', '游戏本体', FOLDER)
    old_dirs = [os.path.join(desk, '我的游戏', '游戏本体', o) for o in OLD_FOLDERS]
    old_dirs.append(os.path.join(desk, 'RX7-ULTIMATE'))
    if not os.path.isdir(SRC) or not SRC.endswith('rx7-ultimate'):
        raise SystemExit('路径自检失败：源目录不是 rx7-ultimate，拒绝同步')
    if not CHECK:
        organize(old_dirs, new_dir)
        rename_existing(new_dir)
        refresh_standalone()
    os.makedirs(new_dir, exist_ok=True)
    rel = walk(SRC)
    bad = []
    for r in rel:
        dr = map_rel(r)
        a, b = os.path.join(SRC, r), os.path.join(new_dir, dr)
        if CHECK:
            if not os.path.isfile(b) or md5(a) != md5(b):
                bad.append(dr)
        else:
            os.makedirs(os.path.dirname(b), exist_ok=True)
            if not os.path.isfile(b) or md5(a) != md5(b):
                shutil.copy2(a, b)
    singles = standalone_files()
    for a in singles:
        dr = map_rel(os.path.basename(a))
        b = os.path.join(new_dir, dr)
        if CHECK:
            if not os.path.isfile(b) or md5(a) != md5(b):
                bad.append(dr)
        else:
            if not os.path.isfile(b) or md5(a) != md5(b):
                shutil.copy2(a, b)
    # 权威源一致性：Gradle 产物 == 项目根副本 == 项目目录内 APK（三层全等才算交付）
    g = os.path.join(SRC, GRADLE_APK)
    if os.path.isfile(g):
        for p in (os.path.join(SRC, ROOT_APK), os.path.join(new_dir, map_rel(ROOT_APK))):
            if not os.path.isfile(p) or md5(g) != md5(p):
                bad.append('[APK 源一致性] ' + os.path.relpath(p, SRC))
    print('%s: %d project files + %d standalone, %d mismatch' %
          ('CHECK' if CHECK else 'SYNC', len(rel), len(singles), len(bad)))
    for r in bad[:30]:
        print('  MISMATCH ' + r)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
