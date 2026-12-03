#pragma once

#include "CoreMinimal.h"
#include "Sound/SoundWaveProcedural.h"
#include <atomic>
#include "RX7EngineAudio.generated.h"

/**
 * 程序化引擎声。
 *
 * 为什么不用音频资源：工程里没有任何 wav/ogg，而 HTML 原版本来就是 WebAudio
 * 实时合成（振荡器 + 噪声），不是素材。搬到 UE 就用 USoundWaveProcedural
 * 在音频线程里按 RPM 现算采样，效果等价且零素材依赖。
 *
 * 合成思路（对应 HTML 版 engine 音色）：
 *   基频 = rpm / 60 * 2   （四冲程两转一个工作循环）
 *   叠 2/3/4 次谐波做「金属敲击」的厚度，再混白噪声当进气/排气沙哑声。
 */
UCLASS()
class RX7GAME_API URX7EngineAudio : public USoundWaveProcedural
{
	GENERATED_BODY()

public:
	/* UE5.8 的 USoundWaveProcedural 没有默认构造函数，必须转发 FObjectInitializer */
	URX7EngineAudio(const FObjectInitializer& ObjectInitializer);

	/** 游戏线程每帧写目标值；音频线程自己平滑，避免爆音 */
	void SetEngineState(float InRpm, float InLoad, bool bInRunning);

	virtual int32 OnGeneratePCMAudio(TArray<uint8>& OutAudio, int32 NumSamples) override;

private:
	std::atomic<float> TargetRpm{ 1000.f };
	std::atomic<float> TargetLoad{ 0.f };
	std::atomic<int32> Running{ 0 };

	/* 音频线程私有状态，不要跨线程读 */
	float CurRpm = 1000.f;
	float CurLoad = 0.f;
	float CurGain = 0.f;
	float Phase = 0.f;
	uint32 NoiseSeed = 0x9E3779B9u;
};
