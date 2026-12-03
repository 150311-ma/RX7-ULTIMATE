#include "RX7SelfLearner.h"

#include "Kismet/GameplayStatics.h"
#include "Engine/Engine.h"

namespace RX7LearnConst
{
	/** 与 HTML 版 autopilot.js 一致：5 秒窗口、1.5 秒头尾横向误差趋势 */
	constexpr float WINDOW_SEC = 5.f;
	constexpr float EDGE_SEC = 1.5f;

	/** 判定脱轨的横向误差阈值（厘米）：15 米 */
	constexpr float OFF_TRACK_CM = 1500.f;

	/** 出厂参数版本戳；升级出厂参数时必须递增，旧存档整体作废 */
	constexpr int32 REV = 1;
	const TCHAR* SLOT = TEXT("RX7AutoLearn");

	/** 奖励权重（与 HTML 版 wSpeed/wLat/wOff/wSteer 一致） */
	constexpr float W_SPEED = 0.55f;
	constexpr float W_LAT = 1.f;
	constexpr float W_OFF = 3.f;
	constexpr float W_STEER = 0.06f;

	struct FBound
	{
		float Lo;
		float Hi;
	};

	/** 参数索引：0 VMAX 1 BRK 2 CornerScale 3 SgNum 4 KLatBase */
	const FBound BOUNDS[5] = {
		{16.f, 42.f},       // VMAX m/s
		{1.5f, 9.f},        // BRK m/s^2
		{0.35f, 0.95f},     // CornerScale
		{4.f, 18.f},        // SgNum
		{0.02f, 0.18f}      // KLatBase
	};
}

URX7SelfLearner::URX7SelfLearner()
{
	PrimaryComponentTick.bCanEverTick = false;
	Params = FRX7LearnParams();
	Best = Params;
	LastAction = TEXT("FRESH");
}

void URX7SelfLearner::BeginPlay()
{
	Super::BeginPlay();
	LoadProgress();
	UE_LOG(LogTemp, Warning,
		TEXT("RX7LEARN init gen=%d best=%.4f vmax=%.3f brk=%.3f cs=%.4f sg=%.3f klat=%.4f act=%s"),
		Generation, BestScore, Params.VMAX, Params.BRK, Params.CornerScale,
		Params.SgNum, Params.KLatBase, *LastAction);
}

float URX7SelfLearner::ClampParam(int32 Index, float Value)
{
	const RX7LearnConst::FBound& B = RX7LearnConst::BOUNDS[Index];
	return FMath::Clamp(Value, B.Lo, B.Hi);
}

void URX7SelfLearner::StepParam(FRX7LearnParams& P, int32 Index, float Factor)
{
	float* Fields[5] = {&P.VMAX, &P.BRK, &P.CornerScale, &P.SgNum, &P.KLatBase};
	*Fields[Index] = ClampParam(Index, *Fields[Index] * Factor);
}

float URX7SelfLearner::RewardOf(float LatM, float SpeedMps, float TargetMps,
                                float SteerTarget, bool bOffTrack)
{
	const float LatN = FMath::Abs(LatM) / 6.6f;
	return RX7LearnConst::W_SPEED * FMath::Min(SpeedMps / 30.f, 1.2f)
	     - RX7LearnConst::W_LAT * FMath::Min(LatN * LatN, 2.56f)
	     - (bOffTrack ? RX7LearnConst::W_OFF : 0.f)
	     - RX7LearnConst::W_STEER * FMath::Abs(SteerTarget);
}

void URX7SelfLearner::Observe(float LatCm, float SpeedCmS, float TargetCmS,
                              float SteerTarget, bool bOffTrack, float DeltaTime)
{
	if (!(DeltaTime > 0.f))
	{
		return;
	}
	TotalSeconds += DeltaTime;
	if (!bLearningEnabled)
	{
		return;
	}

	const float LatM = FMath::Abs(LatCm) / 100.f;
	const float SpeedMps = SpeedCmS / 100.f;
	const float TargetMps = FMath::Max(1.f, TargetCmS / 100.f);

	Acc.DT += DeltaTime;
	Acc.Reward += RewardOf(LatM, SpeedMps, TargetMps, SteerTarget, bOffTrack) * DeltaTime;

	const float T = Acc.DT - DeltaTime;
	if (T < RX7LearnConst::EDGE_SEC)
	{
		Acc.LatEarly += LatM * DeltaTime;
		Acc.LatEarlyDT += DeltaTime;
	}
	if (T > RX7LearnConst::WINDOW_SEC - RX7LearnConst::EDGE_SEC)
	{
		Acc.LatLate += LatM * DeltaTime;
		Acc.LatLateDT += DeltaTime;
	}
	if (bOffTrack)
	{
		Acc.OffDT += DeltaTime;
	}
	Acc.SpeedSum += SpeedMps * DeltaTime;
	Acc.TargetSum += TargetMps * DeltaTime;
	Acc.SteerSum += FMath::Abs(SteerTarget) * DeltaTime;
	Acc.AbsLatMax = FMath::Max(Acc.AbsLatMax, LatM);

	if (Acc.DT >= RX7LearnConst::WINDOW_SEC)
	{
		FinishWindow();
	}
}

void URX7SelfLearner::FinishWindow()
{
	if (Acc.DT < 1.f)
	{
		Acc.Reset();
		return;
	}

	const auto Ratio = [](float A, float B) { return B > 0.01f ? A / B : 0.f; };
	const float OffRatio = Acc.OffDT / Acc.DT;
	const float LatEarly = Ratio(Acc.LatEarly, Acc.LatEarlyDT);
	const float LatLate = Ratio(Acc.LatLate, Acc.LatLateDT);
	const float LatTrend = LatLate - LatEarly;
	const float SpeedRatio = Ratio(Acc.SpeedSum, Acc.TargetSum);
	const float SteerMean = Ratio(Acc.SteerSum, Acc.DT);
	const float Score = Acc.Reward / Acc.DT;

	FString Acts;
	if (OffRatio > 0.02f || LatTrend > 0.45f || Acc.AbsLatMax > 6.6f)
	{
		/* 往外跑 / 脱轨：更早刹车、压低极速、加强回中 */
		StepParam(Params, 0, 0.985f);
		StepParam(Params, 1, 1.02f);
		StepParam(Params, 2, 0.992f);
		StepParam(Params, 4, 1.02f);
		Acts += TEXT("OUTWARD_EARLY_BRAKE ");
	}
	else if (SpeedRatio < 0.72f && OffRatio <= 0.f)
	{
		/* 太保守：缓慢放开速度 */
		StepParam(Params, 0, 1.012f);
		StepParam(Params, 1, 0.994f);
		StepParam(Params, 2, 1.006f);
		Acts += TEXT("SLOW_SPEED_UP ");
	}
	else if (LatTrend < -0.15f && OffRatio <= 0.f && SpeedRatio < 0.9f)
	{
		StepParam(Params, 0, 1.006f);
		Acts += TEXT("STABLE_TINY_UP ");
	}

	if (SteerMean > 0.55f)
	{
		StepParam(Params, 3, 0.99f);
		Acts += TEXT("STEER_JITTER_DOWN ");
	}
	else if (SteerMean < 0.16f && LatTrend > 0.2f)
	{
		StepParam(Params, 3, 1.01f);
		Acts += TEXT("SLOW_RETURN_UP ");
	}

	/* 精英保留：分数创新高才更新 best；连续 3 个窗口变差则回滚 */
	if (!bHasBest || Score > BestScore)
	{
		BestScore = Score;
		Best = Params;
		bHasBest = true;
		Improved++;
		BadStreak = 0;
		Acts += TEXT("NEW_BEST ");
	}
	else
	{
		BadStreak++;
		if (BadStreak >= 3)
		{
			Params = Best;
			BadStreak = 0;
			Acts += TEXT("ROLLBACK ");
		}
	}

	Generation++;
	LastScore = Score;
	LastAction = Acts.IsEmpty() ? TEXT("HOLD") : Acts;
	HistoryScore.Add(Score);
	if (HistoryScore.Num() > 240)
	{
		HistoryScore.RemoveAt(0);
	}

	UE_LOG(LogTemp, Warning,
		TEXT("RX7LEARN gen=%d score=%.4f best=%.4f off=%.3f latTrend=%.2f spd=%.2f vmax=%.3f brk=%.3f cs=%.4f sg=%.3f klat=%.4f act=%s"),
		Generation, Score, BestScore, OffRatio, LatTrend, SpeedRatio,
		Params.VMAX, Params.BRK, Params.CornerScale, Params.SgNum, Params.KLatBase,
		*LastAction);

	if (Generation % 3 == 0)
	{
		SaveProgress();
	}
	Acc.Reset();
}

void URX7SelfLearner::SetLearningEnabled(bool bOn)
{
	bLearningEnabled = bOn;
	LastAction = bOn ? TEXT("LEARN_ON") : TEXT("LEARN_OFF");
	if (bOn)
	{
		Acc.Reset();
	}
}

void URX7SelfLearner::ResetToFactory()
{
	Params = FRX7LearnParams();
	Best = Params;
	bHasBest = false;
	BestScore = 0.f;
	Generation = 0;
	Improved = 0;
	BadStreak = 0;
	TotalSeconds = 0.f;
	HistoryScore.Empty();
	Acc.Reset();
	LastAction = TEXT("RESET_FACTORY");
	SaveProgress();
	UE_LOG(LogTemp, Warning, TEXT("RX7LEARN reset to factory"));
}

void URX7SelfLearner::ApplyExternalBest(float InVMAX, float InBRK,
                                        float InCornerScale, float InSgNum,
                                        float InKLatBase, int32 InBgGen,
                                        float InBgScore, int32 InBgApplied)
{
	Params.VMAX = ClampParam(0, InVMAX);
	Params.BRK = ClampParam(1, InBRK);
	Params.CornerScale = ClampParam(2, InCornerScale);
	Params.SgNum = ClampParam(3, InSgNum);
	Params.KLatBase = ClampParam(4, InKLatBase);
	Best = Params;
	bHasBest = true;
	BestScore = InBgScore;
	LastScore = InBgScore;
	Generation = FMath::Max(Generation, InBgGen);
	Improved++;
	BadStreak = 0;
	LastAction = FString::Printf(TEXT("BG_BEST gen=%d applied=%d"), InBgGen, InBgApplied);
	Acc.Reset();
	SaveProgress();
	UE_LOG(LogTemp, Warning,
		TEXT("RX7LEARN bg best applied gen=%d score=%.4f vmax=%.3f brk=%.3f cs=%.4f sg=%.3f klat=%.4f"),
		InBgGen, InBgScore, Params.VMAX, Params.BRK, Params.CornerScale,
		Params.SgNum, Params.KLatBase);
}

void URX7SelfLearner::SaveProgress() const
{
	URX7LearnSave* S = Cast<URX7LearnSave>(
		UGameplayStatics::CreateSaveGameObject(URX7LearnSave::StaticClass()));
	if (!S)
	{
		return;
	}
	S->Rev = RX7LearnConst::REV;
	S->bHasBest = bHasBest;
	S->Params = Params;
	S->Best = Best;
	S->BestScore = BestScore;
	S->Generation = Generation;
	S->Improved = Improved;
	S->TotalSeconds = TotalSeconds;
	S->HistoryScore = HistoryScore;
	UGameplayStatics::SaveGameToSlot(S, RX7LearnConst::SLOT, 0);
}

void URX7SelfLearner::LoadProgress()
{
	if (!UGameplayStatics::DoesSaveGameExist(RX7LearnConst::SLOT, 0))
	{
		LastAction = TEXT("FRESH");
		return;
	}
	URX7LearnSave* S = Cast<URX7LearnSave>(
		UGameplayStatics::LoadGameFromSlot(RX7LearnConst::SLOT, 0));
	if (!S || S->Rev != RX7LearnConst::REV)
	{
		LastAction = TEXT("REV_MISMATCH_FRESH");
		return;
	}

	Params = S->Params;
	Params.VMAX = ClampParam(0, Params.VMAX);
	Params.BRK = ClampParam(1, Params.BRK);
	Params.CornerScale = ClampParam(2, Params.CornerScale);
	Params.SgNum = ClampParam(3, Params.SgNum);
	Params.KLatBase = ClampParam(4, Params.KLatBase);

	Best = S->Best;
	Best.VMAX = ClampParam(0, Best.VMAX);
	Best.BRK = ClampParam(1, Best.BRK);
	Best.CornerScale = ClampParam(2, Best.CornerScale);
	Best.SgNum = ClampParam(3, Best.SgNum);
	Best.KLatBase = ClampParam(4, Best.KLatBase);

	bHasBest = S->bHasBest;
	BestScore = S->BestScore;
	Generation = S->Generation;
	Improved = S->Improved;
	TotalSeconds = S->TotalSeconds;
	HistoryScore = S->HistoryScore;
	if (HistoryScore.Num() > 240)
	{
		HistoryScore.RemoveAt(HistoryScore.Num() - 240, 240);
	}
	LastAction = TEXT("RESTORED");
}

FString URX7SelfLearner::GetStatusText() const
{
	return FString::Printf(
		TEXT("GEN=%d SCORE=%.3f BEST=%.3f VMAX=%.2f BRK=%.2f CS=%.3f SG=%.2f KLAT=%.4f [%s]"),
		Generation, LastScore, BestScore, Params.VMAX, Params.BRK,
		Params.CornerScale, Params.SgNum, Params.KLatBase, *LastAction);
}
