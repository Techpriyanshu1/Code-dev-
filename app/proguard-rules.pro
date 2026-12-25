-repackageclasses 'c.d'
-allowaccessmodification
-dontwarn kotlin.**

-keep class com.chaquo.python.** { *; }
-keepclasseswithmembernames class * {
    native <methods>;
}
-keep class com.codedev.ide.MainActivity { *; }
-keep class com.codedev.ide.CodeDevApplication { *; }
-keep class com.codedev.ide.server.LocalServerService { *; }

-assumenosideeffects class android.util.Log {
    public static int d(...);
    public static int v(...);
    public static int i(...);
}
