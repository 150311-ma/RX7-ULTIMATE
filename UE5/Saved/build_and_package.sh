#!/bin/bash
export PATH="/c/Program Files (x86)/Windows Kits/10/bin/10.0.26100.0/x64:$PATH"
cd /d/UEWork/RX7Game
echo "=== BUILD SHIPPING ==="
cmd.exe //c "D:/UE/UE_5.8/Engine/Build/BatchFiles/Build.bat RX7Game Win64 Shipping -Project=D:/UEWork/RX7Game/RX7Game.uproject -WaitMutex -NoUBA" 2>&1 | tail -25
echo "BUILD_EXIT=${PIPESTATUS[0]}"
