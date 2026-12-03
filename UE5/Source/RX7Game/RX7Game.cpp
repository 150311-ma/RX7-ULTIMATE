// RX7Game 模块入口
// 之前缺失本文件，导致 DLL 未导出 InitializeModule，UE 加载模块时空指针崩溃。
// monolithic Game 目标必须用 IMPLEMENT_PRIMARY_GAME_MODULE 定义
// FMemory_Malloc/Realloc/Free 与可视化调试全局符号；Editor 动态模块目标
// 则用 IMPLEMENT_MODULE，否则 UBT 生成的 .lib 响应文件会出现空的 /DEF 参数。
#include "Modules/ModuleManager.h"

#if IS_MONOLITHIC
IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl, RX7Game, "RX7Game")
#else
IMPLEMENT_MODULE(FDefaultModuleImpl, RX7Game)
#endif
