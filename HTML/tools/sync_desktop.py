#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 RX7-ULTIMATE 工作区镜像到真实桌面（注册表探测，不写死 C 盘）。

布局（2026-12-05 用户指定）：
  D:\\Desktop\\我的应用\\软件\\玄七赛车\\
      ├─ 素材/    <- 工程文件、源码、材质、车模、构建产物、存档等
      ├─ UE版/    <- UE 安装程序、数据包、绿色版游戏体与依赖
      └─ HTML版/  <- HTML 轻量版 exe / 安装版 / APK / 网页源码

工作区是唯一真相源；逐文件 MD5 校验。--check 只校验不改动。
"""
import os
import sys
import hashlib
import shutil
import winreg

SRC = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE_REL = os.path.join('我的应用', '软件', '玄七赛车')
OLD_FOLDERS = ('旋七轻量版', '驾驶模拟器', 'RX7-ULTIMATE')
# 12-05 起根目录只允许 5 个分类文件夹；旧落点保留在 OLD_FOLDERS 里用于兼容合并。
EXCLUDE_DIRS = {'node_modules', '.test-profile', '.test-profile-drive',
                '.test-profile-auto', '.git', '__pycache__', 'android',
                'win-unpacked', '.trash-desktop'}
EXCLUDE_FILES = {'smoke.png', '网关端口.txt', '验证页截图.png'}
STANDALONE_EXT = ('.exe', '.apk')
CHECK = '--check' in sys.argv
# Gradle 真正产出的 APK 在 android/ 构建目录里，被 EXCLUDE_DIRS 排除，
# 必须显式刷新项目根那份分发副本。
GRADLE_APK = os.path.join('mobile', 'android', 'app', 'build', 'outputs',
                          'apk', 'debug', 'app-debug.apk')
ROOT_APK = 'RX7-ULTIMATE.apk'

# 只映射「用户一眼看得到」的交付名；源码内部文件依赖原路径，不能在真相源改名。
NAME_MAP = {
    # 启动/安装程序必须一眼分清 UE 版 / HTML 版。
    'RX7-ULTIMATE.apk': 'HTML版旋七安卓版.apk',
    'RX7 ULTIMATE 1.0.0.exe': 'HTML版旋七轻量版 1.0.0.exe',
    'RX7 ULTIMATE 1.1.1-R1.exe': 'HTML版旋七轻量版 1.1.1修订1.exe',
    'RX7 ULTIMATE Setup 1.0.0.exe': 'HTML版旋七安装版 1.0.0.exe',
    'RX7 ULTIMATE Setup 1.1.1-R1.exe': 'HTML版旋七安装版 1.1.1修订1.exe',
    'RX7安装程序.exe': 'UE版旋七安装程序.exe',
    'UE版旋七安装程序.exe': 'UE版旋七安装程序.exe',
    '旋七安装程序.exe': 'UE版旋七安装程序.exe',
    '旋七虚幻五安装程序.exe': 'UE版旋七安装程序.exe',
    'GIT_PAGE.html': '仓库状态页.html',
    'rx7_source.html': 'HTML版旋七网页源码.html',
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
HTML_DOCS = {
    'HTML版旋七网页源码.html', '仓库状态页.html',
    '启动原版兼容服务器.bat', '启动自学习训练台.bat', '明天继续.md',
}


def paths():
    with winreg.OpenKey(
        winreg.HKEY_CURRENT_USER,
        r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders"
    ) as k:
        desk = os.path.expandvars(winreg.QueryValueEx(k, 'Desktop')[0])
    base = os.path.join(desk, BASE_REL)
    return {
        'desk': desk,
        'base': base,
        'mat': os.path.join(base, '素材'),
        'html': os.path.join(base, 'HTML版'),
        'ue': os.path.join(base, 'UE版'),
    }


def map_rel(rel):
    parts = str(rel).replace('\\', '/').split('/')
    parts = [DIR_MAP.get(p, NAME_MAP.get(p, p)) for p in parts]
    return os.path.join(*parts)


def project_target(rel, p):
    mapped = map_rel(rel)
    if mapped in HTML_DOCS:
        return p['html'], mapped
    return p['mat'], mapped


def standalone_target(name, p):
    mapped = NAME_MAP.get(name, name)
    if mapped.startswith('UE版') or name in ('RX7安装程序.exe', '旋七安装程序.exe',
                                             '旋七虚幻五安装程序.exe'):
        return p['ue'], mapped
    return p['html'], mapped


def rename_existing(p):
    for folder in (p['mat'], p['html'], p['ue']):
        for old, new in list(NAME_MAP.items()) + list(DIR_MAP.items()):
            o = os.path.join(folder, old)
            n = os.path.join(folder, new)
            if old != new and os.path.exists(o) and not os.path.exists(n):
                os.rename(o, n)


def md5(path):
    h = hashlib.md5()
    with open(path, 'rb') as f:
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


def organize(old_dirs, p):
    """兼容旧落点：把旧目录里的文件合并到 素材 / UE版 / HTML版，不覆盖已有文件。"""
    for old_dir in old_dirs:
        if not os.path.isdir(old_dir):
            continue
        for root, dirs, files in os.walk(old_dir):
            dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS
                       and not d.startswith('.test-profile') and d != '.video-frames']
            for f in files:
                if f in EXCLUDE_FILES or f.endswith('.blockmap'):
                    continue
                src = os.path.join(root, f)
                if f.lower().endswith(STANDALONE_EXT):
                    droot, dn = standalone_target(f, p)
                else:
                    rel = os.path.relpath(src, old_dir)
                    droot, dn = project_target(rel, p)
                dst = os.path.join(droot, dn)
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                if os.path.abspath(src) == os.path.abspath(dst) or os.path.exists(dst):
                    continue
                shutil.move(src, dst)
                print('MERGED -> ' + dst)


def main():
    p = paths()
    old_dirs = [os.path.join(p['desk'], '我的游戏', '游戏本体', o) for o in OLD_FOLDERS]
    old_dirs.append(os.path.join(p['desk'], 'RX7-ULTIMATE'))
    old_dirs.append(os.path.join(p['desk'], '我的应用', '软件', '旋七终极版'))
    if not os.path.isdir(SRC) or not SRC.endswith('rx7-ultimate'):
        raise SystemExit('路径自检失败：源目录不是 rx7-ultimate，拒绝同步')
    if not CHECK:
        organize(old_dirs, p)
        rename_existing(p)
        refresh_standalone()
    for key in ('mat', 'html', 'ue'):
        os.makedirs(p[key], exist_ok=True)

    bad = []
    rel = walk(SRC)
    for r in rel:
        droot, dn = project_target(r, p)
        a = os.path.join(SRC, r)
        b = os.path.join(droot, dn)
        if CHECK:
            if not os.path.isfile(b) or md5(a) != md5(b):
                bad.append(dn)
        else:
            os.makedirs(os.path.dirname(b), exist_ok=True)
            if not os.path.isfile(b) or md5(a) != md5(b):
                shutil.copy2(a, b)

    singles = standalone_files()
    for a in singles:
        droot, dn = standalone_target(os.path.basename(a), p)
        b = os.path.join(droot, dn)
        if CHECK:
            if not os.path.isfile(b) or md5(a) != md5(b):
                bad.append(dn)
        else:
            if not os.path.isfile(b) or md5(a) != md5(b):
                shutil.copy2(a, b)

    g = os.path.join(SRC, GRADLE_APK)
    if os.path.isfile(g):
        for droot, dn in (standalone_target(ROOT_APK, p),):
            q = os.path.join(droot, dn)
            if not os.path.isfile(q) or md5(g) != md5(q):
                bad.append('[APK 源一致性] ' + os.path.relpath(q, p['base']))

    print('%s: %d project files + %d standalone, %d mismatch' %
          ('CHECK' if CHECK else 'SYNC', len(rel), len(singles), len(bad)))
    for r in bad[:30]:
        print('  MISMATCH ' + r)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
