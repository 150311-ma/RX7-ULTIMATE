#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "RX7TreeField.generated.h"

class UHierarchicalInstancedStaticMeshComponent;
class UMaterialInterface;
class UStaticMesh;

/**
 * 用一个 Actor 承载多组 HISM 写实树。
 * 之前用 660 个 StaticMeshActor，远处树仍然稀，继续堆 Actor 会把 draw call 打爆；
 * HISM 可以把数千棵树压到 4 个 draw call/材质组。
 */
UCLASS()
class RX7GAME_API ARX7TreeField : public AActor
{
	GENERATED_BODY()

public:
	ARX7TreeField();

	UFUNCTION(BlueprintCallable, Category = "RX7|TreeField")
	void SetMesh(int32 Index, UStaticMesh* Mesh);

	UFUNCTION(BlueprintCallable, Category = "RX7|TreeField")
	int32 AddInstance(int32 Index, const FTransform& Transform);

	UFUNCTION(BlueprintCallable, Category = "RX7|TreeField")
	void SetMaterialOverride(int32 FieldIndex, int32 SectionIndex, UMaterialInterface* Material);

	UFUNCTION(BlueprintCallable, Category = "RX7|TreeField")
	void ClearInstances();

	/** HISM 簇剔除距离（厘米）；0 表示不剔除。 */
	UFUNCTION(BlueprintCallable, Category = "RX7|TreeField")
	void SetInstanceCullDistance(float StartCm, float EndCm);

private:
	UPROPERTY(VisibleAnywhere, Category = "RX7|TreeField")
	TArray<TObjectPtr<UHierarchicalInstancedStaticMeshComponent>> Fields;
};
