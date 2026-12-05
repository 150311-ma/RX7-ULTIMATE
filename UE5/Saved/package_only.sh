#!/bin/bash
export PATH="/c/Program Files (x86)/Windows Kits/10/bin/10.0.26100.0/x64:$PATH"
cd /d/UEWork/RX7Game
echo "=== CLEAN COOKED ==="
rm -rf "D:/UEWork/RX7Game/Saved/Cooked/Windows"
echo "=== PACKAGE ==="
cmd.exe //c "D:/UE/UE_5.8/Engine/Build/BatchFiles/RunUAT.bat BuildCookRun -project=D:/UEWork/RX7Game/RX7Game.uproject -noP4 -platform=Win64 -clientconfig=Shipping -utf8output -nobuild -cook -allmaps -stage -pak -archive -archivedirectory=D:/UEWork/RX7Game/Packaged -AdditionalCookerOptions=-skipzenstore" > "D:/UEWork/RX7Game/Saved/打包_对比流水线.txt" 2>&1
echo "PKG_EXIT=$?"
tail -6 "D:/UEWork/RX7Game/Saved/打包_对比流水线.txt"
