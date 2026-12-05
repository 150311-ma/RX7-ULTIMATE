# -*- coding: utf-8 -*-
"""旋七终极版 · 虚幻五图形化安装程序。

用法：把本脚本用 PyInstaller 打成 exe，和「旋七游戏数据.data」（整个游戏目录的 zip）
放在同一个文件夹，用户双击 exe 即可选择目录安装并建立桌面快捷方式。

设计约束：
  - 全部图形界面，无命令行交互（符合用户要求）。
  - 字体优先苹方，Windows 没有则自动退回微软雅黑。
  - 数据 1.1 GB，独立 zip 随包分发，不塞进 exe 里，避免启动解压卡顿。
"""
import os
import sys
import zipfile
import subprocess
import threading
import tkinter as tk
from tkinter import ttk, filedialog, messagebox

DATA_NAMES = ("旋七游戏数据.data", "RX7Game.data")
APP_TITLE = "旋七终极版 · 虚幻五安装程序"
# UE 版版本号：功能更新递增 minor，修复更新递增 patch（1.0.0 → 1.1.0 → 1.1.1 ...）。
# 桌面绿色版目录名也要同步改，别让安装器和文件夹版本号对不上。
UE_VERSION = "2.2.0"
EXE_REL = os.path.join("RX7Game", "Binaries", "Win64", "RX7Game-Win64-Shipping.exe")


def base_dir():
    """数据文件与 exe 同目录；源码运行时则为脚本所在目录。"""
    if getattr(sys, "frozen", False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


def default_install():
    for drive in ("D:\\", "C:\\"):
        if os.path.isdir(drive):
            return os.path.join(drive, "旋七终极版")
    return os.path.join(os.path.expanduser("~"), "旋七终极版")


def font_family():
    """优先苹方（用户要求）。本机已装 PingFang UI SC（苹方UI-简），
    旧的 fc-list 分支在 Windows 上不可用，导致一直误降级雅黑。"""
    # Windows：直接查用户字体目录与系统字体目录
    win_dirs = [
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "Microsoft", "Windows", "Fonts"),
        os.path.join(os.environ.get("WINDIR", "C:\\Windows"), "Fonts"),
    ]
    for d in win_dirs:
        if d and os.path.isdir(d):
            try:
                for name in os.listdir(d):
                    low = name.lower()
                    if "pingfang" in low and low.endswith((".ttc", ".ttf", ".otf")):
                        return "PingFang UI SC"
            except Exception:
                pass
    # 非 Windows / fc-list 回退
    try:
        out = subprocess.run(["fc-list"], capture_output=True, text=True, timeout=3).stdout
        if "PingFang" in out:
            return "PingFang SC"
    except Exception:
        pass
    return "Microsoft YaHei UI"


class Installer:
    def __init__(self, root):
        self.root = root
        self.root.title(APP_TITLE)
        self.root.geometry("580x400")
        self.root.resizable(False, False)
        self.fam = font_family()
        self.path = tk.StringVar(value=default_install())
        self.shortcut = tk.BooleanVar(value=True)
        self.running = False
        self._build()

    def _build(self):
        f = self.fam
        tk.Label(self.root, text="旋七终极版", font=(f, 24, "bold"), fg="#16324f").pack(pady=(24, 4))
        tk.Label(self.root, text="旋七第三代 · 北环驾驶模拟器 · 虚幻五写实版 " + UE_VERSION,
                 font=(f, 11)).pack(pady=(0, 20))

        box = tk.LabelFrame(self.root, text="安装位置", font=(f, 11))
        box.pack(fill="x", padx=28, pady=4)
        tk.Entry(box, textvariable=self.path, font=(f, 10), width=46).pack(
            side="left", padx=(10, 4), pady=10)
        tk.Button(box, text="浏览…", font=(f, 10), command=self._browse).pack(
            side="left", padx=(4, 10))

        tk.Checkbutton(self.root, text="创建桌面快捷方式", variable=self.shortcut,
                       font=(f, 10)).pack(anchor="w", padx=30, pady=(14, 4))

        self.pb = ttk.Progressbar(self.root, length=520, mode="determinate")
        self.pb.pack(pady=(14, 4))
        self.msg = tk.Label(self.root, text="准备就绪，点击「开始安装」",
                            font=(f, 10), fg="#555555")
        self.msg.pack(pady=(2, 12))

        self.btn = tk.Button(self.root, text="开始安装", font=(f, 12, "bold"),
                             bg="#16324f", fg="white", command=self._install)
        self.btn.pack(pady=(0, 22))

    def _browse(self):
        p = filedialog.askdirectory(initialdir=self.path.get())
        if p:
            self.path.set(p)

    def _install(self):
        if self.running:
            return
        data = ""
        for name in DATA_NAMES:
            candidate = os.path.join(base_dir(), name)
            if os.path.isfile(candidate):
                data = candidate
                break
        if not data:
            messagebox.showerror("错误", "找不到游戏数据文件：\n" +
                                 " / ".join(DATA_NAMES))
            return
        target = self.path.get().strip()
        if not target or os.path.isfile(target):
            messagebox.showerror("错误", "安装路径无效")
            return
        self.running = True
        self.btn.config(state="disabled")
        os.makedirs(target, exist_ok=True)
        threading.Thread(target=self._work, args=(data, target), daemon=True).start()

    def _work(self, data, target):
        try:
            with zipfile.ZipFile(data) as z:
                names = z.namelist()
                total = max(1, len(names))
                for i, name in enumerate(names):
                    z.extract(name, target)
                    if i % 10 == 0:
                        self.root.after(0, self._progress,
                                        (i + 1) / total * 100,
                                        "解压中 %d / %d" % (i + 1, total))
            if self.shortcut.get():
                self._shortcut(target)
            self.root.after(0, self._done, target)
        except Exception as exc:
            self.root.after(0, lambda: messagebox.showerror("安装失败", str(exc)))
            self.root.after(0, self._reset)

    def _progress(self, value, text):
        self.pb["value"] = value
        self.msg.config(text=text)

    def _shortcut(self, target):
        try:
            import win32com.client
            shell = win32com.client.Dispatch("WScript.Shell")
            exe = os.path.join(target, EXE_REL)
            if not os.path.isfile(exe):
                return
            sc = shell.CreateShortCut(os.path.join(shell.Desktop, "UE版旋七终极版.lnk"))
            sc.TargetPath = exe
            sc.WorkingDirectory = os.path.dirname(exe)
            sc.IconLocation = exe
            sc.Description = "旋七终极版 · 虚幻五写实驾驶模拟器"
            sc.save()
        except Exception as exc:
            print("shortcut skipped:", exc)

    def _done(self, target):
        self.pb["value"] = 100
        self.msg.config(text="安装完成！")
        self._reset()
        if messagebox.askyesno("完成", "已安装到：\n%s\n\n立即运行游戏？" % target):
            exe = os.path.join(target, EXE_REL)
            if os.path.isfile(exe):
                subprocess.Popen([exe], cwd=os.path.dirname(exe))

    def _reset(self):
        self.running = False
        self.btn.config(state="normal")


if __name__ == "__main__":
    root = tk.Tk()
    Installer(root)
    root.mainloop()
