#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "RX7SelfLearner.h"
#include "RX7WebUI.h"
#include "ChaosWheeledVehicleMovementComponent.h"
#include "RX7AutoPilot.generated.h"

class AActor;
class UAudioComponent;
class URX7EngineAudio;
class UCameraComponent;
class USceneComponent;
class UStaticMeshComponent;
class UMaterialInstanceDynamic;

/**
 * RX-7 自动巡航组件 —— 从 HTML 版 src/auto-core.js::rx7AutoControl 移植。
 * 保留切线前瞻、累积转角上限、刹车距离速度规划、ESC 切油刹车不夺转向。
 * 物理仍由 Chaos 载具负责，本组件只输出油门/刹车/转向输入。
 */
UCLASS(ClassGroup = (RX7), meta = (BlueprintSpawnableComponent))
class RX7GAME_API URX7AutoPilot : public UActorComponent
{
	GENERATED_BODY()

public:
	URX7AutoPilot();

	virtual void BeginPlay() override;
	virtual void TickComponent(float DeltaTime, ELevelTick TickType,
	                           FActorComponentTickFunction* ThisTickFunction) override;

	/** 自动驾驶总开关（默认关：进游戏是人工驾驶，P 或按钮再开） */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "RX7|Auto")
	bool bEnabled = false;

	/** 每 30 帧输出一次调试日志 */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "RX7|Auto")
	bool bDebugPrint = false;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "RX7|Auto")
	float CurrentTargetSpeedKmh = 0.f;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "RX7|Auto")
	float LateralErrorCm = 0.f;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "RX7|Auto")
	int32 TrackIndex = 0;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "RX7|Auto")
	float SteerOut = 0.f;

	UFUNCTION(BlueprintCallable, Category = "RX7|Auto")
	void SetAutoEnabled(bool bOn);

	/** 在线自学习器（默认子对象；自动驾驶每帧观测，参数热更新） */
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "RX7|Learn")
	TObjectPtr<URX7SelfLearner> Learner;

	/** 开关在线自学习 */
	UFUNCTION(BlueprintCallable, Category = "RX7|Learn")
	void SetLearningEnabled(bool bOn);

	/** 供 UI / 控制台显示学习状态 */
	UFUNCTION(BlueprintPure, Category = "RX7|Learn")
	FString GetLearnStatus() const;

	/** HTML UI 层（默认子对象）：UE 渲染 3D，原版 HTML 界面透明叠加 */
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "RX7|UI")
	TObjectPtr<URX7WebUI> WebUI;

	/** 把车挪回赛道起点并清空索引 */
	UFUNCTION(BlueprintCallable, Category = "RX7|Auto")
	void ResetToStart();

	/** 修复车辆：耐久回满，清掉损毁视觉与性能衰减 */
	UFUNCTION(BlueprintCallable, Category = "RX7|Auto")
	void RepairVehicle();

private:
	int32 LastIdx = 0;
	int32 LogCounter = 0;
	/** 平滑后的转向输入：复刻 HTML 版 ctrl.steer，抑制 bang-bang 震荡 */
	float SmoothedSteer = 0.f;
	/** ★ 油门/刹车平滑：复刻 HTML 版 ctrl.thr/brk 的 approach
	    （给油 3.2/s、松油 5.5/s、刹车 6.0/s、松刹车 8.0/s），
	   杜绝自驾 bang-bang 全油门/全刹车造成的「老车顿挫感」。 */
	float SmoothedThrottle = 0.f;
	float SmoothedBrake = 0.f;

	/** 用 /Game/RX7FC 的真实 RX7 车身+轮子静态网格遮掉模板跑车；
	 *  物理仍走 Chaos 原 Pawn，只换可视部分。 */
	void InstallRX7Visual(APawn* Pawn);
	UPROPERTY()
	TArray<TObjectPtr<UStaticMeshComponent>> RX7VisualComps;
	UPROPERTY()
	TArray<TObjectPtr<UStaticMeshComponent>> RX7WheelComps;
	/** ★ 12-03 飞轮根治：每个轮子一个位于轮心的 Pivot，mesh 相对 Pivot 偏移 -WheelCenter。
	 *  自转只改 Pivot 的 Rotation，位置恒定 —— 不再每帧做位置补偿抵消公转。 */
	UPROPERTY()
	TArray<TObjectPtr<USceneComponent>> RX7WheelPivots;
	/** ★ 12-03 前轮视觉转向：原版 HTML frontPivots[f].rotation.y=wheelAng，
	 *  UE 旧版视觉轮只自转不转向（Chaos 物理轮在转但看不到），表现为"方向盘不回正"。
	 *  这里单独记录前轮 Pivot（WheelCenter.Y>0），Tick 里叠加绕车身 Z 的转向角，
	 *  松手后随 GetSteeringInput 归零而回正。 */
	UPROPERTY()
	TArray<TObjectPtr<USceneComponent>> RX7FrontWheelPivots;
	float RX7WheelSpin = 0.f;
	float VisualSteerAngle = 0.f;

	/** 车体视觉根节点：车身/轮子都挂在它下面。转向侧倾/俯仰只作用它，
	 *  摄像机保持零 Roll —— 对齐 HTML 原版 carPitch 而非 camera.rotation.z。 */
	UPROPERTY()
	TObjectPtr<USceneComponent> RX7VisualRoot;
	float VisualLeanRoll = 0.f;
	float VisualPitch = 0.f;
	/** 撞击抖动 0..1：只叠加在车体视觉旋转上，相机 Roll 永远保持 0 */
	float DamageShake = 0.f;
	/** 用向下射线测量地面，把整车贴到路面上；替代旧版硬编码 -225cm（会把车埋进地里） */
	void AlignRX7VisualToGround(APawn* Pawn);

	/** 延迟强制接管玩家视角（模板 PlayerController 会在 BeginPlay 后重置 ViewTarget） */
	void ForceCamera();
	FTimerHandle CameraTimer;
	/** 每帧跟随速度/转向做 FOV 变化 + 侧倾（HTML 版的手感来源） */
	void UpdateCameraMotion(float DeltaTime, float SpeedCmS, float Steer);
	TObjectPtr<UCameraComponent> ActiveCam;
	float BaseFov = 74.f;
	float LeanRoll = 0.f;

	/** 键盘热键（对齐 HTML 原版）：
	 *  P 自动巡航 / C 视角 / T 光照 / M 声效 / R 回起点 /
	 *  L 自学习面板 / H 帮助 / G 车型
	 *
	 *  双通道：UE 的 IsInputKeyDown + HTML UI 的 keydown（CEF 抢焦点兜底）。
	 *  两条路都汇入 DispatchKey，用 250ms 时间窗 + 物理键状态去重，避免切两次视角。 */
	void HandleHotkeys();
	void DispatchKey(int32 KeyIdx, bool bDown);
	static int32 HotkeyIndexFromChar(TCHAR Ch);
	enum { HK_COUNT = 12 };
	bool bPrevKey[HK_COUNT] = {false, false, false, false, false, false, false, false, false, false, false, false};
	double LastKeyDownTime[HK_COUNT] = {0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0};
	/** HTML 侧已自行切换面板的时刻；UE 轮询到同一按键时不再重复 Exec */
	double LastUiKeyTime[HK_COUNT] = {0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0};
	float HudTimer = 0.f;

	/** 当前档位 / 转速 / 圈速（供 HTML UI 显示） */
	int32 CurGear = 0;
	float CurRpm = 1000.f;
	float LapTime = 0.f;
	float BestLap = 0.f;
	float PrevS = 0.f;
	int32 ViewMode = 0;
	int32 LightIdx = 0;
	FString LightName = TEXT("正午");

	/** ★ 车损/爆胎系统已移除（用户要求「送走」）：
	 *  下列字段/函数只作为旧存档、联机字段与调用点的兼容壳保留，
	 *  永远保持满值，不再影响动力、抓地、极速、跑偏、颜色或 HUD。 */
	float CarHealth = 100.f;
	float CarDamage = 0.f;
	int32 CarDamageParts = 0;
	double LastDamageTime = -10.0;
	void ApplyDamage(float Impact, float SpeedMs, int32 Side, float FrontBias);
	int32 DamagePartBits(int32 Side, float FrontBias) const;
	void UpdateDamageVisual(float DeltaTime);
	UPROPERTY()
	TArray<TObjectPtr<UMaterialInstanceDynamic>> RX7BodyMIDs;

	/** 四轮槽位索引 0=FL 1=FR 2=RL 3=RR；爆胎/磨损已移除，
	 *  只保留 Pivot 引用用于保持原厂轮胎尺寸。 */
	float TireIntegrity[4] = {100.f, 100.f, 100.f, 100.f};
	bool bTireBlown[4] = {false, false, false, false};
	float TireGrip = 1.f;
	float TireDragN = 0.f;
	float TireVmaxScale = 1.f;
	float TirePull = 0.f;
	UPROPERTY()
	TArray<TObjectPtr<USceneComponent>> RX7TirePivotsFL;
	UPROPERTY()
	TArray<TObjectPtr<USceneComponent>> RX7TirePivotsFR;
	UPROPERTY()
	TArray<TObjectPtr<USceneComponent>> RX7TirePivotsRL;
	UPROPERTY()
	TArray<TObjectPtr<USceneComponent>> RX7TirePivotsRR;
	void WearTiresFromHit(float Impact, float SpeedMs, int32 Side, float FrontBias);
	void UpdateTireEffects(float DeltaTime, float SpeedCmS);
	void ApplyTireVisual();

	/** HTML 版后台进化引擎（CEF 里的 RX7Trainer）实时状态，供自学习面板显示 */
	int32 BgGen = 0;
	int32 BgEval = 0;
	float BgBest = 0.f;
	int32 BgApplied = 0;
	FString BgAlgo = TEXT("狂飙 · 激进进化策略");

	/** 光照时段预设：0 正午 / 1 黄昏 / 2 清晨（改阳光角度、色温、天光、雾色） */
	void ApplyLightPreset(int32 Idx);
	/** 引擎声：程序化合成（WebAudio 等价移植，零素材依赖） */
	bool bEngineSound = true;
	TObjectPtr<URX7EngineAudio> EngineAudio;
	TObjectPtr<UAudioComponent> EngineAudioComp;
	/** 当前油门输入 0..1，UI 计算转速用 */
	float MovThrottle = 0.f;

	/** 把当前驾驶与学习状态推给 HTML UI */
	void PushUIState(const FVector& Loc, float Speed);
	/** 处理 HTML UI 按钮命令 */
	void HandleUICommand(const FString& Cmd);
	/** 联机：CEF 收到的原版 state 包转成 UE ghost 车 */
	void UpdateNetGhost(const FString& Params);
	void ClearNetGhosts(const FString& Id = FString());
	UPROPERTY()
	TMap<int32, TObjectPtr<AActor>> NetGhosts;

	/** 逐千米视觉对比：文件轮询传送（Saved/km_cmd.txt -> km_ack.txt）
	 *  Python 写 "serial idx"，UE 侧读到新 serial 就把车放到 GRX7Track[idx]。 */
	void PollCompareCommand();
	void TeleportToIdx(int32 Idx);
	int32 CompareCmdSerial = -1;
	float ComparePollTimer = 0.f;

	static float Approach(float Cur, float Target, float Rate, float DT);
	float WrapAngle(float A) const;
	int32 FindNearest(float X, float Y, int32 Guess) const;
	/** 把 HTML src/auto-core.js::rx7PhysicsStep 的 Pacejka/载荷转移/横摆阻尼
	 *  桥接到 Chaos：水平速度由纯函数模型推进，Z 仍交给 Chaos 做地面碰撞。 */
	void ApplyHTMLPhysicsBridge(float DeltaTime,
	                            UChaosWheeledVehicleMovementComponent* Mov,
	                            bool bAutoDrive);
	float PhysAx = 0.f;
	float PhysAy = 0.f;
	int32 PhysTrackIdx = 0;
	/** ★ 2.3.2 物理状态自治：不再每帧从 Chaos 读回水平速度/横摆，
	 *  否则 Chaos 默认轮胎阻力会叠加到 HTML 同源模型上（两套物理打架，
	 *  UE 体感像老车）。这里保存纯函数模型自己的状态，Chaos 只负责
	 *  地面/垂直/位置积分。护栏撞击或传送后调用 ResyncPhysicsFromChaos。 */
	float PhysVx = 0.f;        // m/s，车头方向
	float PhysVy = 0.f;        // m/s，车右方向
	float PhysYawRate = 0.f;   // rad/s
	bool bPhysStateValid = false;
	void ResyncPhysicsFromChaos(APawn* Pawn);
	/** 与 HTML 同步的附加视觉：FD/FC 双车型、车灯、胎痕。
	 *  FD/FC 部件两套同时装好，只切可见性；车灯跟随 T 时段与刹车；
	 *  胎痕是 180 个世界空间静态网格循环池，不挂 Pawn，避免跟着车跑。 */
	int32 CarKind = 0; // 0=FD3S 1=FC
	float LastSlipMps = 0.f;
	float LastSkidDropTime = 0.f;
	int32 SkidIdx = 0;
	TArray<TObjectPtr<UStaticMeshComponent>> RX7FDComps;
	TArray<TObjectPtr<UStaticMeshComponent>> RX7FCComps;
	TArray<TObjectPtr<UActorComponent>> RX7Headlights;
	TArray<TObjectPtr<UActorComponent>> RX7Taillights;
	TObjectPtr<AActor> SkidActor;
	TArray<TObjectPtr<UStaticMeshComponent>> SkidComps;
	void SetCarKind(int32 Kind);
	void InstallCarLights(APawn* Pawn, const FRotator& VisualYaw);
	void UpdateCarLights(float BrakeInput);
	void InitSkidMarks();
	void DropSkidMarks(const FVector& Loc, float YawDeg);
	/** 1.1.1R1 护栏碰撞：投影 + 硬限位 + 法向恢复 + 切向刮擦 + 横摆冲量。
	 *  返回撞击强度 0..1（excess/120cm + 0.25），与 HTML 版 src/physics.js 同口径；
	 *  OutSide: +1=右侧 / -1=左侧，OutFrontBias: 前轮吃伤权重 0.25..0.85。 */
	float ClampToGuardRail(APawn* Pawn, int32& OutSide, float& OutFrontBias);
};
