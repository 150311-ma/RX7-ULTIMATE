#include "RX7AutoPilot.h"

#include "RX7SelfLearner.h"
#include "RX7WebUI.h"
#include "RX7EngineAudio.h"
#include "RX7TrackData.h"
#include "RX7TreeField.h"
#include "Components/AudioComponent.h"
#include "Sound/SoundBase.h"
#include "ChaosWheeledVehicleMovementComponent.h"
#include "Camera/CameraComponent.h"
#include "Components/SceneComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/PrimitiveComponent.h"
#include "Components/SpotLightComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "TimerManager.h"
#include "Camera/PlayerCameraManager.h"
#include "Kismet/GameplayStatics.h"
#include "InputCoreTypes.h"
#include "Engine/Engine.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "Engine/DirectionalLight.h"
#include "Engine/SkyLight.h"
#include "Engine/ExponentialHeightFog.h"
#include "Engine/PostProcessVolume.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "HAL/FileManager.h"
#include "HAL/IConsoleManager.h"
#include "Math/RotationMatrix.h"

/* 出厂参数来自 src/autopilot.js（自学习训练后的最优值）。
   HTML 版用「米」；赛道点与 Chaos 速度用「厘米」，这里统一乘 100。 */
namespace RX7AutoParams
{
	constexpr float VMAX        = 3070.9645f;   // 30.709645 m/s
	constexpr float BRK         = 782.9244f;    // 7.829244 m/s^2
	constexpr float CornerScale = 0.73175f;
	constexpr int32 ScanPoints  = 235;
	constexpr float ScanDist    = 48990.0185f;  // 489.900185 m
	constexpr float TargetMin   = 1596.5632f;   // 15.965632 m/s
	constexpr float ThrHyst     = 13.7508f;     // 0.137508 m/s
	constexpr float BrkHyst     = 216.9236f;    // 2.169236 m/s
	constexpr float LookBase    = 740.4734f;    // 7.404734 m
	constexpr float LookScale   = 51.8247f;     // 0.518247
	constexpr float LookMin     = 721.6765f;
	constexpr float LookMax     = 1350.2851f;
	constexpr float TurnLimit   = 0.79566f;
	constexpr float SgNum       = 15.958862f;   // 对 m/s 使用
	constexpr float SgMin       = 0.793557f;
	constexpr float SgMax       = 1.158925f;
	constexpr float KLatBase    = 0.040019f;    // 对「米」横向误差使用
	constexpr float KLatScale   = 0.000546f;
	constexpr float KLatMin     = 0.073772f;
	constexpr float KLatMax     = 0.143656f;
	/* HTML auto-core.js 物理保护参数（米制），供 Chaos 桥接层复用 */
	constexpr float SlipSpeedGate = 8.025743f;
	constexpr float SlipThreshold = 0.566333f;
	constexpr float YawGapThreshold = 0.604216f;
	constexpr float YawGapDamp = 0.26551f;
	constexpr float YawDampBase = 2.604521f;
	constexpr float SlipDampThreshold = 0.345429f;
	constexpr float YawDampGain = 16.801919f;
	constexpr float YawRateLimit = 1.3081f;
}

namespace
{
	static float RX7TreeRand(int32 I, int32 Salt)
	{
		uint32 X = (uint32)I * 1103515245u + (uint32)Salt * 12345u + 987654321u;
		X ^= X >> 13;
		X = X * 1274126177u;
		return float((X >> 8) & 0xFFFF) / 65535.0f;
	}

	/* 运行时用 HISM 铺真树： editor 里那些 StaticMeshActor 方案在 660 棵时
	   已经明显稀，继续堆 actor 会把 draw call 打爆。这里 2636 棵只占 4 组
	   实例网格；资产由 DefaultGame.ini 的 RX7Game/写实树 cook 目录打进 pak。 */
	static void SpawnRX7RealTrees(UWorld* World, int32 Stride = 3, float EndCullCm = 0.f)
	{
		Stride = FMath::Clamp(Stride, 2, 20);
		if (!World)
		{
			return;
		}

	/* ★ 12-02 终版：岛树(island_tree_01)的叶片 primitive 在 cooked 后
	   section 完全丢失（实测 section1=0 面），满屏只剩枯枝，就是用户反复
	   看到的「粑粑/秃枝」根因；冷杉(fir_sapling)细枝 section 实测正常。
	   所以池子只用冷杉 a/b/c 三变体：针叶树形态自然、不需要任何球团。
	   面数靠两点压：① 不再 5 球叠出上万个实例；② 数量降到约 880 棵。 */
	static const TCHAR* Paths[3] = {
		TEXT("/Game/RX7Game/写实树/fir_sapling_medium/fir_sapling_medium_1k/StaticMeshes/fir_sapling_medium_a_LOD0.fir_sapling_medium_a_LOD0"),
		TEXT("/Game/RX7Game/写实树/fir_sapling_medium/fir_sapling_medium_1k/StaticMeshes/fir_sapling_medium_b_LOD0.fir_sapling_medium_b_LOD0"),
		TEXT("/Game/RX7Game/写实树/fir_sapling_medium/fir_sapling_medium_1k/StaticMeshes/fir_sapling_medium_c_LOD0.fir_sapling_medium_c_LOD0"),
	};
	UStaticMesh* Meshes[3] = { nullptr, nullptr, nullptr };
	float BaseOffset[3] = { 0.f, 0.f, 0.f };
	float ExtentZ[3] = { 50.f, 50.f, 50.f };
	for (int32 i = 0; i < 3; ++i)
		{
			Meshes[i] = LoadObject<UStaticMesh>(nullptr, Paths[i]);
			if (Meshes[i])
			{
				const FBoxSphereBounds B = Meshes[i]->GetBounds();
				BaseOffset[i] = B.Origin.Z - B.BoxExtent.Z;
				ExtentZ[i] = FMath::Max(1.f, B.BoxExtent.Z);
			}
			else
			{
				UE_LOG(LogTemp, Warning, TEXT("RX7TREE mesh missing: %s"), Paths[i]);
			}
		}

		ARX7TreeField* Field = World->SpawnActor<ARX7TreeField>(
			ARX7TreeField::StaticClass(), FVector::ZeroVector, FRotator::ZeroRotator);
		if (!Field)
		{
			UE_LOG(LogTemp, Error, TEXT("RX7TREE tree field spawn FAILED"));
			return;
		}
		for (int32 i = 0; i < 3; ++i)
		{
			Field->SetMesh(i, Meshes[i]);
		}
		/* HISM 按簇剔除：远处整簇不画。冷杉只有 LOD0（1.6M 面），
		   不设结束距离时 880 棵全进 GPU，是实测 GPU 99% 的主因。 */
		if (EndCullCm > 0.f)
		{
			Field->SetInstanceCullDistance(EndCullCm * 0.75f, EndCullCm);
		}

		UMaterialInterface* Bark = LoadObject<UMaterialInterface>(
			nullptr, TEXT("/Game/RX7Game/PBR材质/M_Bark_PBR.M_Bark_PBR"));
		/* section 0/2 = 树干树枝，section 1 = 冷杉自带细枝材质 MI_RX7FirTwigs（保留） */
		for (int32 i = 0; i < 3; ++i)
		{
			Field->SetMaterialOverride(i, 0, Bark);
			Field->SetMaterialOverride(i, 2, Bark);
		}

		const int32 Num = int32(sizeof(GRX7Track) / sizeof(GRX7Track[0]));
		int32 Count = 0;
		/* 每 Stride 个赛道点放一对冷杉：默认 3≈880 棵，三种变体随机混种。 */
		for (int32 i = 0; i < Num; i += Stride)
		{
			const FRX7TrackPoint& P = GRX7Track[i];
			const FVector Lateral(-P.TY, P.TX, 0.f);
			for (int32 Side = -1; Side <= 1; Side += 2)
			{
				const float R1 = RX7TreeRand(i, Side > 0 ? 1 : 2);
				const float R2 = RX7TreeRand(i, Side > 0 ? 3 : 4);
				const float R3 = RX7TreeRand(i, Side > 0 ? 5 : 6);
				/* 三种冷杉变体随机混种 */
				const int32 TrunkIdx = FMath::Clamp(int32(R3 * 3.f), 0, 2);
				if (!Meshes[TrunkIdx])
				{
					continue;
				}

				const float DistCm = (16.f + 30.f * R1) * 100.f;
				/* 冷杉本身高 6~9 m，Scale 只需 1.1~1.7，别再放大到十几米 */
				const float Scale = 1.1f + 0.6f * R2;
				const FVector BaseLoc(
					P.X + Lateral.X * DistCm * Side,
					P.Y + Lateral.Y * DistCm * Side,
					-BaseOffset[TrunkIdx] * Scale - 60.f);
				const float Yaw = RX7TreeRand(i, Side > 0 ? 9 : 10) * 360.f;

				FTransform T;
				T.SetRotation(FRotator(0.f, Yaw, 0.f).Quaternion());
				T.SetTranslation(BaseLoc);
				T.SetScale3D(FVector(Scale));
				if (Field->AddInstance(TrunkIdx, T) >= 0)
				{
					++Count;
				}
				/* 叶片已在真树 mesh 的 section 1 里，不再叠球团 */
			}
		}
		UE_LOG(LogTemp, Warning, TEXT("RX7TREE HISM instances=%d track=%d"), Count, Num);
	}
}

float URX7AutoPilot::Approach(float Cur, float Target, float Rate, float DT)
{
	const float D = Target - Cur;
	const float Step = Rate * DT;
	return FMath::Abs(D) <= Step ? Target : Cur + FMath::Sign(D) * Step;
}

URX7AutoPilot::URX7AutoPilot()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickGroup = TG_PrePhysics;
	// 默认人工驾驶：进游戏就自己飘起来观感很奇怪，要自动巡航按 P 或点按钮。
	// （HTML 原版也是 autoDrive=false 起步）
	bEnabled = false;
	// 在线自学习器作为默认子对象创建，随自动驾驶组件一起序列化
	Learner = CreateDefaultSubobject<URX7SelfLearner>(TEXT("RX7SelfLearner"));
	// HTML UI 层（原版整套界面透明叠加在 3D 上）
	WebUI = CreateDefaultSubobject<URX7WebUI>(TEXT("RX7WebUI"));
}

void URX7AutoPilot::BeginPlay()
{
	Super::BeginPlay();
	LastIdx = 0;

	/* 蓝图可能存了 bEnabled=true 的旧默认值（CDO 改动不会覆盖已序列化的
	   蓝图默认值），这里强制清一次，保证每次进游戏都是人工驾驶。 */
	bEnabled = false;
	APawn* Pawn = Cast<APawn>(GetOwner());
	UE_LOG(LogTemp, Warning, TEXT("RX7CAM begin pawn=%s"),
		Pawn ? *Pawn->GetName() : TEXT("none"));
	/* 把模板橙色跑车换成 RX7 FC 真车模（只换显示，不动 Chaos 物理） */
	InstallRX7Visual(Pawn);
	/* HTML 漂移胎痕：世界空间循环池，不随车移动 */
	InitSkidMarks();
	/* 写实树林用 4 组 HISM 运行时生成，避免把数千棵树塞进关卡 Actor 列表 */
	/* 12-04 性能根治：冷杉只有 LOD0（真树叶片约 160 万面），880 棵全量进
	   GPU 实测 31 FPS / GPU 99%；HISM 簇剔除到 300m 后同机 60 FPS / GPU 39%，
	   截图看不出差别。保留原密度，只加簇剔除距离。 */
	SpawnRX7RealTrees(GetWorld(), 3, 30000.f);
	/* 模板 PlayerController 在 BeginPlay 之后才会 Possess/重置 ViewTarget，
	   所以延迟到下一帧再强制接管玩家视角。 */
	GetWorld()->GetTimerManager().SetTimer(
		CameraTimer, this, &URX7AutoPilot::ForceCamera, 0.35f, false);

	/* HTML UI 按钮 -> 游戏逻辑 */
	if (WebUI)
	{
		WebUI->OnCommand = [this](const FString& Cmd) { HandleUICommand(Cmd); };
	}
	/* 引擎声：HTML 版本来就是 WebAudio 现算，没有 wav 素材。
	   USoundWaveProcedural 在音频线程按 RPM 合成，2D 常驻播放。 */
	EngineAudio = NewObject<URX7EngineAudio>(this);
	EngineAudio->SetEngineState(1000.f, 0.f, true);
	EngineAudioComp = UGameplayStatics::SpawnSound2D(this, EngineAudio,
		0.35f, 1.f, 0.f, nullptr, true, true);
	if (EngineAudioComp)
	{
		EngineAudioComp->SetUISound(false);
		UE_LOG(LogTemp, Warning, TEXT("RX7SND procedural engine started"));
	}
	else
	{
		UE_LOG(LogTemp, Error, TEXT("RX7SND engine sound spawn FAILED"));
	}
}

void URX7AutoPilot::InstallRX7Visual(APawn* Pawn)
{
	if (!Pawn || RX7VisualComps.Num() > 0)
	{
		return;
	}
	USceneComponent* Root = Pawn->GetRootComponent();
	if (!Root)
	{
		return;
	}

	/* ★ 12-02 修复「黑色圆顶壳」：旧版把整车按 Pawn 原点硬编码下沉 225cm，
	   Chaos 载具物理却把 Pawn 停在接近地面高度，车身/轮子全埋进沥青，只剩车顶露出。
	   现在统一挂到一个 VisualRoot，用射线测地面自动贴地；-90° 把 GLB 车长(+Y)转成 UE 车头(+X)。 */
	const FRotator VisualYaw(0.f, -90.f, 0.f);
	const FQuat WheelBaseQ = FQuat(VisualYaw);

	RX7VisualRoot = NewObject<USceneComponent>(Pawn, TEXT("RX7VisualRoot"));
	RX7VisualRoot->SetupAttachment(Root);
	RX7VisualRoot->SetRelativeLocation(FVector::ZeroVector);
	RX7VisualRoot->RegisterComponent();

	/* 与 HTML 默认车模同源：rx7_source.html 的 fdGlb 提取的白色 FD3S。
	   旧版 /Game/RX7FC 是黑色 FC，材质近黑，暗处只剩车顶反光 → 黑色圆顶壳。 */
	const FString FDDir = TEXT("/Game/RX7Game/FD3S/FD3S_extracted/StaticMeshes/");
	const FString FCDir = TEXT("/Game/RX7FC/RX7_FC/StaticMeshes/");
	/* HTML CAR_DEFS.fc.bottom=1.145m：FC 轮底局部 Z≈114.55cm，
	   FD 轮底≈6.66cm；统一让 FC 落到 6.5cm 需下沉 108.05cm。 */
	const float FCGroundOffset = -108.05f;
	auto AddPart = [&](const FString& Dir, float ZOffset, const TCHAR* Name,
	                   bool bWheel, TArray<TObjectPtr<UStaticMeshComponent>>& Out)
	{
		const FString Obj = FString::Printf(TEXT("%s.%s"), Name, Name);
		const FString Path = Dir + Obj;
		UStaticMesh* Mesh = LoadObject<UStaticMesh>(nullptr, *Path);
		if (!Mesh)
		{
			UE_LOG(LogTemp, Warning, TEXT("RX7VIS mesh missing: %s"), *Path);
			return;
		}
		UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(Pawn);
		C->SetStaticMesh(Mesh);
		C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		C->SetRelativeScale3D(FVector::OneVector);
		if (bWheel)
		{
			/* ★ 12-03 飞轮根治：GLB 四轮的轮心 bake 在 mesh 局部坐标里，不是组件原点。
			   旧版（含"四元数位置补偿"）每帧同时改 Location+Rotation，任何帧序/插值偏差
			   都会让轮子绕车身原点公转飞出去。这里给每个轮子一个位于轮心的 Pivot：
			   Pivot.Location = 轮心（GLB→UE），mesh 相对 Pivot = -轮心；
			   自转只改 Pivot.Rotation，位置永远不动 —— 结构上不可能再飞。 */
			const FVector WheelCenter = Mesh->GetBoundingBox().GetCenter();
			/* ★ 12-04 轮胎轻微外凸 9cm：FD3S 是宽体车壳，轮拱把轮胎包在里面，
			   正追尾视角下四条胎被车身完全挡住。沿 GLB 车宽(X)轴按左右符号外移，
			   mesh 相对 Pivot 仍是 -WheelCenter，所以整车只多出一段可见胎壁。
			   自转/转向仍只改 Pivot.Rotation，位置恒定 —— 不会重新引入飞轮。 */
			const float OutboardCm = (WheelCenter.X >= 0.f) ? 9.f : -9.f;
			const FVector PivotCenter = WheelCenter + FVector(OutboardCm, 0.f, ZOffset);
			/* ★ 不能给 8 个 Pivot 起同一个名字：UE NewObject 同名会返回已存在对象，
			   结果 8 个轮子共用 1 个 Pivot、全堆在最后一个轮心 —— 视觉上"轮胎消失"。
			   不传名字让引擎自动分配唯一名。 */
			USceneComponent* Pivot = NewObject<USceneComponent>(Pawn);
			Pivot->SetupAttachment(RX7VisualRoot);
			Pivot->SetRelativeLocation(WheelBaseQ.RotateVector(PivotCenter));
			Pivot->SetRelativeRotation(WheelBaseQ);
			Pivot->RegisterComponent();
			C->SetupAttachment(Pivot);
			C->SetRelativeLocation(-WheelCenter);   // 把 mesh 顶点平移到以轮心为原点
			C->SetRelativeRotation(FRotator::ZeroRotator); // BaseQ 已在 Pivot 上
			RX7WheelPivots.Add(Pivot);
			/* ★ 1.1.1R1 四轮胎压：rim + 胎面会各建一个 Pivot，
			   按 GLB 轮心把同一轮的两个 Pivot 收进同一个槽位，
			   爆胎时一起压扁。第一组槽位索引 = HTML 的 FL/FR/RL/RR。 */
			{
				const bool bFrontWheel = WheelCenter.Y > 0.f;
				const bool bRightWheel = WheelCenter.X >= 0.f;
				TArray<TObjectPtr<USceneComponent>>* Slot =
					bRightWheel ? (bFrontWheel ? &RX7TirePivotsFR : &RX7TirePivotsRR)
					            : (bFrontWheel ? &RX7TirePivotsFL : &RX7TirePivotsRL);
				if (Slot) { Slot->Add(Pivot); }
			}
			/* ★ 12-03 前轮视觉转向：GLB 车长 +Y，WheelCenter.Y>0 是前轮。
			   原版 frontPivots 只转前轮，这里同样只记录前轮 Pivot。 */
			if (WheelCenter.Y > 0.f)
			{
				RX7FrontWheelPivots.Add(Pivot);
			}
		}
		else
		{
			C->SetupAttachment(RX7VisualRoot);
			C->SetRelativeLocation(FVector(0.f, 0.f, ZOffset));
			C->SetRelativeRotation(VisualYaw);
		}
		C->RegisterComponent();
		RX7VisualComps.Add(C);
		Out.Add(C);
		/* 车损视觉：车身件建动态材质实例，撞击后按损伤变暗。
		   轮胎本来就是黑色，变暗看不出来，不建。 */
		if (!bWheel)
		{
			if (UMaterialInstanceDynamic* Mid = C->CreateAndSetMaterialInstanceDynamic(0))
			{
				RX7BodyMIDs.Add(Mid);
			}
		}
		if (bWheel)
		{
			RX7WheelComps.Add(C);
		}
	};
	auto AddFD = [&](const TCHAR* Name, bool bWheel)
	{
		AddPart(FDDir, 0.f, Name, bWheel, RX7FDComps);
	};
	auto AddFC = [&](const TCHAR* Name, bool bWheel)
	{
		AddPart(FCDir, FCGroundOffset, Name, bWheel, RX7FCComps);
	};

	/* FD3S 车身：主车壳 + 引擎盖 + 玻璃 + 尾翼 + 排气，全部装齐
	   （名字是 UE Interchange 导入时长名截断后的规范名，见 导入FD3S车模.json） */
	AddFD(TEXT("glass_003_MAZDA_FD3S_RX-7_R_Stinger_Prototype_body_n_0"), false);
	AddFD(TEXT("glass_003_MAZDA_FD3S_RX-7_R_Stinger_Prototype_body_n_ref_AeroMa"), false);
	AddFD(TEXT("glass_003_MAZDA_FD3S_RX-7_R_Stinger_Prototype_body_n_ref_AeroM"), false);
	AddFD(TEXT("glass_003_MAZDA_FD3S_RX-7_R_Stinger_Prototype_bonnet_0"), false);
	AddFD(TEXT("glass_003_MAZDA_FD3S_RX-7_R_Stinger_Prototype_bonnet_ref_0"), false);
	AddFD(TEXT("glass_003_MAZDA_FD3S_RX-7_R_Stinger_Prototype_punch_eff_num_in"), false);
	AddFD(TEXT("glass_003_glass_0"), false);
	AddFD(TEXT("glass_003_lightglass_0"), false);
	AddFD(TEXT("glass_003_muf_0"), false);

	/* 四轮：每轮 rim + 胎面（origin Y=+133 前轮 / -110 后轮，X=±87） */
	AddFD(TEXT("MAZDA_FD3S_RX-7_R_Stinger_Prototype_WH_001__rim_0"), true);
	AddFD(TEXT("MAZDA_FD3S_RX-7_R_Stinger_Prototype_WH_001_MAZDA_FD3S_RX-7_R_St"), true);
	AddFD(TEXT("MAZDA_FD3S_RX-7_R_Stinger_Prototype_WH_002__rim_0_001"), true);
	AddFD(TEXT("MAZDA_FD3S_RX-7_R_Stinger_Prototype_WH_002_MAZDA_FD3S_RX-7_R_S"), true);
	AddFD(TEXT("MAZDA_FD3S_RX-7_R_Stinger_Prototype_WH__2__001__rim_0"), true);
	AddFD(TEXT("MAZDA_FD3S_RX-7_R_Stinger_Prototype_WH__2__001_MAZDA_FD3S_RX-7_"), true);
	AddFD(TEXT("MAZDA_FD3S_RX-7_R_Stinger_Prototype_WH__2__002__rim_0"), true);
	AddFD(TEXT("MAZDA_FD3S_RX-7_R_Stinger_Prototype_WH__2__002_MAZDA_FD3S_RX-7_"), true);

	/* ★ 2.2.0 与 HTML 同步 G 键 FD/FC 双车型：FC 车身+玻璃+四轮全装好，
	   默认隐藏；G 按钮只切可见性，不动 Chaos 物理，手感两车型完全一致。 */
	AddFC(TEXT("Object_4"), false);
	AddFC(TEXT("Object_5"), false);
	AddFC(TEXT("Object_6"), false);
	AddFC(TEXT("Object_7"), false);
	AddFC(TEXT("Object_8"), false);
	AddFC(TEXT("Object_9"), false);
	AddFC(TEXT("Object_10"), false);
	AddFC(TEXT("Object_11"), false);
	AddFC(TEXT("Object_19"), true);
	AddFC(TEXT("Object_20"), true);
	AddFC(TEXT("Object_24"), true);
	AddFC(TEXT("Object_25"), true);
	AddFC(TEXT("Object_27"), true);
	AddFC(TEXT("Object_28"), true);
	AddFC(TEXT("Object_30"), true);
	AddFC(TEXT("Object_31"), true);
	SetCarKind(CarKind);

	/* 模板 SKM_SportsCar 只隐藏不销毁：Chaos 车轮射线/骨骼仍依赖它 */
	TInlineComponentArray<USkeletalMeshComponent*> Skels(Pawn);
	for (USkeletalMeshComponent* S : Skels)
	{
		/* ★ VehicleMesh 本身就是 Pawn root：隐藏必须不向子级传播，
		   否则挂在同 root 上的 RX7 车身/轮子会一起消失。 */
		S->SetVisibility(false, false);
		S->SetHiddenInGame(true, false);
		S->SetCastShadow(false);
	}
	/* ★ 12-02「车下面还有一辆车」：模板载具除了骨骼网格，还可能挂静态网格
	   装饰件；只隐藏 Skel 会漏掉它们，看起来就是 RX7 底下压着另一辆车。
	   这里把除 RX7 部件外的所有静态网格一并隐藏（不动物理/相机组件）。 */
	TInlineComponentArray<UStaticMeshComponent*> Statics(Pawn);
	for (UStaticMeshComponent* C2 : Statics)
	{
		if (!C2 || RX7VisualComps.Contains(C2))
		{
			continue;
		}
		C2->SetVisibility(false, false);
		C2->SetHiddenInGame(true, false);
		C2->SetCastShadow(false);
	}
	AlignRX7VisualToGround(Pawn);
	InstallCarLights(Pawn, VisualYaw);
	UE_LOG(LogTemp, Warning, TEXT("RX7VIS installed parts=%d wheels=%d offsetZ=%.1f"),
		RX7VisualComps.Num(), RX7WheelComps.Num(),
		RX7VisualRoot ? RX7VisualRoot->GetRelativeLocation().Z : 0.f);
	{
		FString D = TEXT("Pawn=") + Pawn->GetActorLocation().ToString()
			+ TEXT(" RootRel=") + (RX7VisualRoot ? RX7VisualRoot->GetRelativeLocation().ToString() : FString(TEXT("none")))
			+ TEXT(" Parts=") + FString::FromInt(RX7VisualComps.Num()) + TEXT("\n");
		for (UStaticMeshComponent* C : RX7VisualComps)
		{
			if (!C || !C->GetStaticMesh()) continue;
			const FBox BB = C->GetStaticMesh()->GetBoundingBox();
			D += C->GetStaticMesh()->GetName()
				+ TEXT(" | center=") + BB.GetCenter().ToString()
				+ TEXT(" ext=") + BB.GetExtent().ToString()
				+ TEXT(" rel=") + C->GetRelativeLocation().ToString()
				+ TEXT(" wloc=") + C->GetComponentLocation().ToString()
				+ TEXT(" vis=") + (C->IsVisible() ? FString(TEXT("1")) : FString(TEXT("0")))
				+ TEXT(" hid=") + (C->bHiddenInGame ? FString(TEXT("1")) : FString(TEXT("0")))
				+ TEXT(" tris=") + FString::FromInt(C->GetStaticMesh()->GetNumTriangles(0))
				+ TEXT(" mat=") + (C->GetMaterial(0) ? C->GetMaterial(0)->GetName() : FString(TEXT("none")))
				+ TEXT(" two=") + ((C->GetMaterial(0) && C->GetMaterial(0)->IsTwoSided()) ? FString(TEXT("1")) : FString(TEXT("0")))
				+ TEXT("\n");
		}
		FFileHelper::SaveStringToFile(D, TEXT("D:/UEWork/RX7Game/Saved/car_parts_diag.txt"));
	}
}

void URX7AutoPilot::AlignRX7VisualToGround(APawn* Pawn)
{
	if (!RX7VisualRoot || !Pawn)
	{
		return;
	}
	/* ★ 12-04 悬空根治：Chaos 已把 Pawn 停在可见赛道面上，FD3S 车模轮底局部 Z≈0，
	   所以车模相对 Pawn 不能做任何额外抬升。实测旧的 +200cm 会让轮底悬空约 90cm，
	   而按隐藏绿板(Z≈0)反算偏移会让车沉进沥青；唯一正确值是 0。 */
	RX7VisualRoot->SetRelativeLocation(FVector::ZeroVector);
}

/* -------------------------------------------------------------------------
 * 2.2.0 与 HTML 同步的视觉功能：G 车型 / 车灯 / 漂移胎痕
 * ------------------------------------------------------------------------- */
void URX7AutoPilot::SetCarKind(int32 Kind)
{
	CarKind = Kind ? 1 : 0;
	for (UStaticMeshComponent* C : RX7FDComps)
	{
		if (!C) continue;
		C->SetVisibility(CarKind == 0, false);
		C->SetHiddenInGame(CarKind != 0, false);
	}
	for (UStaticMeshComponent* C : RX7FCComps)
	{
		if (!C) continue;
		C->SetVisibility(CarKind == 1, false);
		C->SetHiddenInGame(CarKind != 1, false);
	}
	if (WebUI)
	{
		const FString Js = FString::Printf(
			TEXT("try{document.getElementById('bCar').innerHTML='<b>G</b>车型 %s';}catch(e){}"),
			CarKind == 0 ? TEXT("FD") : TEXT("FC"));
		WebUI->Exec(Js);
	}
	UE_LOG(LogTemp, Warning, TEXT("RX7KEY G car=%s fd=%d fc=%d"),
		CarKind == 0 ? TEXT("FD3S") : TEXT("FC"),
		RX7FDComps.Num(), RX7FCComps.Num());
}

void URX7AutoPilot::InstallCarLights(APawn* Pawn, const FRotator& VisualYaw)
{
	if (!Pawn || !RX7VisualRoot || RX7Headlights.Num() > 0)
	{
		return;
	}
	/* GLB 局部：车头 +Y≈205cm，车尾 -Y≈-215cm，灯高 Z≈62cm。
	   VisualYaw(-90°) 把 GLB +Y 转成 UE +X；灯锥默认沿组件 +X 发射。 */
	for (float X : { -62.f, 62.f })
	{
		USpotLightComponent* L = NewObject<USpotLightComponent>(Pawn);
		L->SetupAttachment(RX7VisualRoot);
		L->SetRelativeLocation(VisualYaw.RotateVector(FVector(X, 205.f, 62.f)));
		L->SetRelativeRotation(FRotator(-4.f, -90.f, 0.f));
		L->SetInnerConeAngle(10.f);
		L->SetOuterConeAngle(26.f);
		L->SetAttenuationRadius(9000.f);
		L->SetIntensity(0.f);
		L->SetCastShadows(false);
		L->RegisterComponent();
		RX7Headlights.Add(L);
	}
	for (float X : { -70.f, 70.f })
	{
		UPointLightComponent* L = NewObject<UPointLightComponent>(Pawn);
		L->SetupAttachment(RX7VisualRoot);
		L->SetRelativeLocation(VisualYaw.RotateVector(FVector(X, -215.f, 60.f)));
		L->SetLightColor(FLinearColor(1.f, 0.04f, 0.02f));
		L->SetAttenuationRadius(600.f);
		L->SetIntensity(0.f);
		L->SetCastShadows(false);
		L->RegisterComponent();
		RX7Taillights.Add(L);
	}
}

void URX7AutoPilot::UpdateCarLights(float BrakeInput)
{
	/* HTML timeIdx 0=清晨 1=正午 2=黄昏，清晨/黄昏亮灯；
	   UE LightIdx 0=正午 1=黄昏 2=清晨，所以 1/2 亮、0 灭。 */
	const bool bOn = (LightIdx == 1 || LightIdx == 2);
	for (UActorComponent* C : RX7Headlights)
	{
		if (USpotLightComponent* L = Cast<USpotLightComponent>(C))
		{
			L->SetIntensity(bOn ? 18000.f : 0.f);
		}
	}
	for (UActorComponent* C : RX7Taillights)
	{
		if (UPointLightComponent* L = Cast<UPointLightComponent>(C))
		{
			const bool bBraking = BrakeInput > 0.2f;
			L->SetIntensity(bBraking ? 9.f : (bOn ? 2.5f : 0.f));
		}
	}
}

void URX7AutoPilot::InitSkidMarks()
{
	if (SkidActor || !GetWorld())
	{
		return;
	}
	AActor* A = GetWorld()->SpawnActor<AActor>(AActor::StaticClass(),
		FVector::ZeroVector, FRotator::ZeroRotator);
	if (!A)
	{
		return;
	}
	USceneComponent* SkidRoot = NewObject<USceneComponent>(A);
	A->SetRootComponent(SkidRoot);
	SkidRoot->RegisterComponent();
	SkidActor = A;

	UStaticMesh* Cube = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"));
	UMaterialInterface* BaseMat = LoadObject<UMaterialInterface>(nullptr,
		TEXT("/Engine/EngineMaterials/DefaultMaterial.DefaultMaterial"));
	UMaterialInstanceDynamic* SkidMat = BaseMat
		? UMaterialInstanceDynamic::Create(BaseMat, A) : nullptr;
	if (SkidMat)
	{
		SkidMat->SetVectorParameterValue(TEXT("Base Color"), FLinearColor(0.02f, 0.02f, 0.02f, 1.f));
	}
	for (int32 i = 0; i < 180; ++i)
	{
		UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(A);
		C->SetupAttachment(SkidRoot);
		if (Cube) C->SetStaticMesh(Cube);
		if (SkidMat) C->SetMaterial(0, SkidMat);
		C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		C->SetRelativeScale3D(FVector(0.9f, 0.24f, 0.02f)); // 90cm x 24cm x 2cm
		C->SetCastShadow(false);
		C->SetHiddenInGame(true, false);
		C->SetVisibility(false, false);
		C->RegisterComponent();
		SkidComps.Add(C);
	}
	UE_LOG(LogTemp, Warning, TEXT("RX7SKID pool=%d"), SkidComps.Num());
}

void URX7AutoPilot::DropSkidMarks(const FVector& Loc, float YawDeg)
{
	if (SkidComps.Num() == 0)
	{
		return;
	}
	const double Now = FPlatformTime::Seconds();
	if (Now - LastSkidDropTime < 0.06)
	{
		return; // ~16Hz，与 HTML InstancedMesh 节奏一致
	}
	LastSkidDropTime = Now;

	const float Yaw = FMath::DegreesToRadians(YawDeg);
	const FVector Fwd(FMath::Cos(Yaw), FMath::Sin(Yaw), 0.f);
	const FVector Right(-FMath::Sin(Yaw), FMath::Cos(Yaw), 0.f);
	const FVector Base = Loc + FVector(0.f, 0.f, 7.f); // 与车轮最低点同高
	for (int32 Side = -1; Side <= 1; Side += 2)
	{
		UStaticMeshComponent* C = SkidComps[SkidIdx];
		SkidIdx = (SkidIdx + 1) % SkidComps.Num();
		C->SetWorldLocation(Base + Right * (75.f * Side));
		C->SetWorldRotation(FRotator(0.f, YawDeg, 0.f));
		C->SetHiddenInGame(false, false);
		C->SetVisibility(true, false);
	}
}

void URX7AutoPilot::ForceCamera()
{
	APlayerController* PC = UGameplayStatics::GetPlayerController(this, 0);
	if (!PC)
	{
		UE_LOG(LogTemp, Warning, TEXT("RX7CAM force: no PlayerController"));
		return;
	}

	/* 以 PlayerController 实际 Possess 的 Pawn 为准，避免关卡里其它 BP_RX7 干扰 */
	APawn* ViewPawn = PC->GetPawn();
	if (!ViewPawn)
	{
		UE_LOG(LogTemp, Warning, TEXT("RX7CAM force: PlayerController has no Pawn"));
		return;
	}

	TInlineComponentArray<UCameraComponent*> Cams;
	ViewPawn->GetComponents<UCameraComponent>(Cams);

	/* 关掉所有相机；只启用挂在 SpringArm 上、臂长>0 的第三人称相机 */
	UCameraComponent* Third = nullptr;
	for (UCameraComponent* C : Cams)
	{
		if (!C) { continue; }
		C->bAutoActivate = false;
		C->Deactivate();
		USpringArmComponent* Arm = Cast<USpringArmComponent>(C->GetAttachParent());
		if (Arm && Arm->TargetArmLength > 0.f && !Third)
		{
			Third = C;
		}
	}
	/* 兜底：没有可用弹簧臂相机就用最后一个 */
	if (!Third && Cams.Num() > 0)
	{
		Third = Cams.Last();
	}
	if (Third)
	{
		Third->bAutoActivate = true;
		Third->Activate(true);
		ActiveCam = Third;

		/* 脱离模板 SpringArm（构造脚本会覆盖其参数），直接挂 Pawn root，
		   一次性摆成车后上方、俯视前方赛道的第三人称视角。 */
		Third->DetachFromComponent(FDetachmentTransformRules::KeepWorldTransform);
		Third->AttachToComponent(ViewPawn->GetRootComponent(),
			FAttachmentTransformRules::KeepWorldTransform);

		/* 三种视角：0 追尾（默认）/ 1 引擎盖 / 2 远景航拍。
		   0 号追尾对齐 HTML 原版：back=7.3m 高2.42m 看前方9m高0.85m。
		   ★ HTML 的 PerspectiveCamera(70) 是垂直 FOV；UE SetFieldOfView 是水平 FOV。
		   在 1570x805（aspect≈1.95）下等效水平 FOV = 2*atan(tan35°*1.95) ≈ 107°。
		   之前误填 70 导致画面被放大约 1.5 倍（车大、路窄）。 */
		/* 实测 70° 车过大、107° 车过小；按截图车宽线性插值取 85°。 */
		float Back = 730.f, Up = 242.f, Pitch = -5.5f, Fov = 85.f, Side = 0.f;
		switch (ViewMode)
		{
		case 1:  Back = 70.f;   Up = 155.f;  Pitch = -6.f;  Fov = 80.f; break;
		case 2:  Back = 1750.f; Up = 1000.f; Pitch = -30.f; Fov = 62.f; break;
		default:
			/* ★ 12-04 默认视角改「右后方斜上」：对齐 HTML 的 back≈8.5m / up≈2.9m，
			   同时横向偏 1.8m 让宽体 FD3S 的右前/右后胎从车身侧面露出来。
			   Side 只在 0 号视角生效，引擎盖/航拍构图保持原样。 */
			Back = 800.f; Up = 300.f; Pitch = -7.5f; Fov = 85.f; Side = 180.f;
			break;
		}
		BaseFov = Fov;   // UpdateCameraMotion 在此基础上按速度加 FOV
		const float YawDeg = ViewPawn->GetActorRotation().Yaw;
		const float Yaw = FMath::DegreesToRadians(YawDeg);
		const FVector P = ViewPawn->GetActorLocation();
		const FVector Desired = P
			+ FVector(-FMath::Cos(Yaw) * Back, -FMath::Sin(Yaw) * Back, Up)
			+ FVector(-FMath::Sin(Yaw) * Side,  FMath::Cos(Yaw) * Side, 0.f);
		/* 相机朝车前方 10m 看：横向偏移后把 Yaw 向左补一点，车仍大致居中。 */
		const float CamYaw = YawDeg - FMath::RadiansToDegrees(FMath::Atan2(Side, Back + 1000.f));
		Third->SetFieldOfView(Fov);
		Third->SetWorldLocation(Desired, false, nullptr,
			ETeleportType::TeleportPhysics);
		Third->SetWorldRotation(FRotator(Pitch, CamYaw, 0.f), false, nullptr,
			ETeleportType::TeleportPhysics);
	}

	/* 强制把玩家视角锁定到这辆车 */
	PC->SetViewTarget(ViewPawn);

	const FVector P = ViewPawn->GetActorLocation();
	FVector CamW = FVector::ZeroVector;
	if (PC->PlayerCameraManager)
	{
		CamW = PC->PlayerCameraManager->GetCameraLocation();
	}
	UE_LOG(LogTemp, Warning,
		TEXT("RX7CAM force pawn=%s cam=%s active=%d pawn=(%.0f,%.0f,%.0f) cam=(%.0f,%.0f,%.0f) viewtarget=%s"),
		*ViewPawn->GetName(), Third ? *Third->GetName() : TEXT("none"),
		Third && Third->IsActive() ? 1 : 0, P.X, P.Y, P.Z, CamW.X, CamW.Y, CamW.Z,
		PC->GetViewTarget() ? *PC->GetViewTarget()->GetName() : TEXT("none"));
}

void URX7AutoPilot::SetAutoEnabled(bool bOn)
{
	bEnabled = bOn;
	APawn* Pawn = Cast<APawn>(GetOwner());
	if (!Pawn)
	{
		return;
	}
	if (bOn)
	{
		LastIdx = FindNearest(Pawn->GetActorLocation().X,
		                      Pawn->GetActorLocation().Y, LastIdx);
	}
	else
	{
		/* 关掉自驾时必须把上一次的油门/刹车/转向清零：
		   Chaos 载具会一直沿用最后的输入，否则界面显示 OFF 车却继续加速。 */
		if (UChaosWheeledVehicleMovementComponent* M =
			Pawn->FindComponentByClass<UChaosWheeledVehicleMovementComponent>())
		{
			M->SetThrottleInput(0.f);
			M->SetBrakeInput(0.f);
			M->SetSteeringInput(0.f);
			M->SetHandbrakeInput(false);
		}
		MovThrottle = 0.f;
		SmoothedSteer = 0.f;
		CurrentTargetSpeedKmh = 0.f;
	}
}

void URX7AutoPilot::SetLearningEnabled(bool bOn)
{
	if (Learner)
	{
		Learner->SetLearningEnabled(bOn);
	}
}

FString URX7AutoPilot::GetLearnStatus() const
{
	return Learner ? Learner->GetStatusText() : FString(TEXT("LEARNER_NONE"));
}

void URX7AutoPilot::UpdateCameraMotion(float DeltaTime, float SpeedCmS, float Steer)
{
	if (!ActiveCam)
	{
		return;
	}
	const float Kmh = FMath::Abs(SpeedCmS) * 0.036f;

	/* 加速视野：HTML 版速度越快 FOV 越大，路面被「拉过来」，这是速度感的主要来源。
	   300 km/h 时 +10°，用插值避免突变。 */
	const float TargetFov = BaseFov + FMath::Clamp(Kmh / 300.f, 0.f, 1.f) * 10.f;
	ActiveCam->SetFieldOfView(FMath::FInterpTo(ActiveCam->FieldOfView,
		TargetFov, DeltaTime, 3.f));

	/* ★ 12-02 修复：HTML 原版的侧倾作用在 carPitch（车体容器），摄像机完全不倾斜。
	   旧版把 Roll 加在 ActiveCam 上，转弯时整个画面歪掉；现在只给 VisualRoot 加 Roll，
	   并显式把相机 Roll 清零，防止模板/物理把镜头带歪。幅度也对齐 HTML 的 ±0.075rad(≈4.3°)。 */
	const float G = FMath::Clamp(Steer * (0.06f + Kmh * 0.0011f), -0.075f, 0.075f);
	const float TargetRoll = FMath::RadiansToDegrees(-G);  // 右转(Steer>0)车顶向左倾（离心力外侧）
	VisualLeanRoll = FMath::FInterpTo(VisualLeanRoll, TargetRoll, DeltaTime, 5.f);
	LeanRoll = VisualLeanRoll;
	if (RX7VisualRoot)
	{
	FRotator VR = RX7VisualRoot->GetRelativeRotation();
	/* 车损撞击抖动：只抖车体，不抖相机（相机 Roll 下面仍强制清零） */
	const float ShakeT = (float)FPlatformTime::Seconds();
	const float ShakeRoll = DamageShake > 0.f ? DamageShake * 1.8f * FMath::Sin(ShakeT * 17.f) : 0.f;
	const float ShakePitch = DamageShake > 0.f ? DamageShake * 1.2f * FMath::Sin(ShakeT * 23.f) : 0.f;
	VR.Roll = VisualLeanRoll + ShakeRoll;
	VR.Pitch = VisualPitch + ShakePitch;
	RX7VisualRoot->SetRelativeRotation(VR);
	}
	FRotator CR = ActiveCam->GetComponentRotation();
	if (FMath::Abs(CR.Roll) > KINDA_SMALL_NUMBER)
	{
		CR.Roll = 0.f;
		ActiveCam->SetWorldRotation(CR);
	}
}

namespace
{
	/* 唯一的热键物理键表：UE 轮询、HTML 回传去重都用它。 */
	/* 与 HTML 版帮助页一致：P/C/T/M/G/L/R/H + N/F/Y/B。 */
	const FKey GRX7Hotkeys[12] = {
		EKeys::P, EKeys::C, EKeys::T, EKeys::M,
		EKeys::G, EKeys::L, EKeys::R, EKeys::H,
		EKeys::N, EKeys::F, EKeys::Y, EKeys::B
	};
	bool bRainFx = false;
	bool bBloomFx = false;
}

int32 URX7AutoPilot::HotkeyIndexFromChar(TCHAR Ch)
{
	switch (FChar::ToUpper(Ch))
	{
	case TEXT('P'): return 0;
	case TEXT('C'): return 1;
	case TEXT('T'): return 2;
	case TEXT('M'): return 3;
	case TEXT('G'): return 4;
	case TEXT('L'): return 5;
	case TEXT('R'): return 6;
	case TEXT('H'): return 7;
	case TEXT('N'): return 8;
	case TEXT('F'): return 9;
	case TEXT('Y'): return 10;
	case TEXT('B'): return 11;
	default: return INDEX_NONE;
	}
}

/* 唯一的按键动作入口。UE 热键通道和 HTML keydown 通道都调这里。
   120ms 去重窗口：两条通道几乎同时到达时只执行一次，绝不会切两次视角。 */
void URX7AutoPilot::DispatchKey(int32 KeyIdx, bool bDown)
{
	if (KeyIdx < 0 || KeyIdx >= HK_COUNT)
	{
		return;
	}

#if !UE_BUILD_SHIPPING
	/* Development 版落盘取证：会话里的 UE_LOG 文件偶尔会被 -log 控制台吞掉，
	   直接写 Saved 文件才能可靠确认「键到底有没有进 DispatchKey」。 */
	{
		const FString Probe = FString::Printf(TEXT("%.3f idx=%d down=%d prev=%d\n"),
			FPlatformTime::Seconds(), KeyIdx, bDown ? 1 : 0, bPrevKey[KeyIdx] ? 1 : 0);
		FFileHelper::SaveStringToFile(Probe,
			*FPaths::Combine(FPaths::ProjectSavedDir(), TEXT("hotkey_probe.log")));
	}
#endif

	if (bDown)
	{
		const double Now = FPlatformTime::Seconds();
		if (Now - LastKeyDownTime[KeyIdx] < 0.25)
		{
			return;
		}
		LastKeyDownTime[KeyIdx] = Now;
		if (bPrevKey[KeyIdx])
		{
			return;
		}
		bPrevKey[KeyIdx] = true;
	}
	else
	{
		if (!bPrevKey[KeyIdx])
		{
			return;
		}
		/* CEF 通道的 keyup 可能先于游戏视口松开到达。此时物理键仍被按住，
		   若立刻清 bPrevKey，UE 轮询会在下一帧把它当成「又按了一次」，
		   面板/自动巡航被连切两次，看起来就是快捷键没反应。 */
		APlayerController* PC = UGameplayStatics::GetPlayerController(this, 0);
		if (PC && PC->IsInputKeyDown(GRX7Hotkeys[KeyIdx]))
		{
			return;
		}
		bPrevKey[KeyIdx] = false;
	}

	/* 所有热键只在按下沿触发；抬起沿只负责释放 bPrevKey。
	   之前抬起沿也会再走一次 switch，L/H 面板被连切两次，看起来像没反应。 */
	if (!bDown)
	{
		return;
	}

	switch (KeyIdx)
	{
	case 0: // P 自动巡航
		SetAutoEnabled(!bEnabled);
		UE_LOG(LogTemp, Warning, TEXT("RX7KEY P auto=%d"), bEnabled ? 1 : 0);
		break;
	case 1: // C 视角
		ViewMode = (ViewMode + 1) % 3;
		ForceCamera();
		UE_LOG(LogTemp, Warning, TEXT("RX7KEY C view=%d"), ViewMode);
		break;
	case 2: // T 光照
		LightIdx = (LightIdx + 1) % 3;
		ApplyLightPreset(LightIdx);
		UE_LOG(LogTemp, Warning, TEXT("RX7KEY T light=%s"), *LightName);
		break;
	case 3: // M 引擎声
		bEngineSound = !bEngineSound;
		if (EngineAudioComp)
		{
			EngineAudioComp->SetVolumeMultiplier(bEngineSound ? 0.35f : 0.f);
		}
		UE_LOG(LogTemp, Warning, TEXT("RX7KEY M sound=%d"), bEngineSound ? 1 : 0);
		break;
	case 4: // G 车型：与 HTML 一样在 FD3S / FC 间切换
		SetCarKind(CarKind == 0 ? 1 : 0);
		break;
	case 5: // L 自学习面板，不是开关训练
		if (FPlatformTime::Seconds() - LastUiKeyTime[5] < 0.6)
		{
			break; // HTML 已自行切过面板，UE 轮询不再重复切换
		}
		if (WebUI)
		{
			WebUI->Exec(TEXT("try{RX7UI.toggle('aiPanel');}catch(e){}"));
		}
		UE_LOG(LogTemp, Warning, TEXT("RX7KEY L learn panel toggle"));
		break;
	case 6: // R 回起点
		ResetToStart();
		UE_LOG(LogTemp, Warning, TEXT("RX7KEY R reset"));
		break;
	case 7: // H 帮助
		if (FPlatformTime::Seconds() - LastUiKeyTime[7] < 0.6)
		{
			break;
		}
		if (WebUI)
		{
			WebUI->Exec(TEXT("try{RX7UI.toggle('help');}catch(e){}"));
		}
		UE_LOG(LogTemp, Warning, TEXT("RX7KEY H help toggle"));
		break;
	case 8: // N 联机面板
		if (FPlatformTime::Seconds() - LastUiKeyTime[8] < 0.6)
		{
			break;
		}
		if (WebUI)
		{
			WebUI->Exec(TEXT("try{RX7UI.toggle('netPanel');}catch(e){}"));
		}
		UE_LOG(LogTemp, Warning, TEXT("RX7KEY N net panel"));
		break;
	case 9: // F 画质 / 地形面板
		if (FPlatformTime::Seconds() - LastUiKeyTime[9] < 0.6)
		{
			break;
		}
		if (WebUI)
		{
			WebUI->Exec(TEXT("try{RX7UI.toggle('fxPanel');}catch(e){}"));
		}
		UE_LOG(LogTemp, Warning, TEXT("RX7KEY F fx panel"));
		break;
	case 10: // Y 雨效（CEF 轻量雨幕，不抢 3D 物理）
		bRainFx = !bRainFx;
		if (WebUI)
		{
			WebUI->Exec(FString::Printf(TEXT("try{RX7UI.set('rainFx',%s);}catch(e){}"),
				bRainFx ? TEXT("true") : TEXT("false")));
		}
		UE_LOG(LogTemp, Warning, TEXT("RX7KEY Y rain=%d"), bRainFx ? 1 : 0);
		break;
	case 11: // B 泛光：运行时开关，默认关以保持 60FPS
		bBloomFx = !bBloomFx;
		if (IConsoleVariable* CVar = IConsoleManager::Get().FindConsoleVariable(TEXT("r.DefaultFeature.Bloom")))
		{
			CVar->Set(bBloomFx ? 1 : 0);
		}
		UE_LOG(LogTemp, Warning, TEXT("RX7KEY B bloom=%d"), bBloomFx ? 1 : 0);
		break;
	default:
		break;
	}
}

void URX7AutoPilot::HandleHotkeys()
{
	APlayerController* PC = UGameplayStatics::GetPlayerController(this, 0);
	if (!PC)
	{
		return;
	}

	/* 通道一：游戏视口键盘。点了 UI 后 CEF 抢焦点时这里会收不到，
	   由 HTML 的 keydown -> rx7cmd://key_X 通道兜底。 */
	const double Now = FPlatformTime::Seconds();
	for (int32 i = 0; i < HK_COUNT; ++i)
	{
		const bool bPhys = PC->IsInputKeyDown(GRX7Hotkeys[i]);
		if (bPhys || !bPrevKey[i])
		{
			DispatchKey(i, bPhys);
		}
		else if (Now - LastKeyDownTime[i] > 0.8)
		{
			/* HTML 通道按下后，如果 keyup 丢失（点击 UI 导致焦点切换、
			   CEF 导航被拦等），bPrevKey 会永久卡住，之后这个键全废。
			   0.8 秒无物理按键即自动释放，保证下一次按下一定生效。 */
			DispatchKey(i, false);
		}
	}
}

/* 构造 UI 状态 JSON 时用到的转义 */
static FString JStr(const FString& In)
{
	FString S = In;
	S.ReplaceInline(TEXT("\\"), TEXT("\\\\"));
	S.ReplaceInline(TEXT("\""), TEXT("\\\""));
	S.ReplaceInline(TEXT("\n"), TEXT("\\n"));
	S.ReplaceInline(TEXT("\r"), TEXT(""));
	S.ReplaceInline(TEXT("\t"), TEXT(" "));
	return S;
}

/* ---------- 联机 ghost 车 ----------
   CEF 客户端收到原版 state 后转成 rx7cmd://netGhost:id,x,z,y,yaw,speed，
   这里用与本地车模相同的 GLB 网格拼一辆无碰撞的幽灵车。坐标已经由
   src/ue-network.js 从 HTML 赛道系换算到 UE 厘米系，C++ 只负责落位。 */
void URX7AutoPilot::UpdateNetGhost(const FString& Params)
{
	TArray<FString> V;
	Params.ParseIntoArray(V, TEXT(","), true);
	if (V.Num() < 6 || !GetWorld())
	{
		return;
	}
	const FString Id = V[0];
	const float X = FCString::Atof(*V[1]);
	const float Y = FCString::Atof(*V[2]);
	const float H = FCString::Atof(*V[3]);
	const float Yaw = FCString::Atof(*V[4]);
	/* V[6]=远端车损百分比，V[7]=爆胎位掩码，V[8]=部件级车损位掩码。
	   幽灵车暂不做外观损毁，读掉保持双版协议一致。 */
	const float GhostDmg = V.Num() > 6 ? FCString::Atof(*V[6]) : 0.f;
	const int32 GhostTireMask = V.Num() > 7 ? FCString::Atoi(*V[7]) : 0;
	const int32 GhostParts = V.Num() > 8 ? FCString::Atoi(*V[8]) : 0;
	(void)GhostDmg; (void)GhostTireMask; (void)GhostParts;
	const int32 Key = GetTypeHash(Id);

	TObjectPtr<AActor>& Slot = NetGhosts.FindOrAdd(Key);
	AActor* Ghost = Slot.Get();
	if (!IsValid(Ghost))
	{
		FActorSpawnParameters SP;
		SP.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
		Ghost = GetWorld()->SpawnActor<AActor>(AActor::StaticClass(),
			FVector::ZeroVector, FRotator::ZeroRotator, SP);
		if (!Ghost)
		{
			return;
		}
		Slot = Ghost;
		USceneComponent* Root = NewObject<USceneComponent>(Ghost, TEXT("GhostRoot"));
		Ghost->SetRootComponent(Root);
		Root->RegisterComponent();

		/* 幽灵车也用白色 FD3S，和本地车/HTML 版同款 */
		static const TCHAR* Parts[] = {
			TEXT("glass_003_MAZDA_FD3S_RX-7_R_Stinger_Prototype_body_n_0"),
			TEXT("glass_003_MAZDA_FD3S_RX-7_R_Stinger_Prototype_body_n_ref_AeroMa"),
			TEXT("glass_003_MAZDA_FD3S_RX-7_R_Stinger_Prototype_body_n_ref_AeroM"),
			TEXT("glass_003_MAZDA_FD3S_RX-7_R_Stinger_Prototype_bonnet_0"),
			TEXT("glass_003_MAZDA_FD3S_RX-7_R_Stinger_Prototype_bonnet_ref_0"),
			TEXT("glass_003_glass_0"), TEXT("glass_003_lightglass_0"),
			TEXT("MAZDA_FD3S_RX-7_R_Stinger_Prototype_WH_001__rim_0"),
			TEXT("MAZDA_FD3S_RX-7_R_Stinger_Prototype_WH_002__rim_0_001"),
			TEXT("MAZDA_FD3S_RX-7_R_Stinger_Prototype_WH__2__001__rim_0"),
			TEXT("MAZDA_FD3S_RX-7_R_Stinger_Prototype_WH__2__002__rim_0")
		};
		for (const TCHAR* Name : Parts)
		{
			const FString Obj = FString::Printf(TEXT("%s.%s"), Name, Name);
			const FString Path = TEXT("/Game/RX7Game/FD3S/FD3S_extracted/StaticMeshes/") + Obj;
			UStaticMesh* Mesh = LoadObject<UStaticMesh>(nullptr, *Path);
			if (!Mesh)
			{
				continue;
			}
			UStaticMeshComponent* C = NewObject<UStaticMeshComponent>(Ghost);
			C->SetStaticMesh(Mesh);
			C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			C->SetCastShadow(false);
			C->SetupAttachment(Root);
			/* FD3S 轮底 z≈0，相对 root 不额外下沉 */
			C->SetRelativeLocation(FVector::ZeroVector);
			C->SetRelativeRotation(FRotator(0.f, -90.f, 0.f));
			C->RegisterComponent();
		}
		UE_LOG(LogTemp, Warning, TEXT("RX7NET ghost spawned id=%s parts"), *Id);
	}

	/* C++ 推给 CEF 的 netY 就是 UE Pawn 根部高度（厘米），CEF 换算回米后
	   又原样送回来；因此幽灵车根部直接用 H*100，与本地车同一口径。 */
	const FVector GhostLoc(X, Y, FMath::Max(80.f, H * 100.f));
	Ghost->SetActorLocation(GhostLoc, false, nullptr, ETeleportType::TeleportPhysics);
	Ghost->SetActorRotation(FRotator(0.f, Yaw, 0.f), ETeleportType::TeleportPhysics);
}

void URX7AutoPilot::ClearNetGhosts(const FString& Id)
{
	if (!Id.IsEmpty())
	{
		const int32 Key = GetTypeHash(Id);
		AActor* A = NetGhosts.FindRef(Key).Get();
		if (IsValid(A))
		{
			A->Destroy();
			NetGhosts.Remove(Key);
		}
		return;
	}
	for (auto& Pair : NetGhosts)
	{
		AActor* A = Pair.Value.Get();
		if (IsValid(A)) { A->Destroy(); }
	}
	NetGhosts.Empty();
}

void URX7AutoPilot::PushUIState(const FVector& Loc, float Speed)
{
	if (!WebUI || !WebUI->IsReady())
	{
		return;
	}
	const float Kmh = Speed * 0.036f;
	const float SpdMs = Speed / 100.f;

	/* 档位 / 转速：与 HTML 版同一套分段口径 */
	int32 Gear = 0;
	if (SpdMs >= 0.6f)
	{
		Gear = FMath::Clamp(1 + (int32)(Kmh / 45.f), 1, 6);
	}
	const float GMin[7] = {0.f, 0.f, 45.f, 90.f, 135.f, 180.f, 225.f};
	const float GMax[7] = {0.f, 45.f, 90.f, 135.f, 180.f, 225.f, 300.f};
	float Rpm;
	if (Gear == 0)
	{
		Rpm = 1000.f + MovThrottle * 1800.f;
	}
	else
	{
		const float T = FMath::Clamp((Kmh - GMin[Gear]) / (GMax[Gear] - GMin[Gear]), 0.f, 1.f);
		Rpm = 1800.f + 6500.f * T;
	}
	CurGear = Gear;
	CurRpm = Rpm;

	/* 圈速 */
	const float SPos = (GRX7TrackNum > 0 && TrackIndex >= 0)
		? (float)TrackIndex / (float)GRX7TrackNum * GRX7LapMeters : 0.f;
	const float LAP = GRX7LapMeters;
	if (PrevS > LAP * 0.82f && SPos < LAP * 0.18f && SpdMs > 4.f)
	{
		if (LapTime > 20.f && (BestLap <= 0.f || LapTime < BestLap))
		{
			BestLap = LapTime;
		}
		LapTime = 0.f;
	}
	PrevS = SPos;
	LapTime += GetWorld() ? GetWorld()->GetDeltaSeconds() : 0.016f;

	const bool bOff = FMath::Abs(LateralErrorCm) > 660.f && SpdMs > 2.f;

	/* 联机：把 UE 原始车位推给 CEF，由 RX7UENet 反算回 HTML 赛道系后
	   发原版 state 包。这里不做坐标换算，保证两边只有一份变换常量。 */
	APawn* OwnerPawn = Cast<APawn>(GetOwner());
	const float NetYaw = OwnerPawn ? OwnerPawn->GetActorRotation().Yaw : 0.f;
	UChaosWheeledVehicleMovementComponent* NetMov = OwnerPawn
		? OwnerPawn->FindComponentByClass<UChaosWheeledVehicleMovementComponent>() : nullptr;
	const float NetSteer = NetMov ? NetMov->GetSteeringInput() : 0.f;
	const int32 TireMask = (bTireBlown[0] ? 1 : 0) | (bTireBlown[1] ? 2 : 0) |
		(bTireBlown[2] ? 4 : 0) | (bTireBlown[3] ? 8 : 0);

	FString Json = FString::Printf(
		TEXT("{\"speed\":%.3f,\"rpm\":%.0f,\"gear\":%d,\"lap\":%.3f,\"best\":%.3f,")
		TEXT("\"k\":%d,\"auto\":%s,\"learn\":%s,\"off\":%s,")
		TEXT("\"gen\":%d,\"imp\":%d,\"score\":%.4f,\"bestScore\":%.4f,\"learnSec\":%.1f,")
		TEXT("\"bgGen\":%d,\"bgEval\":%d,\"bgBest\":%.2f,\"bgApplied\":%d,\"bgAlgo\":\"%s\",")
		TEXT("\"peers\":%d,\"rtt\":%d,\"relay\":%s,\"connected\":%s,\"status\":\"%s\",")
		TEXT("\"netX\":%.2f,\"netZ\":%.2f,\"netY\":%.2f,\"netYaw\":%.2f,\"netSteer\":%.3f,")
		TEXT("\"view\":%d,\"car\":\"%s\",\"time\":\"%s\",\"sound\":%s,\"steer\":%.3f,\"dmg\":%.1f,\"dp\":%d,")
		TEXT("\"tFL\":%.0f,\"tFR\":%.0f,\"tRL\":%.0f,\"tRR\":%.0f,\"tb\":%d}"),
		SpdMs, Rpm, Gear, LapTime, BestLap,
		TrackIndex,
		bEnabled ? TEXT("true") : TEXT("false"),
		(Learner && Learner->IsLearningEnabled()) ? TEXT("true") : TEXT("false"),
		bOff ? TEXT("true") : TEXT("false"),
		Learner ? Learner->Generation : 0,
		Learner ? Learner->Improved : 0,
		Learner ? Learner->LastScore : 0.f,
		Learner ? Learner->BestScore : 0.f,
		Learner ? Learner->TotalSeconds : 0.f,
		BgGen, BgEval, BgBest, BgApplied,
		*BgAlgo,
		0, 0,
		TEXT("false"), TEXT("false"), TEXT("本地驾驶"),
		Loc.X, Loc.Y, Loc.Z, NetYaw, NetSteer,
		ViewMode, TEXT("FC"), *LightName,
		bEngineSound ? TEXT("true") : TEXT("false"), NetSteer, CarDamage, CarDamageParts,
		TireIntegrity[0], TireIntegrity[1], TireIntegrity[2], TireIntegrity[3], TireMask);

	WebUI->PushState(Json);
}

void URX7AutoPilot::HandleUICommand(const FString& Cmd)
{
	/* 开始页：「开始驾驶」按钮由 CEF 隐藏自身后发来，这里只做一次日志确认 */
	if (Cmd == TEXT("start"))
	{
		UE_LOG(LogTemp, Warning, TEXT("RX7UI start pressed"));
		return;
	}

	/* HTML 侧已自行切换 L/H 面板：只记时间，避免 UE 轮询再切一次。 */
	if (Cmd.StartsWith(TEXT("uikey_")))
	{
		const int32 Idx = HotkeyIndexFromChar(Cmd.Len() > 6 ? Cmd[6] : TEXT('\0'));
		if (Idx >= 0 && Idx < HK_COUNT)
		{
			LastUiKeyTime[Idx] = FPlatformTime::Seconds();
		}
		return;
	}

	/* 联机：CEF 直接连 rx7ws，远端车位经这里变成无碰撞幽灵车 */
	if (Cmd.StartsWith(TEXT("netGhost:")))
	{
		UpdateNetGhost(Cmd.Mid(9));
		return;
	}
	if (Cmd == TEXT("netClear"))
	{
		ClearNetGhosts();
		return;
	}
	if (Cmd.StartsWith(TEXT("netClear:")))
	{
		ClearNetGhosts(Cmd.Mid(9));
		return;
	}

	/* HTML 版后台进化引擎回灌：vmax,brk,cornerScale,sgNum,kLatBase,gen,score,applied */
	if (Cmd.StartsWith(TEXT("bgBest:")))
	{
		TArray<FString> V;
		Cmd.Mid(7).ParseIntoArray(V, TEXT(","), true);
		if (V.Num() >= 8 && Learner)
		{
			Learner->ApplyExternalBest(
				FCString::Atof(*V[0]), FCString::Atof(*V[1]), FCString::Atof(*V[2]),
				FCString::Atof(*V[3]), FCString::Atof(*V[4]),
				FCString::Atoi(*V[5]), FCString::Atof(*V[6]), FCString::Atoi(*V[7]));
			BgGen = FCString::Atoi(*V[5]);
			BgApplied = FCString::Atoi(*V[7]);
		}
		return;
	}
	/* 面板统计：gen,evals,bestScore,applied */
	if (Cmd.StartsWith(TEXT("bgStat:")))
	{
		TArray<FString> V;
		Cmd.Mid(7).ParseIntoArray(V, TEXT(","), true);
		if (V.Num() >= 4)
		{
			BgGen = FCString::Atoi(*V[0]);
			BgEval = FCString::Atoi(*V[1]);
			BgBest = FCString::Atof(*V[2]);
			BgApplied = FCString::Atoi(*V[3]);
		}
		return;
	}

	/* 「载入最优」：CEF 侧 RX7Auto 可能通过七算法/后台进化得到新的 5 参数，
	   这里把这 5 个 UE 真正能驱动的值写回自学习器，按钮不再是空实现。 */
	if (Cmd.StartsWith(TEXT("applyBest:")))
	{
		TArray<FString> V;
		Cmd.Mid(10).ParseIntoArray(V, TEXT(","), true);
		if (V.Num() >= 5 && Learner)
		{
			Learner->ApplyExternalBest(
				FCString::Atof(*V[0]), FCString::Atof(*V[1]), FCString::Atof(*V[2]),
				FCString::Atof(*V[3]), FCString::Atof(*V[4]),
				BgGen, BgBest, BgApplied);
			UE_LOG(LogTemp, Warning, TEXT("RX7UI applyBest VMAX=%.3f BRK=%.3f"),
				FCString::Atof(*V[0]), FCString::Atof(*V[1]));
		}
		return;
	}

	/* 通道二：HTML UI 的 keydown/keyup（CEF 抢走键盘焦点时的兜底）。
	   和 UE 通道一起汇入 DispatchKey，按 120ms 窗口去重。 */
	if (Cmd.StartsWith(TEXT("key_")) || Cmd.StartsWith(TEXT("keyup_")))
	{
		const bool bDown = Cmd.StartsWith(TEXT("key_"));
		const FString Name = Cmd.Mid(bDown ? 4 : 6);
		if (Name.Len() == 1)
		{
			DispatchKey(HotkeyIndexFromChar(Name[0]), bDown);
		}
		UE_LOG(LogTemp, Warning, TEXT("RX7UI key cmd: %s"), *Cmd);
		return;
	}

	if (Cmd == TEXT("bAuto"))
	{
		SetAutoEnabled(!bEnabled);
	}
	else if (Cmd == TEXT("bReset"))
	{
		ResetToStart();
	}
	else if (Cmd == TEXT("bRepair"))
	{
		RepairVehicle();
	}
	else if (Cmd == TEXT("toggleLearn"))
	{
		SetLearningEnabled(!(Learner && Learner->IsLearningEnabled()));
	}
	else if (Cmd == TEXT("resetLearn"))
	{
		if (Learner) { Learner->ResetToFactory(); }
	}
	else if (Cmd == TEXT("factory"))
	{
		if (Learner)
		{
			Learner->ResetToFactory();
		}
		UE_LOG(LogTemp, Warning, TEXT("RX7UI factory params restored"));
	}
	else if (Cmd == TEXT("fxRain") || Cmd == TEXT("fxRainBtn"))
	{
		DispatchKey(10, true);
		DispatchKey(10, false);
	}
	else if (Cmd == TEXT("fxBloom") || Cmd == TEXT("fxBloomBtn"))
	{
		DispatchKey(11, true);
		DispatchKey(11, false);
	}
	else if (Cmd == TEXT("bView"))
	{
		ViewMode = (ViewMode + 1) % 3;
		ForceCamera();
		UE_LOG(LogTemp, Warning, TEXT("RX7UI view=%d"), ViewMode);
	}
	else if (Cmd == TEXT("bTime"))
	{
		LightIdx = (LightIdx + 1) % 3;
		ApplyLightPreset(LightIdx);
	}
	else if (Cmd == TEXT("bSound"))
	{
		bEngineSound = !bEngineSound;
		if (EngineAudioComp)
		{
			EngineAudioComp->SetVolumeMultiplier(bEngineSound ? 0.35f : 0.f);
		}
		UE_LOG(LogTemp, Warning, TEXT("RX7UI sound=%d"), bEngineSound ? 1 : 0);
	}
	else if (Cmd == TEXT("bCar"))
	{
		SetCarKind(CarKind == 0 ? 1 : 0);
	}
	UE_LOG(LogTemp, Warning, TEXT("RX7UI cmd handled: %s"), *Cmd);
}

void URX7AutoPilot::ApplyLightPreset(int32 Idx)
{
	UWorld* W = GetWorld();
	if (!W)
	{
		return;
	}

	struct FPreset
	{
		float SunI, Temp, Pitch, Yaw, SkyI, ExposureBias;
		FLinearColor Fog;
		const TCHAR* Name;
	};
	/* 三档时段：正午白光；黄昏低角度暖光 + 橙雾；清晨低角度冷光 + 蓝雾。
	   写实版改用直方图自动曝光（EV9-11），不再靠 +9.6 EV 的暴力 bias 把
	   纯色材质照亮——那种做法一接 PBR 就高光死白、暗部全黑。这里只留
	   很小的时间段补偿，让低角度太阳仍有氛围但不炸曝光。 */
	static const FPreset Presets[3] = {
		{8.0f, 5850.f, -32.f,  42.f, 1.45f,  8.9f,
		 FLinearColor(0.44f, 0.58f, 0.76f, 1.f), TEXT("正午")},
		{9.0f, 3800.f, -20.f, 248.f, 1.95f,  9.4f,
		 FLinearColor(0.90f, 0.62f, 0.42f, 1.f), TEXT("黄昏")},
		{8.5f, 5000.f, -24.f, 108.f, 1.85f,  9.1f,
		 FLinearColor(0.65f, 0.76f, 0.92f, 1.f), TEXT("清晨")},
	};
	const FPreset& S = Presets[FMath::Clamp(Idx, 0, 2)];
	LightName = S.Name;

	for (TActorIterator<ADirectionalLight> It(W); It; ++It)
	{
		if (UDirectionalLightComponent* DLC =
			Cast<UDirectionalLightComponent>(It->GetLightComponent()))
		{
			DLC->SetIntensity(S.SunI);
			DLC->SetUseTemperature(true);
			DLC->SetTemperature(S.Temp);
		}
		It->SetActorRotation(FRotator(S.Pitch, S.Yaw, 0.f));
		break;
	}

	for (TActorIterator<ASkyLight> It(W); It; ++It)
	{
		if (USkyLightComponent* SLC =
			Cast<USkyLightComponent>(It->GetLightComponent()))
		{
			SLC->SetIntensity(S.SkyI);
			/* 实时捕获时天光会自己跟着太阳更新，不必重捕获 */
			if (!SLC->bRealTimeCapture)
			{
				SLC->RecaptureSky();
			}
		}
		break;
	}

	for (TActorIterator<AExponentialHeightFog> It(W); It; ++It)
	{
		if (UExponentialHeightFogComponent* FC = It->GetComponent())
		{
			FC->SetFogInscatteringColor(S.Fog);
		}
		break;
	}

	/* 曝光随时段走：低角度太阳场景更暗，靠 bias 补回来 */
	for (TActorIterator<APostProcessVolume> It(W); It; ++It)
	{
		It->Settings.bOverride_AutoExposureBias = true;
		It->Settings.AutoExposureBias = S.ExposureBias;
	}

	UE_LOG(LogTemp, Warning, TEXT("RX7UI light preset=%s sun=%.1f temp=%.0f"),
		*LightName, S.SunI, S.Temp);
}

void URX7AutoPilot::ResetToStart()
{
	LastIdx = 0;
	PhysTrackIdx = 0;
	PhysAx = 0.f;
	PhysAy = 0.f;
	APawn* Pawn = Cast<APawn>(GetOwner());
	if (Pawn && GRX7TrackNum > 0)
	{
		Pawn->SetActorLocation(FVector(GRX7Track[0].X, GRX7Track[0].Y, 120.f),
		                       false, nullptr, ETeleportType::TeleportPhysics);
		if (RX7VisualRoot)
		{
			VisualLeanRoll = 0.f;
			RX7VisualRoot->SetRelativeRotation(FRotator::ZeroRotator);
			AlignRX7VisualToGround(Pawn);
		}
	}
	/* R 键回赛道同时修复车辆，与 HTML resetCar() 同口径 */
	RepairVehicle();
}

/* ---------- 逐千米视觉对比：文件轮询传送 ----------
   Python 写 Saved/km_cmd.txt = "serial=7 idx=350"；UE 读到新 serial
   就把车放到 GRX7Track[idx]、停稳、固定相机，再写 km_ack.txt="ok serial=7 idx=350"。
   这样一次启动游戏就能连拍 21 个里程点，不必为每个点重启 30 秒。 */
void URX7AutoPilot::PollCompareCommand()
{
	const FString Saved = FPaths::ProjectSavedDir();
	const FString CmdFile = Saved / TEXT("km_cmd.txt");
	const FString AckFile = Saved / TEXT("km_ack.txt");
	/* 诊断：确认轮询真的在跑、路径正确（只写一次） */
	static bool bDiagWritten = false;
	if (!bDiagWritten)
	{
		bDiagWritten = true;
		FFileHelper::SaveStringToFile(
			FString::Printf(TEXT("poll alive saved=%s"), *Saved),
			*(Saved / TEXT("km_diag.txt")));
	}
	FString Txt;
	if (!FFileHelper::LoadFileToString(Txt, *CmdFile))
	{
		return;
	}
	Txt.TrimStartAndEndInline();
	int32 Serial = -1, Idx = -1;
	/* 用纯字符串提取，避免 FParse::Value 的格式歧义 */
	auto Grab = [&](const FString& Key) -> int32 {
		const FString Needle = Key + TEXT("=");
		int32 At = Txt.Find(Needle);
		if (At < 0) { return -1; }
		FString Val = Txt.Mid(At + Needle.Len()).TrimStartAndEnd();
		return FCString::Atoi(*Val);
	};
	Serial = Grab(TEXT("serial"));
	Idx = Grab(TEXT("idx"));
	if (Serial >= 0 && Idx >= 0)
	{
		if (Serial != CompareCmdSerial && Idx >= 0 && Idx < GRX7TrackNum)
		{
			CompareCmdSerial = Serial;
			TeleportToIdx(Idx);
			FFileHelper::SaveStringToFile(
				FString::Printf(TEXT("ok serial=%d idx=%d"), Serial, Idx), *AckFile);
			UE_LOG(LogTemp, Warning, TEXT("RX7CMP teleport serial=%d idx=%d"), Serial, Idx);
		}
	}
}

void URX7AutoPilot::TeleportToIdx(int32 Idx)
{
	APawn* Pawn = Cast<APawn>(GetOwner());
	if (!Pawn || GRX7TrackNum < 2)
	{
		return;
	}
	Idx = FMath::Clamp(Idx, 0, GRX7TrackNum - 1);
	const FRX7TrackPoint& P = GRX7Track[Idx];
	/* 先关自驾并清零输入，避免沿用旧油门在传送后自己跑起来 */
	SetAutoEnabled(false);
	/* 逐千米对比传送不继承上一点的损毁，保证定点画面一致 */
	RepairVehicle();
	if (UChaosWheeledVehicleMovementComponent* M =
		Pawn->FindComponentByClass<UChaosWheeledVehicleMovementComponent>())
	{
		M->SetThrottleInput(0.f);
		M->SetBrakeInput(0.f);
		M->SetSteeringInput(0.f);
		M->SetHandbrakeInput(false);
	}
	/* HTML __rx7set 用 yaw=atan2(tx,tz)，朝向本地 +Z；UE 车头沿 +X。
	   这里用与自驾一致的 atan2(TY,TX)，再抬到 120cm 离地静止。 */
	const float YawDeg = FMath::RadiansToDegrees(FMath::Atan2(P.TY, P.TX));
	Pawn->SetActorLocation(FVector(P.X, P.Y, 120.f), false, nullptr,
		ETeleportType::TeleportPhysics);
	Pawn->SetActorRotation(FRotator(0.f, YawDeg, 0.f),
		ETeleportType::TeleportPhysics);
	LastIdx = Idx;
	TrackIndex = Idx;
	CurGear = 0;
	CurRpm = 1000.f;
	LapTime = 0.f;
	LeanRoll = 0.f;
	ViewMode = 0; // 固定追尾视角，保证逐点构图一致
	/* 传送换点位后车体侧倾归零、按新地面重新贴地，避免上一点的 Roll 残留 */
	if (RX7VisualRoot)
	{
		VisualLeanRoll = 0.f;
		VisualPitch = 0.f;
		RX7VisualRoot->SetRelativeRotation(FRotator::ZeroRotator);
		AlignRX7VisualToGround(Pawn);
	}
	ForceCamera();
}

float URX7AutoPilot::WrapAngle(float A) const
{
	while (A > PI)   { A -= 2.f * PI; }
	while (A < -PI)  { A += 2.f * PI; }
	return A;
}

int32 URX7AutoPilot::FindNearest(float X, float Y, int32 Guess) const
{
	const int32 N = GRX7TrackNum;
	int32 Best = Guess;
	float BestD2 = TNumericLimits<float>::Max();
	for (int32 d = -55; d <= 90; ++d)
	{
		const int32 k = (Guess + d + N * 2) % N;
		const float dx = GRX7Track[k].X - X;
		const float dy = GRX7Track[k].Y - Y;
		const float d2 = dx * dx + dy * dy;
		if (d2 < BestD2)
		{
			BestD2 = d2;
			Best = k;
		}
	}
	return Best;
}

/* ===== 车辆损毁 + 1.1.1R1 四轮胎压：公式与 HTML 逐条一致 ===== */
void URX7AutoPilot::WearTiresFromHit(float Impact, float SpeedMs, int32 Side, float FrontBias)
{
	if (!(Impact > 0.f))
	{
		return;
	}
	/* Side: +1=右侧护栏 / -1=左侧；槽位 0=FL 1=FR 2=RL 3=RR */
	const int32 Slots[2] = { Side > 0 ? 1 : 0, Side > 0 ? 3 : 2 };
	const float Fb = FMath::Clamp(FrontBias, 0.25f, 0.85f);
	const float Wear = FMath::Min(1.f, Impact) *
		(0.35f + FMath::Min(1.f, FMath::Max(0.f, SpeedMs) / 30.f)) * 90.f;
	for (int32 i = 0; i < 2; ++i)
	{
		const int32 Slot = Slots[i];
		if (bTireBlown[Slot])
		{
			continue;
		}
		const float Bias = (Slot <= 1) ? Fb : (1.f - Fb);
		TireIntegrity[Slot] = FMath::Max(0.f, TireIntegrity[Slot] - Wear * Bias);
		if (TireIntegrity[Slot] <= 0.f)
		{
			bTireBlown[Slot] = true;
			UE_LOG(LogTemp, Warning, TEXT("RX7TIRE blown slot=%d side=%d"), Slot, Side);
		}
	}
	UpdateTireEffects(0.f, 0.f);
}

int32 URX7AutoPilot::DamagePartBits(int32 Side, float FrontBias) const
{
	/* 与 HTML src/damage.js::_partBits 同表：
	   正面吃伤→前杠+当侧前翼子板；尾部吃伤→后杠+当侧后翼子板；侧向→当侧翼子板。 */
	const bool bLeft = (Side <= 0);
	const float Fb = FMath::Clamp(FrontBias, 0.25f, 0.85f);
	int32 Bits = 0;
	if (Fb >= 0.65f)
	{
		Bits |= 1;
		Bits |= (bLeft ? 4 : 8);
	}
	else if (Fb <= 0.40f)
	{
		Bits |= 2;
		Bits |= (bLeft ? 16 : 32);
	}
	else
	{
		Bits |= (bLeft ? 4 : 8);
	}
	return Bits;
}

void URX7AutoPilot::ApplyDamage(float Impact, float SpeedMs, int32 Side, float FrontBias)
{
	if (!(Impact > 0.f))
	{
		return;
	}
	/* 连续蹭墙冷却 0.45s，防止每帧重复扣同一撞击 */
	const double Now = FPlatformTime::Seconds();
	if (Now - LastDamageTime < 0.45)
	{
		return;
	}
	LastDamageTime = Now;
	const float Hurt = FMath::Min(1.f, Impact) *
		(0.35f + FMath::Min(1.f, FMath::Max(0.f, SpeedMs) / 45.f)) * 6.f;
	CarHealth = FMath::Max(0.f, CarHealth - Hurt);
	CarDamage = 100.f - CarHealth;
	CarDamageParts |= DamagePartBits(Side, FrontBias);
	DamageShake = FMath::Min(1.f, FMath::Max(DamageShake, Hurt / 6.f));
	WearTiresFromHit(Impact, SpeedMs, Side, FrontBias);
	UpdateDamageVisual(0.f);
	UE_LOG(LogTemp, Warning, TEXT("RX7DMG hit=%.2f hurt=%.1f health=%.1f dmg=%.1f parts=%d"),
		Impact, Hurt, CarHealth, CarDamage, CarDamageParts);
}

void URX7AutoPilot::UpdateTireEffects(float DeltaTime, float SpeedCmS)
{
	int32 Blown = 0, Left = 0, Right = 0;
	float Worn = 0.f;
	for (int32 i = 0; i < 4; ++i)
	{
		Worn += 100.f - TireIntegrity[i];
		if (!bTireBlown[i]) { continue; }
		++Blown;
		if (i == 0 || i == 2) { ++Left; } else { ++Right; }
	}
	/* UE +Y 是右、yaw 正=右转：右胎爆胎要向 +yaw 跑偏。 */
	TirePull = (Right - Left) * 0.10f;
	TireGrip = FMath::Clamp(1.f - 0.18f * Blown - 0.08f * (Worn / 400.f), 0.35f, 1.f);
	TireDragN = 920.f * Blown;
	TireVmaxScale = FMath::Clamp(1.f - 0.06f * Blown, 0.6f, 1.f);
	ApplyTireVisual();

	/* Chaos 轮胎附着：全局按车损/爆胎数缩放，爆胎轮再单独乘 0.45。
	   轮序与四轮胎槽一致：0=FL 1=FR 2=RL 3=RR。 */
	APawn* Owner = Cast<APawn>(GetOwner());
	if (UChaosWheeledVehicleMovementComponent* Mov = Owner
		? Owner->FindComponentByClass<UChaosWheeledVehicleMovementComponent>() : nullptr)
	{
		for (int32 Wheel = 0; Wheel < 4; ++Wheel)
		{
			const float WheelGrip = TireGrip * (bTireBlown[Wheel] ? 0.45f : 1.f);
			Mov->SetWheelFrictionMultiplier(Wheel, WheelGrip);
			Mov->SetWheelSlipGraphMultiplier(Wheel, WheelGrip);
		}
	}

	APawn* Pawn = Cast<APawn>(GetOwner());
	UPrimitiveComponent* Root = Pawn ? Cast<UPrimitiveComponent>(Pawn->GetRootComponent()) : nullptr;
	if (!Root || SpeedCmS < 80.f)
	{
		return;
	}
	if (TireDragN > 0.f)
	{
		const FVector Fwd = Pawn->GetActorForwardVector();
		Root->AddForce(-Fwd * TireDragN, NAME_None, true);
		FVector Ang = Root->GetPhysicsAngularVelocityInDegrees();
		Ang.Z = FMath::Clamp(Ang.Z + TirePull * DeltaTime * 57.2958f, -180.f, 180.f);
		Root->SetPhysicsAngularVelocityInDegrees(Ang);
	}
}

void URX7AutoPilot::ApplyTireVisual()
{
	auto ApplySlot = [](const TArray<TObjectPtr<USceneComponent>>& Arr, float Integrity, bool bBlown)
	{
		const float W = FMath::Clamp(Integrity / 100.f, 0.f, 1.f);
		const float Flat = bBlown ? 0.66f : (1.f - 0.06f * (1.f - W));
		const float Wide = bBlown ? 1.08f : 1.f;
		for (USceneComponent* Pivot : Arr)
		{
			if (Pivot)
			{
				Pivot->SetRelativeScale3D(FVector(Wide, Flat, Flat));
			}
		}
	};
	ApplySlot(RX7TirePivotsFL, TireIntegrity[0], bTireBlown[0]);
	ApplySlot(RX7TirePivotsFR, TireIntegrity[1], bTireBlown[1]);
	ApplySlot(RX7TirePivotsRL, TireIntegrity[2], bTireBlown[2]);
	ApplySlot(RX7TirePivotsRR, TireIntegrity[3], bTireBlown[3]);
}

void URX7AutoPilot::RepairVehicle()
{
	CarHealth = 100.f;
	CarDamage = 0.f;
	CarDamageParts = 0;
	DamageShake = 0.f;
	LastDamageTime = -10.0;
	for (int32 i = 0; i < 4; ++i)
	{
		TireIntegrity[i] = 100.f;
		bTireBlown[i] = false;
	}
	UpdateTireEffects(0.f, 0.f);
	UpdateDamageVisual(0.f);
	UE_LOG(LogTemp, Warning, TEXT("RX7DMG repaired + tires"));
}

void URX7AutoPilot::UpdateDamageVisual(float DeltaTime)
{
	if (DamageShake > 0.f)
	{
		DamageShake = FMath::Max(0.f, DamageShake - DeltaTime * 1.4f);
	}
	const float D = CarDamage / 100.f;
	for (UMaterialInstanceDynamic* Mid : RX7BodyMIDs)
	{
		if (!Mid)
		{
			continue;
		}
		Mid->SetVectorParameterValue(TEXT("BaseColor"),
			FLinearColor(1.f - 0.42f * D, 1.f - 0.50f * D, 1.f - 0.55f * D, 1.f));
	}
}

float URX7AutoPilot::ClampToGuardRail(APawn* Pawn, int32& OutSide, float& OutFrontBias)
{
	OutSide = 0;
	OutFrontBias = 0.6f;
	/* 护栏视觉网格是 NoCollision（避免 Chaos 在薄墙上求解把车弹飞），
	   所以这里用赛道投影做稳定硬限位。HTML 版护栏中心在 ±7.6 m，
	   车心限位 ±6.85 m ≈ 留 0.75 m 车宽；两版必须同口径。 */
	constexpr float RailLimitCm = 685.f;
	if (!Pawn || GRX7TrackNum < 2)
	{
		return 0.f;
	}

	const int32 N = GRX7TrackNum;
	const FVector Loc = Pawn->GetActorLocation();
	const int32 Guess = FindNearest(Loc.X, Loc.Y, LastIdx);
	float BestD2 = TNumericLimits<float>::Max();
	float Lat = 0.f, NX = 0.f, NY = 0.f;
	int32 BestK = Guess;
	for (int32 d = -2; d <= 1; ++d)
	{
		const int32 a = (Guess + d + N) % N;
		const int32 b = (a + 1) % N;
		const float dx = GRX7Track[b].X - GRX7Track[a].X;
		const float dy = GRX7Track[b].Y - GRX7Track[a].Y;
		const float Seg2 = dx * dx + dy * dy;
		if (Seg2 < 1e-6f)
		{
			continue;
		}
		const float Seg = FMath::Sqrt(Seg2);
		const float t = FMath::Clamp(((Loc.X - GRX7Track[a].X) * dx +
		                              (Loc.Y - GRX7Track[a].Y) * dy) / Seg2, 0.f, 1.f);
		const float ex = Loc.X - (GRX7Track[a].X + dx * t);
		const float ey = Loc.Y - (GRX7Track[a].Y + dy * t);
		const float D2 = ex * ex + ey * ey;
		if (D2 < BestD2)
		{
			BestD2 = D2;
			Lat = ex * (-dy / Seg) + ey * (dx / Seg);
			NX = -dy / Seg;
			NY = dx / Seg;
			BestK = a;
		}
	}
	LastIdx = BestK;

	const float Excess = FMath::Abs(Lat) - RailLimitCm;
	if (Excess <= 0.f)
	{
		return 0.f;
	}
	const float Sign = Lat > 0.f ? 1.f : -1.f;   /* UE: +1=右侧(+Y) */
	const FVector Fixed = Loc - FVector(NX * Excess * Sign, NY * Excess * Sign, 0.f);
	Pawn->SetActorLocation(Fixed, false, nullptr, ETeleportType::TeleportPhysics);

	/* 原版耐久 impact 口径不变：Excess 单位 cm，HTML 那边用 m / 1.2 */
	const float Impact = FMath::Min(1.f, Excess / 120.f + 0.25f);

	UPrimitiveComponent* Root = Cast<UPrimitiveComponent>(Pawn->GetRootComponent());
	if (Root)
	{
		FVector V = Root->GetPhysicsLinearVelocity();
		const float VN = V.X * NX + V.Y * NY;
		const float Speed = FMath::Max(100.f, V.Size2D());
		const float NormalSpeedMs = FMath::Abs(VN) / 100.f;
		const float ResponseImpact = FMath::Min(1.f, Impact + NormalSpeedMs * 0.02f);
		const bool bApproaching = VN * Sign > 0.f;

		if (bApproaching)
		{
			/* 法向恢复：反弹朝赛道内侧，450cm/s 上限防止瞬移/弹飞。 */
			const float Bounce = FMath::Min(450.f,
				FMath::Abs(VN) * (0.22f + 0.18f * ResponseImpact));
			const float VNAfter = -Sign * Bounce;
			V.X += NX * (VNAfter - VN);
			V.Y += NY * (VNAfter - VN);
		}
		/* 切向刮擦：保留沿墙滑行，只吃掉一小部分。T=(NY,-NX)。 */
		const float VT = V.X * NY - V.Y * NX;
		const float VTAfter = VT * (1.f - 0.10f * ResponseImpact);
		V.X += NY * (VTAfter - VT);
		V.Y -= NX * (VTAfter - VT);

		/* 横摆冲量：UE +Y 是右、yaw 正=右转；撞右墙(Sign=+1)要向左拉，故取负。 */
		FVector Ang = Root->GetPhysicsAngularVelocityInDegrees();
		Ang.Z = FMath::Clamp(Ang.Z - Sign * (50.f + 140.f * ResponseImpact), -180.f, 180.f);
		Root->SetPhysicsAngularVelocityInDegrees(Ang);

		/* ★ 12-03「车会飞」根因：SetActorLocation(TeleportPhysics) 会打断 Chaos
		   悬挂接触求解，坡度下横向瞬移产生假落差，悬挂回弹累积垂直冲量。
		   这里必须继续把 Z 清零，1.1.1R1 的反弹只在水平面内。 */
		V.Z = 0.f;
		Root->SetPhysicsLinearVelocity(V);

		float SteerAbs = 0.f;
		if (UChaosWheeledVehicleMovementComponent* Mov =
			Pawn->FindComponentByClass<UChaosWheeledVehicleMovementComponent>())
		{
			SteerAbs = FMath::Abs(Mov->GetSteeringInput());
		}
		const float Drift = FMath::Clamp(FMath::Abs(VN) / Speed, 0.f, 1.f);
		OutFrontBias = FMath::Clamp(0.55f + 0.25f * SteerAbs + 0.10f * Drift, 0.25f, 0.85f);
	}
	OutSide = Sign > 0.f ? 1 : -1;
	return Impact;
}

/* -------------------------------------------------------------------------
 * HTML rx7PhysicsStep() -> Chaos 桥接层
 * 水平速度/横摆由同源纯函数模型推进，Z 与地面碰撞继续交给 Chaos：
 * 不再靠 Chaos 默认轮胎模型猜手感，而是直接复现 Pacejka + 载荷转移 +
 * 横摆阻尼 + 爆胎/车损口径。代码与 src/auto-core.js 逐条对应。
 * ------------------------------------------------------------------------- */
void URX7AutoPilot::ApplyHTMLPhysicsBridge(float DeltaTime,
                                           UChaosWheeledVehicleMovementComponent* Mov,
                                           bool bAutoDrive)
{
	APawn* Pawn = Cast<APawn>(GetOwner());
	if (!Pawn || !Mov)
	{
		return;
	}
	UPrimitiveComponent* Root = Cast<UPrimitiveComponent>(Pawn->GetRootComponent());
	if (!Root)
	{
		return;
	}

	const float DT = FMath::Clamp(DeltaTime, 0.f, 0.05f);
	if (DT <= SMALL_NUMBER)
	{
		return;
	}

	const FVector Vel = Root->GetPhysicsLinearVelocity();
	const FRotator Rot = Pawn->GetActorRotation();
	const FMatrix Axes = FRotationMatrix(Rot);
	const FVector Fwd = Axes.GetUnitAxis(EAxis::X);
	const FVector Right = Axes.GetUnitAxis(EAxis::Y);
	float Vx = FMath::Max(0.f, FVector::DotProduct(Vel, Fwd) / 100.f);   // m/s
	float Vy = FVector::DotProduct(Vel, Right) / 100.f;                   // m/s
	float Yaw = FMath::DegreesToRadians(Rot.Yaw);
	float YawRate = FMath::DegreesToRadians(Root->GetPhysicsAngularVelocityInDegrees().Z);
	const float MoveYaw = FMath::Atan2(FVector::DotProduct(Vel, Right),
	                                   FVector::DotProduct(Vel, Fwd));

	/* offTrack / 赛道切线：与 HTML 的 6.6m 判据和 yawGap 保护同源 */
	bool bOffTrack = false;
	float TangentYaw = Yaw;
	if (GRX7TrackNum >= 2)
	{
		const FVector Loc = Pawn->GetActorLocation();
		PhysTrackIdx = FindNearest(Loc.X, Loc.Y, PhysTrackIdx);
		const int32 K = PhysTrackIdx;
		const int32 K2 = (K + 1) % GRX7TrackNum;
		const float DX = GRX7Track[K2].X - GRX7Track[K].X;
		const float DY = GRX7Track[K2].Y - GRX7Track[K].Y;
		const float Seg2 = DX * DX + DY * DY;
		if (Seg2 > 0.1f)
		{
			const float T = FMath::Clamp(((Loc.X - GRX7Track[K].X) * DX +
			                              (Loc.Y - GRX7Track[K].Y) * DY) / Seg2, 0.f, 1.f);
			const float EX = Loc.X - (GRX7Track[K].X + DX * T);
			const float EY = Loc.Y - (GRX7Track[K].Y + DY * T);
			const float Seg = FMath::Sqrt(Seg2);
			const float LatCm = EX * (-DY / Seg) + EY * (DX / Seg);
			bOffTrack = FMath::Abs(LatCm) > 660.f;
		}
		TangentYaw = FMath::Atan2(GRX7Track[K].TY, GRX7Track[K].TX);
	}

	/* ESC 失稳只切油刹车，不夺转向权；掉头保护只压横摆。 */
	float Throttle = Mov->GetThrottleInput();
	float Brake = Mov->GetBrakeInput();
	const bool bHandbrake = Mov->GetHandbrakeInput();
	if (bAutoDrive)
	{
		if (Vx > RX7AutoParams::SlipSpeedGate &&
		    FMath::Abs(WrapAngle(Yaw - MoveYaw)) > RX7AutoParams::SlipThreshold)
		{
			Throttle = 0.f;
			Brake = 1.f;
		}
		if (FMath::Abs(WrapAngle(TangentYaw - Yaw)) > RX7AutoParams::YawGapThreshold)
		{
			YawRate *= RX7AutoParams::YawGapDamp;
		}
	}

	/* 车损/爆胎口径与 HTML 完全一致 */
	const float Damage = FMath::Clamp(CarDamage / 100.f, 0.f, 1.f);
	const float PowerScale = 1.f - 0.30f * Damage;
	const float GripScale = (1.f - 0.15f * Damage) * FMath::Clamp(TireGrip, 0.35f, 1.f);
	const float Vmax = 78.f * (1.f - 0.20f * Damage) * FMath::Clamp(TireVmaxScale, 0.6f, 1.f);
	const float TireDrag = FMath::Max(0.f, TireDragN);

	/* UE 的 steer 正=右，Pacejka 里 wheelAng 也取正=右（HTML 的负号来自坐标系差异） */
	const float Steer = Mov->GetSteeringInput();
	const float WheelAng = Steer * (0.38f / (1.f + Vx * 0.022f));

	auto TireForce = [](float Alpha, float Load, float Mu) -> float
	{
		constexpr float B = 8.6f;
		constexpr float C = 1.42f;
		const float Cap = Mu * Load;
		return FMath::Clamp(Cap * FMath::Sin(C * FMath::Atan(B * Alpha)), -Cap, Cap);
	};

	constexpr float M = 1240.f;
	constexpr float G = 9.81f;
	constexpr float LF = 1.30f;
	constexpr float LR = 1.32f;
	constexpr float HCG = 0.46f;
	constexpr float IZ = 1950.f;
	constexpr float ENGINE = 13200.f;
	constexpr float BRAKE = 9800.f;
	constexpr float DRAG_K = 0.42f;
	constexpr float ROLL = 150.f;

	const int32 Sub = DT > 0.03f ? 2 : 1;
	const float H = DT / Sub;
	for (int32 It = 0; It < Sub; ++It)
	{
		const float BaseMu = bOffTrack ? 0.52f : (bHandbrake ? 0.88f : 1.12f);
		const float TotalN = M * G + DRAG_K * 0.28f * Vx * Vx;
		float Wf = TotalN * LR / (LF + LR);
		float Wr = TotalN * LF / (LF + LR);
		const float DWLong = FMath::Clamp(M * PhysAx * HCG / (LF + LR),
		                                  -0.42f * M * G, 0.42f * M * G);
		Wf = FMath::Clamp(Wf - DWLong, 700.f, M * G * 1.6f);
		Wr = FMath::Clamp(Wr + DWLong, 700.f, M * G * 1.6f);
		const float LatLoad = FMath::Clamp(FMath::Abs(PhysAy) / G, 0.f, 1.25f);
		float Mu = BaseMu * (1.f - 0.09f * LatLoad) * GripScale;
		if (bHandbrake)
		{
			Mu *= 0.66f;
		}

		const float SafeV = FMath::Max(Vx, 2.4f);
		const float AlphaF = WheelAng - FMath::Atan2(Vy + LF * YawRate, SafeV);
		const float AlphaR = -FMath::Atan2(Vy - LR * YawRate, SafeV);
		const float FyF = TireForce(AlphaF, Wf, Mu);
		const float FyR = TireForce(AlphaR, Wr, Mu * (bHandbrake ? 0.55f : 1.f));

		float FxF = Throttle * ENGINE * PowerScale *
		            (1.f - FMath::Pow(FMath::Clamp(Vx / Vmax, 0.f, 1.f), 1.7f));
		float FxR = Vx > 0.3f ? -Brake * BRAKE : 0.f;
		if (bHandbrake)
		{
			FxR -= 2400.f;
		}
		const float CornerDrag = FMath::Min(2600.f, FMath::Abs(YawRate) * Vx * 62.f);
		const float Fx = FxF + FxR - DRAG_K * Vx * Vx - ROLL -
		                 CornerDrag - TireDrag - (bOffTrack ? 1800.f : 0.f);

		PhysAx = Fx / M + Vy * YawRate;
		PhysAy = (FyF + FyR) / M - Vx * YawRate;
		Vx = FMath::Clamp(Vx + PhysAx * H, 0.f, Vmax);
		Vy += PhysAy * H;
		YawRate += (LF * FyF - LR * FyR) / IZ * H;
		if (bAutoDrive)
		{
			const float SlipMag = FMath::Abs(WrapAngle(Yaw - MoveYaw));
			const float YawDamp = SlipMag > RX7AutoParams::SlipDampThreshold
				? RX7AutoParams::YawDampBase +
				  (SlipMag - RX7AutoParams::SlipDampThreshold) * RX7AutoParams::YawDampGain
				: RX7AutoParams::YawDampBase;
			YawRate -= YawRate * YawDamp * H;
			YawRate = FMath::Clamp(YawRate, -RX7AutoParams::YawRateLimit,
			                                RX7AutoParams::YawRateLimit);
		}
		YawRate = FMath::Clamp(YawRate, -2.9f, 2.9f);
	}
	YawRate = FMath::Clamp(YawRate + TirePull * DT, -2.9f, 2.9f);
	/* 胎痕判据与 HTML render-boost::update 的 slip>2.6 & speed>5 同源 */
	LastSlipMps = FMath::Abs(Vy) + FMath::Abs(YawRate) * 1.2f;

	/* 只改水平速度与 Z 轴角速度；Z 线速度和车身 X/Y 角速度继续交给 Chaos。 */
	const FVector NewV = Fwd * (Vx * 100.f) + Right * (Vy * 100.f);
	Root->SetPhysicsLinearVelocity(FVector(NewV.X, NewV.Y, Vel.Z));
	FVector Ang = Root->GetPhysicsAngularVelocityInDegrees();
	Ang.Z = FMath::RadiansToDegrees(YawRate);
	Root->SetPhysicsAngularVelocityInDegrees(Ang);
}

void URX7AutoPilot::TickComponent(float DeltaTime, ELevelTick TickType,
                                  FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);

	/* 热键永远响应，即使自动驾驶关闭（否则 P 关掉后再也开不回来） */
	HandleHotkeys();

	/* 逐千米对比命令：每 0.15s 轮询一次文件，避免每帧读磁盘 */
	ComparePollTimer += DeltaTime;
	if (ComparePollTimer >= 0.15f)
	{
		ComparePollTimer = 0.f;
		PollCompareCommand();
	}

	APawn* Pawn = Cast<APawn>(GetOwner());
	if (!Pawn)
	{
		return;
	}
	UChaosWheeledVehicleMovementComponent* Mov =
		Pawn->FindComponentByClass<UChaosWheeledVehicleMovementComponent>();
	if (!Mov)
	{
		return;
	}

	/* 镜头手感：转向倾斜 + 速度 FOV（手动/自动都生效） */
	const float FrameSpeed = FMath::Abs(Mov->GetForwardSpeed());

	/* 1.1.1R1 护栏碰撞：同口径耐久伤害 + 当侧轮胎扣压 + 水平反弹/横摆冲量 */
	int32 HitSide = 0;
	float HitFrontBias = 0.6f;
	const float RailImpact = ClampToGuardRail(Pawn, HitSide, HitFrontBias);
	if (RailImpact > 0.f)
	{
		ApplyDamage(RailImpact, FrameSpeed / 100.f, HitSide, HitFrontBias);
	}
	UpdateDamageVisual(DeltaTime);
	/* 爆胎参数每帧刷新：抓地/滚阻/极速/跑偏 + 压扁视觉 */
	UpdateTireEffects(DeltaTime, FrameSpeed);

	/* 车损 + 爆胎性能衰减：手动/自驾同样生效；自驾输出点还会再按此系数给油 */
	const float PowerScale = (1.f - 0.30f * (CarDamage / 100.f)) * TireVmaxScale;
	const float CurThrottle = Mov->GetThrottleInput();
	if (CurThrottle > 0.f)
	{
		Mov->SetThrottleInput(CurThrottle * PowerScale);
	}
	/* RX7 轮子跟着车速转（半径约 32cm）。
	   ★★ 12-03 飞轮根治（不要回退到"每帧改 Location+Rotation 做补偿"的写法）：
	   四轮 GLB 顶点把轮心 bake 在 mesh 局部坐标里。以前每帧同时 SetRelativeLocation +
	   SetRelativeRotation 抵消公转，帧序/插值稍有偏差轮子就绕车身原点甩飞（实测轮胎掉在
	   草地上）。现在每个轮子有一个位于轮心的 Pivot（AddPart 里建好），自转只改 Pivot 的
	   Rotation，位置永不改动 —— 结构性地消除飞轮。 */
	if (RX7WheelPivots.Num() > 0)
	{
		RX7WheelSpin += FMath::RadiansToDegrees(FrameSpeed / 32.f) * DeltaTime;
		if (RX7WheelSpin > 360.f)
		{
			RX7WheelSpin = FMath::Fmod(RX7WheelSpin, 360.f);
		}
		const FQuat BaseQ = FQuat(FRotator(0.f, -90.f, 0.f)); // GLB +Y 车长 -> UE +X
		const FQuat SpinQ(FVector::XAxisVector, FMath::DegreesToRadians(RX7WheelSpin));
		const FQuat SpinTotalQ = BaseQ * SpinQ;   // 先绕 GLB 轮轴自转，再套车身朝向

		/* ★ 12-03 前轮视觉转向（对齐 HTML frontPivots.rotation.y=wheelAng）：
		   目标转角 = -steer * maxWheel，maxWheel=0.34/(1+spd*0.026) rad，
		   随速度收敛；steer 正=右转。Chaos 的 GetSteeringInput 正=右转，
		   且 UE 绕 +Z 正角度=右转，故目标 = -steer*maxWheel（与 HTML 同号）。
		   Pivot 挂在 RX7VisualRoot（车身坐标），绕竖直 +Z 转即前轮偏转；
		   转向四元数必须乘在 BaseQ 之前（父空间），否则会被 -90° 带到轮轴上。
		   松手时 steer 归零，FInterpTo 平滑回正 —— 这就是"方向盘自动回正"。 */
		const float SteerIn = bEnabled ? SmoothedSteer : Mov->GetSteeringInput();
		const float MaxWheelRad = 0.34f / (1.f + (FrameSpeed / 100.f) * 0.026f);
		/* ★ 符号别照抄 HTML！HTML 车头 +Z、绕 +Y 转（右手系，负角=屏幕右）故 wheelAng=-steer*max；
		   UE 车头 +X、绕 +Z 转（左手系，+Y 即车右，正角=右转）且 GetSteeringInput 正=右转，
		   所以这里必须是 +SteerIn —— 用 HTML 的负号会让前轮视觉转向与行驶方向相反。 */
		const float TargetSteerDeg = FMath::RadiansToDegrees(SteerIn * MaxWheelRad);
		VisualSteerAngle = FMath::FInterpTo(VisualSteerAngle, TargetSteerDeg, DeltaTime, 12.f);
		const FQuat SteerQ(FVector::ZAxisVector, FMath::DegreesToRadians(VisualSteerAngle));

		for (USceneComponent* Pivot : RX7WheelPivots)
		{
			if (Pivot)
			{
				Pivot->SetRelativeRotation(SpinTotalQ);  // 后轮：只自转
			}
		}
		for (USceneComponent* FPivot : RX7FrontWheelPivots)
		{
			if (FPivot)
			{
				FPivot->SetRelativeRotation(SteerQ * SpinTotalQ);  // 前轮：转向 + 自转
			}
		}
	}
	UpdateCameraMotion(DeltaTime, FrameSpeed,
		bEnabled ? SmoothedSteer : Mov->GetSteeringInput());

	/* 引擎声跟随实际转速/负载；音频线程内部自己再平滑一次 */
	if (EngineAudio)
	{
		EngineAudio->SetEngineState(CurRpm,
			bEnabled ? MovThrottle : Mov->GetThrottleInput(), true);
	}

	/* UI 每 0.1 秒推一次，自驾关闭时也要显示手动驾驶速度 */
	HudTimer += DeltaTime;
	if (HudTimer >= 0.1f)
	{
		HudTimer = 0.f;
		const FVector HLoc = Pawn->GetActorLocation();
		const float HSpd = FMath::Max(0.f, Mov->GetForwardSpeed());
		if (!bEnabled)
		{
			/* 手动模式：目标/偏离/索引置零，只留速度 */
			CurrentTargetSpeedKmh = 0.f;
			LateralErrorCm = 0.f;
			TrackIndex = FindNearest(HLoc.X, HLoc.Y, LastIdx);
		}
		PushUIState(HLoc, HSpd);
	}

	/* 车灯：黄昏/清晨自动亮，刹车时尾灯加亮；与 HTML render-boost 同源 */
	UpdateCarLights(Mov->GetBrakeInput());
	auto MaybeDropSkid = [&]()
	{
		/* HTML 判据 slip>2.6m/s、speed>5m/s；贴地才留痕，飞起来不画。 */
		if (LastSlipMps > 2.6f && FrameSpeed > 500.f &&
		    FMath::Abs(Pawn->GetVelocity().Z) < 200.f)
		{
			DropSkidMarks(Pawn->GetActorLocation(), Pawn->GetActorRotation().Yaw);
		}
	};

	if (!bEnabled || GRX7TrackNum < 2)
	{
		/* 手动模式同样享受 HTML 同款轮胎/载荷/横摆手感 */
		ApplyHTMLPhysicsBridge(DeltaTime, Mov, false);
		MaybeDropSkid();
		return;
	}

	/* 在线学习参数（米制）换算成 UE 厘米制；学习器缺失时回退出厂值 */
	const FRX7LearnParams* LP = Learner ? &Learner->GetParams() : nullptr;
	const float VMAX = LP ? LP->VMAX * 100.f : RX7AutoParams::VMAX;
	const float BRK = LP ? LP->BRK * 100.f : RX7AutoParams::BRK;
	const float CornerScale = LP ? LP->CornerScale : RX7AutoParams::CornerScale;
	const float SgNum = LP ? LP->SgNum : RX7AutoParams::SgNum;
	const float KLatBase = LP ? LP->KLatBase : RX7AutoParams::KLatBase;

	const int32 N = GRX7TrackNum;
	const FVector Loc = Pawn->GetActorLocation();
	const float X = Loc.X;
	const float Y = Loc.Y;
	const float Speed = FMath::Max(0.f, Mov->GetForwardSpeed()); // cm/s
	const float SpdMs = Speed / 100.f;
	const float Yaw = FMath::DegreesToRadians(Pawn->GetActorRotation().Yaw);

	/* 1. 投影到最近赛道段，求带符号横向误差 */
	int32 k = FindNearest(X, Y, LastIdx);
	float BestD2 = TNumericLimits<float>::Max();
	float Lat = 0.f;
	for (int32 d = -2; d <= 1; ++d)
	{
		const int32 a = (k + d + N) % N;
		const int32 b = (a + 1) % N;
		const float dx = GRX7Track[b].X - GRX7Track[a].X;
		const float dy = GRX7Track[b].Y - GRX7Track[a].Y;
		const float Seg2 = dx * dx + dy * dy;
		if (Seg2 < 1e-6f)
		{
			continue;
		}
		const float Seg = FMath::Sqrt(Seg2);
		const float t = FMath::Clamp(((X - GRX7Track[a].X) * dx +
		                              (Y - GRX7Track[a].Y) * dy) / Seg2, 0.f, 1.f);
		const float px = GRX7Track[a].X + dx * t;
		const float py = GRX7Track[a].Y + dy * t;
		const float ex = X - px;
		const float ey = Y - py;
		const float dd = ex * ex + ey * ey;
		if (dd < BestD2)
		{
			BestD2 = dd;
			Lat = ex * (-dy / Seg) + ey * (dx / Seg);
			k = a;
		}
	}
	LastIdx = k;

	/* 2. 前瞻：用赛道切线方向，而不是直接指向前瞻点；
	      累积转角上限避免发卡弯选到对面赛道 */
	const float Look = FMath::Clamp(
		RX7AutoParams::LookBase + SpdMs * RX7AutoParams::LookScale,
		RX7AutoParams::LookMin, RX7AutoParams::LookMax);
	int32 ti = k;
	float Walked = 0.f;
	float Turned = 0.f;
	for (int32 w = 0; w < 60 && Walked < Look &&
	     Turned < RX7AutoParams::TurnLimit; ++w)
	{
		const int32 na = ti % N;
		const int32 nb = (ti + 1) % N;
		const float ta = FMath::Atan2(GRX7Track[na].TY, GRX7Track[na].TX);
		const float tb = FMath::Atan2(GRX7Track[nb].TY, GRX7Track[nb].TX);
		Turned += FMath::Abs(WrapAngle(tb - ta));
		Walked += FMath::Sqrt(
			FMath::Square(GRX7Track[nb].X - GRX7Track[na].X) +
			FMath::Square(GRX7Track[nb].Y - GRX7Track[na].Y));
		++ti;
	}
	ti %= N;
	const int32 tq = (ti + 1) % N;
	const float Want = FMath::Atan2(
		GRX7Track[ti].TY + GRX7Track[tq].TY,
		GRX7Track[ti].TX + GRX7Track[tq].TX);
	const float HeadErr = WrapAngle(Want - Yaw);

	/* 3. 速度规划：v^2 = v_corner^2 + 2*a*d，扫描前方所有弯道取最严约束 */
	float Allowed = VMAX;
	float Dist = 0.f;
	for (int32 q = 0; q < RX7AutoParams::ScanPoints &&
	     Dist < RX7AutoParams::ScanDist; ++q)
	{
		const int32 qa = (k + q) % N;
		if (q > 0)
		{
			const int32 pa = (qa - 1 + N) % N;
			Dist += FMath::Sqrt(
				FMath::Square(GRX7Track[qa].X - GRX7Track[pa].X) +
				FMath::Square(GRX7Track[qa].Y - GRX7Track[pa].Y));
		}
		const float CornerV = GRX7Track[qa].V * 100.f * CornerScale;
		const float VHere = FMath::Sqrt(CornerV * CornerV +
			2.f * BRK * Dist);
		Allowed = FMath::Min(Allowed, VHere);
	}
	/* 车损降低极速（与 HTML vmax = 1 - 0.20*d 同规格） */
	const float Target = FMath::Clamp(
		Allowed * (1.f - 0.20f * (CarDamage / 100.f)),
		RX7AutoParams::TargetMin, VMAX);

	/* 4. 输出控制 */
	const float Sg = FMath::Clamp(
		SgNum / FMath::Max(SpdMs, 10.f),
		RX7AutoParams::SgMin, RX7AutoParams::SgMax);
	const float KLat = FMath::Clamp(
		KLatBase + SpdMs * RX7AutoParams::KLatScale,
		RX7AutoParams::KLatMin, RX7AutoParams::KLatMax);
	/* UE 坐标与 Three.js 不同：UE 中 Yaw 增大 = 右转，Chaos 正向转向输入 = 右转。
	   因此 HeadErr(Want-Yaw) 为正时要向右打，steer 必须正比于 HeadErr；
	   HTML 版用 -headErr 是因为它的 yaw 定义来自 atan2(tx,tz)，方向相反。
	   Lat 法向 (-dy,dx) 在 UE 指向赛道右侧，为正说明车在右侧、要左转，取负号。 */
	const float SteerTarget = FMath::Clamp(
		HeadErr * Sg - (Lat / 100.f) * KLat, -1.f, 1.f);

	/* 转向平滑（复刻 HTML 版 approach）：回中快、打入慢。
	   没有它时 steer 会在 ±1 之间突变，Chao s 车高速下立刻甩尾震荡。 */
	const float SRate = FMath::Abs(SteerTarget) > FMath::Abs(SmoothedSteer)
		? 1.25f : (3.2f + FMath::Min(1.8f, SpdMs * 0.045f));
	SmoothedSteer = Approach(SmoothedSteer, SteerTarget, SRate, DeltaTime);

	Mov->SetSteeringInput(SmoothedSteer);
	const float Thr = (Speed < Target - RX7AutoParams::ThrHyst) ? 1.f : 0.f;
	Mov->SetThrottleInput(Thr * PowerScale);
	MovThrottle = Thr;
	Mov->SetBrakeInput(Speed > Target + RX7AutoParams::BrkHyst ? 1.f : 0.f);
	Mov->SetHandbrakeInput(false);

	/* 在线自学习：每帧观测，脱轨判据 15 米（与 HTML 版 offTrack 同口径） */
	if (Learner)
	{
		Learner->Observe(Lat, Speed, Target, SteerTarget,
		                 FMath::Abs(Lat) > 1500.f, DeltaTime);
	}

	SteerOut = SmoothedSteer;
	CurrentTargetSpeedKmh = Target * 0.036f;
	LateralErrorCm = Lat;
	TrackIndex = k;

	if (++LogCounter % 30 == 0)
	{
		const FString Msg = FString::Printf(
			TEXT("RX7AUTOTEST idx=%d x=%.0f y=%.0f spd=%.1fkm/h target=%.1fkm/h lat=%.1fcm steer=%.3f tgt=%.3f head=%.3f"),
			TrackIndex, Loc.X, Loc.Y, Speed * 0.036f, CurrentTargetSpeedKmh,
			LateralErrorCm, SteerOut, SteerTarget, HeadErr);
		UE_LOG(LogTemp, Warning, TEXT("%s"), *Msg);
		if (bDebugPrint && GEngine)
		{
			GEngine->AddOnScreenDebugMessage(88231, 0.5f, FColor::Cyan, Msg);
		}
	}

	/* 自驾闭环最后一步：把本次控制输入喂给 HTML 同源物理桥接层 */
	ApplyHTMLPhysicsBridge(DeltaTime, Mov, true);
	MaybeDropSkid();
}
