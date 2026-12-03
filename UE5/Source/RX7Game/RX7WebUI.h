#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "RX7WebUI.generated.h"

class SWidget;
class SWebBrowser;

/**
 * RX7 HTML UI 层 —— 把 HTML 版整套界面（仪表盘/小地图/工具栏/联机/自学习面板）
 * 用内嵌浏览器原样叠在 UE 3D 画面上。UE 只负责渲染与光照，UI 逻辑仍跑原版 JS。
 *
 * 数据流：
 *   UE(Tick) --RX7Bridge.push(json)--> HTML UI
 *   HTML UI 按钮 --RX7Command(cmd)--> UE 回调
 *
 * 透明：SWebBrowser 的 SupportsTransparency + 页面 body 背景透明，
 * 这样 3D 场景能透出来，UI 面板浮在上面。
 */
UCLASS(ClassGroup = (RX7), meta = (BlueprintSpawnableComponent))
class RX7GAME_API URX7WebUI : public UActorComponent
{
	GENERATED_BODY()

public:
	URX7WebUI();

	virtual void BeginPlay() override;
	virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;
	virtual void TickComponent(float DeltaTime, ELevelTick TickType,
	                           FActorComponentTickFunction* ThisTickFunction) override;

	/** HTML UI 文件（相对工程根）；也可填绝对路径方便调试 */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "RX7|UI")
	FString UIHtmlPath = TEXT("RX7UI/ui.html");

	/** 是否显示 UI */
	UFUNCTION(BlueprintCallable, Category = "RX7|UI")
	void SetUIVisible(bool bVisible);

	/** 推送一帧状态（由 AutoPilot 组装 JSON） */
	void PushState(const FString& Json);

	/** 直接往页面里执行 JS（热键开面板用，例：RX7UI.toggle('aiPanel')） */
	void Exec(const FString& Js);

	/** 页面加载完成后再推首帧 */
	UFUNCTION(BlueprintPure, Category = "RX7|UI")
	bool IsReady() const { return bReady; }

	/** 命令回调：UI 按钮 -> 游戏逻辑，由 AutoPilot 绑定 */
	TFunction<void(const FString&)> OnCommand;

private:
	TSharedPtr<SWidget> RootWidget;
	TSharedPtr<class SWebBrowser> Browser;

	bool bReady = false;
	bool bVisible = true;
	float PushTimer = 0.f;
	FString PendingJson;

	/** 读取 HTML 内容（打包后从 Content 目录，开发期回退到工作区 dist） */
	FString LoadHtml() const;
	/** 建立浏览器控件 */
	void CreateBrowser();
	/** 切到 GameAndUI 输入模式：载具模板默认 GameOnly 会捕获鼠标，
	 *  Slate/CEF 永远收不到点击，界面按钮就点不动。 */
	void ApplyInputMode();
	/** 命令执行后把键盘焦点还给游戏视口：CEF 一旦持有焦点，
	 *  WASD 和所有热键都会被浏览器吞掉（用户报「快捷键全废」的根因）。 */
	void ReturnFocusToGame();
	FTimerHandle InputModeTimer;
	int32 InputModeRetry = 0;
	void HandleLoadCompleted();
	void HandleCommand(const FString& Cmd);
};
