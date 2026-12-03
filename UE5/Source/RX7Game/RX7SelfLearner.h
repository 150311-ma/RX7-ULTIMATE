#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "GameFramework/SaveGame.h"
#include "RX7SelfLearner.generated.h"

/**
 * 在线学习参数 —— 单位与 HTML 版 src/autopilot.js 完全一致（米 / 米每秒 / 米每二次方秒）。
 * AutoPilot 读取时乘 100 转成 UE 的厘米量纲。
 * 只学习 5 个对驾驶影响最大的参数；其余参数沿用出厂值，避免搜索空间过大。
 */
USTRUCT(BlueprintType)
struct FRX7LearnParams
{
	GENERATED_BODY()

	/** 巡航极速上限 (m/s)，边界 [16,42] */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "RX7|Learn")
	float VMAX = 30.709645f;

	/** 弯道安全制动减速度 (m/s^2)，边界 [1.5,9] */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "RX7|Learn")
	float BRK = 7.829244f;

	/** 弯道限速折算系数，边界 [0.35,0.95] */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "RX7|Learn")
	float CornerScale = 0.73175f;

	/** Pure Pursuit 转向增益分子，边界 [4,18] */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "RX7|Learn")
	float SgNum = 15.958862f;

	/** 横向误差回中增益（对「米」），边界 [0.02,0.18] */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "RX7|Learn")
	float KLatBase = 0.040019f;
};

/** 持久化存档：只存必要字段，避免 UPROPERTY 裸指针参与序列化 */
UCLASS()
class RX7GAME_API URX7LearnSave : public USaveGame
{
	GENERATED_BODY()

public:
	UPROPERTY()
	int32 Rev = 0;

	UPROPERTY()
	bool bHasBest = false;

	UPROPERTY()
	FRX7LearnParams Params;

	UPROPERTY()
	FRX7LearnParams Best;

	UPROPERTY()
	float BestScore = 0.f;

	UPROPERTY()
	int32 Generation = 0;

	UPROPERTY()
	int32 Improved = 0;

	UPROPERTY()
	float TotalSeconds = 0.f;

	/** 最近若干窗口的得分，用于 UI 画学习曲线 */
	UPROPERTY()
	TArray<float> HistoryScore;
};

/**
 * RX7 在线自学习组件 —— 从 HTML 版 src/autopilot.js::RX7Auto.observe() 移植。
 *
 * 真实驾驶无法重跑「同一段弯」做 A/B 对比，所以不做候选对照实验，
 * 改为「观测信号 -> 小步有界调整」+ 精英保留回滚：
 *   每 5 秒评估一次窗口指标（外跑比例 / 前后 1.5 秒横向误差趋势 /
 *   速度达成率 / 转向抖动），按规则微调参数；连续 3 个窗口变差则回滚
 *   到历史最优。结果用 SaveGame 跨会话持久化。
 *
 * 本组件作为 URX7AutoPilot 的默认子对象创建，自动驾驶每帧调用 Observe()。
 */
UCLASS(ClassGroup = (RX7), meta = (BlueprintSpawnableComponent))
class RX7GAME_API URX7SelfLearner : public UActorComponent
{
	GENERATED_BODY()

public:
	URX7SelfLearner();

	virtual void BeginPlay() override;

	/** 返回当前参数（米制实时引用，热路径只读，不要长期持有） */
	const FRX7LearnParams& GetParams() const { return Params; }

	/**
	 * 每帧观测。LatCm / SpeedCmS / TargetCmS 均为 UE 厘米量纲，
	 * 内部自行换算成米制，与 HTML 版评分量纲保持一致。
	 */
	void Observe(float LatCm, float SpeedCmS, float TargetCmS,
	             float SteerTarget, bool bOffTrack, float DeltaTime);

	UFUNCTION(BlueprintCallable, Category = "RX7|Learn")
	void SetLearningEnabled(bool bOn);

	UFUNCTION(BlueprintPure, Category = "RX7|Learn")
	bool IsLearningEnabled() const { return bLearningEnabled; }

	/** 丢弃所学，恢复出厂参数 */
	UFUNCTION(BlueprintCallable, Category = "RX7|Learn")
	void ResetToFactory();

	/** 立即把当前进度写入存档 */
	UFUNCTION(BlueprintCallable, Category = "RX7|Learn")
	void SaveProgress() const;

	/**
	 * 接收 HTML 版后台进化引擎（CEF 里的 RX7Trainer）新验证出的最优参数。
	 * 双方只共用 UE 驾驶真正使用的 5 个参数，避免把自行车模型专属参数带进 Chaos。
	 */
	void ApplyExternalBest(float InVMAX, float InBRK, float InCornerScale,
	                       float InSgNum, float InKLatBase,
	                       int32 InBgGen, float InBgScore, int32 InBgApplied);

	/** 供 UI / 控制台显示的一行中文状态 */
	UFUNCTION(BlueprintPure, Category = "RX7|Learn")
	FString GetStatusText() const;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "RX7|Learn")
	int32 Generation = 0;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "RX7|Learn")
	int32 Improved = 0;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "RX7|Learn")
	float LastScore = 0.f;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "RX7|Learn")
	float BestScore = 0.f;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "RX7|Learn")
	float TotalSeconds = 0.f;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "RX7|Learn")
	FString LastAction;

private:
	void LoadProgress();
	void FinishWindow();
	static void StepParam(FRX7LearnParams& P, int32 Index, float Factor);
	static float ClampParam(int32 Index, float Value);
	static float RewardOf(float LatM, float SpeedMps, float TargetMps,
	                      float SteerTarget, bool bOffTrack);

	bool bLearningEnabled = true;

	FRX7LearnParams Params;
	FRX7LearnParams Best;
	bool bHasBest = false;
	int32 BadStreak = 0;

	/** 5 秒窗口累加器 */
	struct FWindowAcc
	{
		float DT = 0.f;
		float Reward = 0.f;
		float LatEarly = 0.f;
		float LatEarlyDT = 0.f;
		float LatLate = 0.f;
		float LatLateDT = 0.f;
		float OffDT = 0.f;
		float SpeedSum = 0.f;
		float TargetSum = 0.f;
		float SteerSum = 0.f;
		float AbsLatMax = 0.f;
		void Reset() { *this = FWindowAcc(); }
	};
	FWindowAcc Acc;

	TArray<float> HistoryScore;
};
