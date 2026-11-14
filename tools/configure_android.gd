extends SceneTree
func _initialize() -> void:call_deferred("configure")
func configure() -> void:
	for i in range(30):await process_frame
	var settings:=EditorInterface.get_editor_settings()
	var base:=ProjectSettings.globalize_path("res://../work/android-v020")
	settings.set_setting("export/android/android_sdk_path",base+"/sdk")
	settings.set_setting("export/android/java_sdk_path","/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home")
	settings.set_setting("export/android/debug_keystore",base+"/wanxiang-debug.keystore")
	settings.set_setting("export/android/debug_keystore_user","androiddebugkey")
	settings.set_setting("export/android/debug_keystore_pass","android")
	settings.set_setting("export/android/shutdown_adb_on_exit",false)
	print("ANDROID_EDITOR_SETTINGS_CONFIGURED")
	quit()
