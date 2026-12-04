#include "RX7TreeField.h"

#include "Components/HierarchicalInstancedStaticMeshComponent.h"
#include "Components/SceneComponent.h"
#include "Engine/StaticMesh.h"
#include "Materials/MaterialInterface.h"

ARX7TreeField::ARX7TreeField()
{
	PrimaryActorTick.bCanEverTick = false;

	USceneComponent* Root = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	RootComponent = Root;

	// 0 = 阔叶树，1..3 = 三种冷杉；顺序由 Python 实例化脚本固定。
	for (int32 i = 0; i < 4; ++i)
	{
		const FName Name(*FString::Printf(TEXT("TreeField%d"), i));
		UHierarchicalInstancedStaticMeshComponent* Field =
			CreateDefaultSubobject<UHierarchicalInstancedStaticMeshComponent>(Name);
		Field->SetupAttachment(RootComponent);
		Field->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		/* 真树自带 160 万面叶片，再让上千棵投 VSM 阴影 GPU 直接爆掉；
		   环境光遮蔽与树影靠光照/贴图近似，不投实时阴影。 */
		Field->SetCastShadow(false);
		Field->SetMobility(EComponentMobility::Static);
		Fields.Add(Field);
	}
}

void ARX7TreeField::SetMesh(int32 Index, UStaticMesh* Mesh)
{
	if (Index < 0 || Index >= Fields.Num() || !Mesh)
	{
		return;
	}
	Fields[Index]->SetStaticMesh(Mesh);
}

int32 ARX7TreeField::AddInstance(int32 Index, const FTransform& Transform)
{
	if (Index < 0 || Index >= Fields.Num() || !Fields[Index]->GetStaticMesh())
	{
		return INDEX_NONE;
	}
	return Fields[Index]->AddInstance(Transform, false);
}

void ARX7TreeField::SetMaterialOverride(int32 FieldIndex, int32 SectionIndex, UMaterialInterface* Material)
{
	if (FieldIndex < 0 || FieldIndex >= Fields.Num() || !Material)
	{
		return;
	}
	Fields[FieldIndex]->SetMaterial(SectionIndex, Material);
}

void ARX7TreeField::SetInstanceCullDistance(float StartCm, float EndCm)
{
	for (UHierarchicalInstancedStaticMeshComponent* Field : Fields)
	{
		if (!Field) { continue; }
		Field->InstanceStartCullDistance = StartCm;
		Field->InstanceEndCullDistance = EndCm;
		Field->bAutoRebuildTreeOnInstanceChanges = true;
	}
}

void ARX7TreeField::ClearInstances()
{
	for (UHierarchicalInstancedStaticMeshComponent* Field : Fields)
	{
		if (Field)
		{
			Field->ClearInstances();
		}
	}
}
