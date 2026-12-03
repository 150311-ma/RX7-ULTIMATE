using UnrealBuildTool;

public class RX7Game : ModuleRules
{
	public RX7Game(ReadOnlyTargetRules Target) : base(Target)
	{
		// 中文工程路径下 UBT 生成的 PCH 路径会被截断，禁用 PCH 规避
		PCHUsage = PCHUsageMode.NoPCHs;

		PublicDependencyModuleNames.AddRange(new string[]
		{
			"Core",
			"CoreUObject",
			"Engine",
			"InputCore",
			"ChaosVehicles"
		});

		PrivateDependencyModuleNames.AddRange(new string[]
		{
			"RenderCore",
			"RHI",
			"Slate",
			"SlateCore",
			"WebBrowser",
			"AudioMixer",
			"AudioExtensions"
		});
	}
}
