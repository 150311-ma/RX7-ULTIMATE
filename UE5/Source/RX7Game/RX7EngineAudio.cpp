#include "RX7EngineAudio.h"

namespace
{
	constexpr int32 kSampleRate = 22050;
	constexpr float kTwoPi = 6.28318530718f;
}

URX7EngineAudio::URX7EngineAudio(const FObjectInitializer& ObjectInitializer)
	: Super(ObjectInitializer)
{
	NumChannels = 1;
	SetSampleRate(kSampleRate);
	Duration = INDEFINITELY_LOOPING_DURATION;
	bLooping = true;
	SoundGroup = SOUNDGROUP_Default;
}

void URX7EngineAudio::SetEngineState(float InRpm, float InLoad, bool bInRunning)
{
	TargetRpm.store(FMath::Clamp(InRpm, 600.f, 9000.f), std::memory_order_relaxed);
	TargetLoad.store(FMath::Clamp(InLoad, 0.f, 1.f), std::memory_order_relaxed);
	Running.store(bInRunning ? 1 : 0, std::memory_order_relaxed);
}

int32 URX7EngineAudio::OnGeneratePCMAudio(TArray<uint8>& OutAudio, int32 NumSamples)
{
	if (NumSamples <= 0)
	{
		return 0;
	}

	OutAudio.AddUninitialized(NumSamples * sizeof(int16));
	int16* Out = reinterpret_cast<int16*>(OutAudio.GetData());

	const float RpmTarget = TargetRpm.load(std::memory_order_relaxed);
	const float LoadTarget = TargetLoad.load(std::memory_order_relaxed);
	const bool bRunning = Running.load(std::memory_order_relaxed) != 0;

	/* 一阶低通：转速/负载突变时不炸音。All state is audio-thread private. */
	const float RpmK = 0.0015f;
	const float LoadK = 0.004f;
	const float GainK = 0.004f;
	const float GainTarget = bRunning ? 1.f : 0.f;
	if (!bRunning && CurGain < 0.001f)
	{
		CurGain = 0.f;
	}

	for (int32 i = 0; i < NumSamples; ++i)
	{
		CurRpm += (RpmTarget - CurRpm) * RpmK;
		CurLoad += (LoadTarget - CurLoad) * LoadK;
		CurGain += (GainTarget - CurGain) * GainK;

		/* 四冲程：每两转一个工作循环 → rpm/60*2 次/秒 */
		const float F0 = FMath::Max(20.f, CurRpm / 60.f * 2.f);
		Phase += kTwoPi * F0 / (float)kSampleRate;
		if (Phase > kTwoPi)
		{
			Phase -= kTwoPi;
		}

		/* 谐波堆叠：低转偏沉、高转偏尖 */
		float S = FMath::Sin(Phase) * 0.55f
		        + FMath::Sin(Phase * 2.f) * 0.26f
		        + FMath::Sin(Phase * 3.f) * 0.14f
		        + FMath::Sin(Phase * 4.f) * 0.07f;

		/* 线性同余噪声 → 进气/排气沙哑 */
		NoiseSeed = NoiseSeed * 1664525u + 1013904223u;
		const float N = (float)((NoiseSeed >> 9) & 0xFFFF) / 32768.f - 1.f;
		S += N * (0.05f + 0.16f * CurLoad);

		S *= (0.30f + 0.70f * CurLoad) * 0.20f * CurGain;

		const int32 V = (int32)FMath::Clamp(S * 32767.f, -32767.f, 32767.f);
		Out[i] = (int16)V;
	}

	return NumSamples;
}
