#include "RX7WebUI.h"

#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "Engine/World.h"
#include "Engine/EngineBaseTypes.h"      // EMouseLockMode
#include "GameFramework/PlayerController.h"
#include "Kismet/GameplayStatics.h"
#include "TimerManager.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "HAL/FileManager.h"
#include "SWebBrowser.h"
#include "Widgets/SOverlay.h"
#include "Widgets/SViewport.h"
#include "Widgets/Layout/SBox.h"
#include "Framework/Application/SlateApplication.h"

URX7WebUI::URX7WebUI()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickGroup = TG_PostPhysics;
}

/* UI 侧 sendCmd() 用 encodeURIComponent 编码整条命令，冒号/逗号都会变成
   %3A / %2C。CEF 对不同伪协议是否自动解码并不一致，这里统一解一次，
   否则 netGhost:... / bgBest:... 会解析失败。已是明文时本函数幂等。 */
static FString RX7UrlDecode(const FString& In)
{
	auto Hex = [](TCHAR C) -> int32 {
		if (C >= TEXT('0') && C <= TEXT('9')) return C - TEXT('0');
		if (C >= TEXT('a') && C <= TEXT('f')) return C - TEXT('a') + 10;
		if (C >= TEXT('A') && C <= TEXT('F')) return C - TEXT('A') + 10;
		return -1;
	};
	FString Out;
	Out.Reserve(In.Len());
	for (int32 i = 0; i < In.Len(); ++i)
	{
		if (In[i] == TEXT('%') && i + 2 < In.Len())
		{
			const int32 H = Hex(In[i + 1]), L = Hex(In[i + 2]);
			if (H >= 0 && L >= 0)
			{
				Out.AppendChar((TCHAR)(H * 16 + L));
				i += 2;
				continue;
			}
		}
		Out.AppendChar(In[i] == TEXT('+') ? TEXT(' ') : In[i]);
	}
	return Out;
}

FString URX7WebUI::LoadHtml() const
{
	/* 打包版：Content/RX7UI 按 NonUFS 目录暂存（见 DefaultGame.ini），
	   所以 ProjectContentDir 下就有；源码工程里也在 Content 下。 */
	TArray<FString> Candidates;
	Candidates.Add(FPaths::Combine(FPaths::ProjectContentDir(), UIHtmlPath));
	Candidates.Add(FPaths::Combine(FPaths::ProjectContentDir(), TEXT("RX7UI/ui.html")));
	Candidates.Add(FPaths::Combine(FPaths::ProjectDir(), TEXT("Content/RX7UI/ui.html")));

	for (const FString& Path : Candidates)
	{
		FString Out;
		if (FPaths::FileExists(Path) && FFileHelper::LoadFileToString(Out, *Path))
		{
			UE_LOG(LogTemp, Warning, TEXT("RX7UI html loaded from %s (%d chars)"), *Path, Out.Len());
			return Out;
		}
	}

	/* 开发机绝对路径只作排障兜底：命中就说明 ui.html 没进包，换台机器界面会消失 */
	const FString DevPath =
		TEXT("C:/Users/13044/WorkBuddy/2026-11-28-09-55-41/rx7-ultimate/dist/ui.html");
	FString DevOut;
	if (FPaths::FileExists(DevPath) && FFileHelper::LoadFileToString(DevOut, *DevPath))
	{
		UE_LOG(LogTemp, Error,
			TEXT("RX7UI html DEV_FALLBACK %s -- ui.html 没进包，检查 DefaultGame.ini 的 NonUFS 暂存"),
			*DevPath);
		return DevOut;
	}

	UE_LOG(LogTemp, Error, TEXT("RX7UI html NOT FOUND, tried %d candidates"), Candidates.Num());
	return FString();
}

void URX7WebUI::BeginPlay()
{
	Super::BeginPlay();
	CreateBrowser();
}

void URX7WebUI::CreateBrowser()
{
	if (!GEngine || !GEngine->GameViewport)
	{
		UE_LOG(LogTemp, Error, TEXT("RX7UI: no GameViewport"));
		return;
	}

	const FString Html = LoadHtml();
	if (Html.IsEmpty())
	{
		return;
	}

	/* 透明浏览器：页面 body 背景透明，3D 场景透出来 */
	Browser = SNew(SWebBrowser)
		.InitialURL(TEXT("about:blank"))
		.SupportsTransparency(true)
		.ShowControls(false)
		.ShowAddressBar(false)
		.OnSuppressContextMenu(FOnSuppressContextMenu::CreateLambda([]() -> bool { return true; }))
		.BackgroundColor(FColor(0, 0, 0, 0))
		.OnLoadCompleted(FSimpleDelegate::CreateUObject(this, &URX7WebUI::HandleLoadCompleted))
		/* 按钮用 rx7cmd://xxx 伪协议回传给 UE */
		.OnBeforeNavigation(SWebBrowser::FOnBeforeBrowse::CreateLambda(
			[this](const FString& Url, const FWebNavigationRequest& Request) -> bool
			{
				if (Url.StartsWith(TEXT("rx7cmd://")))
				{
					FString Cmd = Url.Mid(9);
					Cmd.ReplaceInline(TEXT("%20"), TEXT(" "));
					HandleCommand(Cmd);
					return true; // 阻止真的导航
				}
				return false;
			}))
		.Visibility(EVisibility::SelfHitTestInvisible);

	RootWidget = SNew(SOverlay)
		+ SOverlay::Slot()
		.HAlign(HAlign_Fill)
		.VAlign(VAlign_Fill)
		[ Browser.ToSharedRef() ];

	GEngine->GameViewport->AddViewportWidgetContent(RootWidget.ToSharedRef(), 200);

	/* 直接把 HTML 灌进去；DummyURL 给个合法的 file:// 基址，避免 CEF 限制 */
	Browser->LoadString(Html, TEXT("file:///rx7ui/"));
	bVisible = true;
	UE_LOG(LogTemp, Warning, TEXT("RX7UI browser created, html=%d chars"), Html.Len());

	/* 立刻切一次，并在 0.4 / 1.2 / 2.5 秒再补几次：
	   载具模板的 PlayerController 会在 BeginPlay 之后把输入模式重置成 GameOnly */
	ApplyInputMode();
	InputModeRetry = 0;
	if (UWorld* W = GetWorld())
	{
		W->GetTimerManager().SetTimer(InputModeTimer, this,
			&URX7WebUI::ApplyInputMode, 0.4f, true);
	}
}

void URX7WebUI::ApplyInputMode()
{
	APlayerController* PC = UGameplayStatics::GetPlayerController(this, 0);
	if (!PC || !RootWidget.IsValid())
	{
		return;
	}

	/* GameOnly 会把鼠标捕获给游戏视口，Slate/CEF 拿不到点击 —— 界面按钮就点不动。
	   GameAndUI 两者兼顾：键盘继续开车，鼠标能点面板。
	   ★ 不能再 SetWidgetToFocus(RootWidget)：那等于把键盘长期锁给 CEF，
	     WASD 和热键全被浏览器吞掉。默认焦点必须留在游戏视口，
	     鼠标点 UI 时 Slate 会自然把焦点交给被点击的控件。 */
	FInputModeGameAndUI Mode;
	Mode.SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock);
	Mode.SetHideCursorDuringCapture(false);
	PC->SetInputMode(Mode);
	PC->bShowMouseCursor = true;

	if (++InputModeRetry >= 3)
	{
		if (UWorld* W = GetWorld())
		{
			W->GetTimerManager().ClearTimer(InputModeTimer);
		}
	}
}

void URX7WebUI::HandleLoadCompleted()
{
	bReady = true;
	UE_LOG(LogTemp, Warning, TEXT("RX7UI load completed"));
	if (!PendingJson.IsEmpty())
	{
		PushState(PendingJson);
		PendingJson.Empty();
	}
}

void URX7WebUI::EndPlay(const EEndPlayReason::Type EndPlayReason)
{
	if (RootWidget.IsValid() && GEngine && GEngine->GameViewport)
	{
		GEngine->GameViewport->RemoveViewportWidgetContent(RootWidget.ToSharedRef());
	}
	RootWidget.Reset();
	Browser.Reset();
	bReady = false;
	Super::EndPlay(EndPlayReason);
}

void URX7WebUI::TickComponent(float DeltaTime, ELevelTick TickType,
                              FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
	/* 首帧数据在加载完成前先缓存，完成后再补推 */
	PushTimer += DeltaTime;
}

void URX7WebUI::PushState(const FString& Json)
{
	if (!Browser.IsValid())
	{
		return;
	}
	if (!bReady)
	{
		PendingJson = Json;
		return;
	}
	/* 用 JSON.parse 包一层，避免字符串转义问题 */
	FString Script = FString::Printf(
		TEXT("try{RX7Bridge&&RX7Bridge.push(%s);}catch(e){console.warn('push',e);}"), *Json);
	Browser->ExecuteJavascript(Script);
}

void URX7WebUI::Exec(const FString& Js)
{
	if (!Browser.IsValid() || !bReady || Js.IsEmpty())
	{
		return;
	}
	Browser->ExecuteJavascript(Js);
}

void URX7WebUI::SetUIVisible(bool bVisibleNew)
{
	bVisible = bVisibleNew;
	if (RootWidget.IsValid())
	{
		RootWidget->SetVisibility(bVisibleNew ? EVisibility::SelfHitTestInvisible
		                                      : EVisibility::Collapsed);
	}
}

void URX7WebUI::ReturnFocusToGame()
{
	APlayerController* PC = UGameplayStatics::GetPlayerController(this, 0);
	if (!PC || !GEngine || !GEngine->GameViewport)
	{
		return;
	}

	TSharedPtr<SViewport> VP = GEngine->GameViewport->GetGameViewportWidget();
	if (VP.IsValid())
	{
		FSlateApplication::Get().SetKeyboardFocus(VP, EFocusCause::SetDirectly);
	}
}

void URX7WebUI::HandleCommand(const FString& RawCmd)
{
	const FString Cmd = RX7UrlDecode(RawCmd);
	UE_LOG(LogTemp, Warning, TEXT("RX7UI cmd: %s"), *Cmd);
	if (OnCommand)
	{
		OnCommand(Cmd);
	}

	/* ★ key_ / keyup_ 是 CEF 抢焦点时的热键兜底，绝不能在这里把焦点抢回游戏：
	   按下时抢走焦点，keyup 就再也回不到 CEF，DispatchKey 的 bPrevKey 永久卡住，
	   于是「第一次能用，之后再也不响应」。普通按钮才需要归还焦点。 */
	const bool bTransientKey = Cmd.StartsWith(TEXT("key_")) ||
	                           Cmd.StartsWith(TEXT("keyup_")) ||
	                           Cmd.StartsWith(TEXT("uikey_")) ||
	                           Cmd.StartsWith(TEXT("netGhost:")) ||
	                           Cmd.StartsWith(TEXT("netClear")) ||
	                           Cmd.StartsWith(TEXT("bgBest:")) ||
	                           Cmd.StartsWith(TEXT("bgStat:"));
	if (!bTransientKey)
	{
		ReturnFocusToGame();
	}
}
