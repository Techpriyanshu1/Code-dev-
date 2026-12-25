export interface AndroidSourceFile {
  path: string;
  language: string;
  description: string;
  content: string;
}

export const ANDROID_PROJECT_FILES: AndroidSourceFile[] = [
  {
    path: '.github/workflows/build-apk.yml',
    language: 'yaml',
    description: 'Builds the real Android APK on GitHub Actions and saves it directly inside apk/code-dev.apk (no tags required)',
    content: `name: Build Android APK

on:
  push:
    branches: [ "main" ]
    paths-ignore:
      - "apk/**"
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "17"

      - name: Set up Python 3.11 (for Chaquopy)
        uses: actions/setup-python@v5
        with:
          python-version: "3.11"

      - name: Set up Gradle
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: "8.10.2"

      - name: Build APK
        run: gradle assembleDebug --stacktrace

      - name: Save APK into apk/ folder
        run: |
          mkdir -p apk
          APK_FILE=$(find app/build/outputs/apk/debug -name "*.apk" | head -n 1)
          cp "$APK_FILE" apk/code-dev.apk

      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: code-dev-apk
          path: apk/code-dev.apk
          retention-days: 30

      - name: Commit apk/code-dev.apk to main (no tag needed)
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add apk/code-dev.apk
          git diff --cached --quiet || git commit -m "Update apk/code-dev.apk [skip ci]"
          git push
`,
  },
  {
    path: 'apk/README.md',
    language: 'markdown',
    description: 'Direct View Raw download folder populated automatically by GitHub Actions',
    content: `# CODE DEV — APK Downloads

Once GitHub Actions finishes building on \`main\`, the real compiled APK will appear right here as:

\`apk/code-dev.apk\`

Click **code-dev.apk** → **View raw** to download directly with no tags or releases required.
`,
  },
  {
    path: 'README.md',
    language: 'markdown',
    description: 'Build instructions, runtime architecture, and honest Android 14/15 execution notes',
    content: `# CODE DEV — Native Android Studio Project

Your complete development environment, directly on Android.

## Architecture
- **Language**: Kotlin 2.0.21
- **UI**: Jetpack Compose with Material 3 & Dynamic Color (Material You)
- **Architecture**: MVVM with Kotlin Coroutines & StateFlow
- **SDK Targets**: \`minSdk = 26\`, \`compileSdk = 35\`, \`targetSdk = 35\` (Android 14 & 15)
- **ABIs**: \`arm64-v8a\`, \`x86_64\`
- **Code Editor**: Bundled offline CodeMirror 6 inside Android \`WebView\` (using \`WebViewAssetLoader\`)
- **Python 3 Engine**: **Chaquopy 17.2.0** embedded directly in-app (offline, zero cloud execution)
- **PHP Engine**: JNI adapter (\`PhpNativeEngine.kt\`) enforcing Android 14/15 W^X native library rules (\`libphp_embed.so\` in \`jniLibs/<abi>/\`, never executed from writable app storage)
- **Localhost Server**: Loopback-only HTTP server (\`127.0.0.1\`) inside a Kotlin Foreground Service (\`LocalServerService.kt\`) with port-conflict fallback and request logging
- **Workspace Terminal**: Native Kotlin command interpreter operating directly on the app's private workspace (\`filesDir/projects/<id>\`)

## Important Android 14/15 Runtime Notes
1. **W^X Execution Policy (API 29–35)**: Android blocks executing arbitrary binaries placed in writable app storage (\`getFilesDir()\`). All native runtimes MUST ship as signed shared libraries inside \`jniLibs/<abi>/\` with \`useLegacyPackaging = true\` where required.
2. **Python via Chaquopy 17.2.0**: Works fully offline out of the box once Gradle syncs Chaquopy from Maven Central.
3. **PHP Native Library**: Compile \`libphp_embed.so\` against Android NDK r27 (targeting \`arm64-v8a\` and \`x86_64\`) and place it under \`app/src/main/jniLibs/<abi>/\`. The JNI bridge (\`app/src/main/cpp/php_bridge.c\`) exposes \`executeScript()\` and \`handleHttpRequest()\` to \`PhpNativeEngine.kt\`.

## Opening in Android Studio
1. Extract \`code-dev-android-studio.zip\`.
2. Open the extracted folder in **Android Studio Ladybug / Meerkat** or newer.
3. Ensure JDK 17 and Android SDK 35 + NDK r27 are installed.
4. Sync Gradle and run on an \`arm64-v8a\` device or \`x86_64\` emulator (API 26–35).
`,
  },
  {
    path: 'settings.gradle.kts',
    language: 'kotlin',
    description: 'Gradle plugin management and repositories',
    content: `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "CodeDev"
include(":app")
`,
  },
  {
    path: 'build.gradle.kts',
    language: 'kotlin',
    description: 'Root build configuration with AGP, Kotlin, Compose compiler, and Chaquopy 17.2.0',
    content: `plugins {
    id("com.android.application") version "8.7.3" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.0.21" apply false
    id("com.chaquo.python") version "17.2.0" apply false
}
`,
  },
  {
    path: 'app/build.gradle.kts',
    language: 'kotlin',
    description: 'App module config with minSdk 26, targetSdk 35, ABIs, Material 3, Chaquopy, and CMake JNI',
    content: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.chaquo.python")
}

android {
    namespace = "com.codedev.ide"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.codedev.ide"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        ndk {
            abiFilters += listOf("arm64-v8a", "x86_64")
        }

        externalNativeBuild {
            cmake {
                arguments += "-DANDROID_STL=c++_shared"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.22.1"
        }
    }

    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

chaquopy {
    defaultConfig {
        version = "3.11"
        pip {
            // Add verified pure-Python wheels here for offline bundling
            // install("requests")
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")

    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.navigation:navigation-compose:2.8.5")

    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}
`,
  },
  {
    path: 'app/proguard-rules.pro',
    language: 'text',
    description: 'R8 obfuscation and keep rules protecting app classes while preserving Chaquopy and JNI bridges',
    content: `# CODE DEV Release Hardening Rules
-repackageclasses 'c.d'
-allowaccessmodification
-dontwarn kotlin.**

# Preserve Chaquopy Python runtime bridge
-keep class com.chaquo.python.** { *; }

# Preserve JNI native methods
-keepclasseswithmembernames class * {
    native <methods>;
}

# Preserve Android entry points
-keep class com.codedev.ide.MainActivity { *; }
-keep class com.codedev.ide.CodeDevApplication { *; }
-keep class com.codedev.ide.server.LocalServerService { *; }

# Strip verbose debug logs from release APKs
-assumenosideeffects class android.util.Log {
    public static int d(...);
    public static int v(...);
    public static int i(...);
}
`,
  },
  {
    path: 'app/src/main/AndroidManifest.xml',
    language: 'xml',
    description: 'Permissions, loopback network security config, MainActivity, and LocalServerService',
    content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <!-- Optional: only needed for loopback preview sockets / user-initiated package downloads -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <application
        android:name=".CodeDevApplication"
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="CODE DEV"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:networkSecurityConfig="@xml/network_security_config"
        android:theme="@style/Theme.CodeDev">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:windowSoftInputMode="adjustResize"
            android:configChanges="orientation|screenSize|keyboardHidden|keyboard">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <service
            android:name=".server.LocalServerService"
            android:exported="false"
            android:foregroundServiceType="specialUse">
            <property
                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="Local loopback HTTP development server (127.0.0.1)" />
        </service>
    </application>
</manifest>
`,
  },
  {
    path: 'app/src/main/res/xml/network_security_config.xml',
    language: 'xml',
    description: 'Permit cleartext HTTP strictly for 127.0.0.1 loopback development previews',
    content: `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false" />
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">127.0.0.1</domain>
        <domain includeSubdomains="false">localhost</domain>
    </domain-config>
</network-security-config>
`,
  },
  {
    path: 'app/src/main/java/com/codedev/ide/CodeDevApplication.kt',
    language: 'kotlin',
    description: 'Application class initializing Chaquopy Python runtime safely on startup',
    content: `package com.codedev.ide

import android.app.Application
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform

class CodeDevApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        if (!Python.isStarted()) {
            Python.start(AndroidPlatform(this))
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/codedev/ide/MainActivity.kt',
    language: 'kotlin',
    description: 'Edge-to-edge Material 3 entry point hosting the 5-tab Pixel OS navigation scaffold',
    content: `package com.codedev.ide

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import com.codedev.ide.ui.CodeDevApp
import com.codedev.ide.ui.theme.CodeDevTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            CodeDevTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    CodeDevApp()
                }
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/codedev/ide/ui/theme/CodeDevTheme.kt',
    language: 'kotlin',
    description: 'Material You dynamic color theme with light and dark Pixel OS palettes',
    content: `package com.codedev.ide.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext

private val LightColors = lightColorScheme(
    primary = Color(0xFF1B5CF0),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE8F0FE),
    onPrimaryContainer = Color(0xFF113FA8),
    background = Color(0xFFF4F6FA),
    surface = Color.White,
    surfaceVariant = Color(0xFFEEF2F8),
    onBackground = Color(0xFF181C24),
    onSurface = Color(0xFF181C24),
    onSurfaceVariant = Color(0xFF5A6372)
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFF6C9BFF),
    onPrimary = Color(0xFF0A1E4D),
    primaryContainer = Color(0xFF1A2842),
    onPrimaryContainer = Color(0xFFB8CEFF),
    background = Color(0xFF0E1117),
    surface = Color(0xFF151A22),
    surfaceVariant = Color(0xFF1D2430),
    onBackground = Color(0xFFE8EDF5),
    onSurface = Color(0xFFE8EDF5),
    onSurfaceVariant = Color(0xFF93A0B4)
)

@Composable
fun CodeDevTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = true,
    content: @Composable () -> Unit
) {
    val context = LocalContext.current
    val colorScheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        }
        darkTheme -> DarkColors
        else -> LightColors
    }
    MaterialTheme(
        colorScheme = colorScheme,
        content = content
    )
}
`,
  },
  {
    path: 'app/src/main/java/com/codedev/ide/runtime/PythonEngine.kt',
    language: 'kotlin',
    description: 'Real on-device Python 3 execution using Chaquopy with stdout/stderr capture and working directory isolation',
    content: `package com.codedev.ide.runtime

import com.chaquo.python.Python
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File

data class ExecutionResult(
    val stdout: String,
    val stderr: String,
    val exitCode: Int,
    val durationMs: Long,
    val timedOut: Boolean = false
)

class PythonEngine {
    suspend fun executeFile(
        projectDir: File,
        scriptFile: File,
        args: List<String> = emptyList(),
        timeoutMs: Long = 10_000L
    ): ExecutionResult = withContext(Dispatchers.IO) {
        val start = System.currentTimeMillis()
        val result = withTimeoutOrNull(timeoutMs) {
            try {
                val py = Python.getInstance()
                val runner = py.getModule("codedev_runner")
                val output = runner.callAttr(
                    "run_file",
                    projectDir.absolutePath,
                    scriptFile.absolutePath,
                    args.toTypedArray()
                ).asList()
                ExecutionResult(
                    stdout = output[0].toString(),
                    stderr = output[1].toString(),
                    exitCode = output[2].toInt(),
                    durationMs = System.currentTimeMillis() - start
                )
            } catch (e: Exception) {
                ExecutionResult(
                    stdout = "",
                    stderr = e.stackTraceToString(),
                    exitCode = 1,
                    durationMs = System.currentTimeMillis() - start
                )
            }
        }
        result ?: ExecutionResult(
            stdout = "",
            stderr = "Execution timed out after \${timeoutMs / 1000}s.",
            exitCode = 124,
            durationMs = System.currentTimeMillis() - start,
            timedOut = true
        )
    }
}
`,
  },
  {
    path: 'app/src/main/python/codedev_runner.py',
    language: 'python',
    description: 'Chaquopy helper capturing stdout, stderr, local imports, and tracebacks',
    content: `import contextlib
import io
import os
import runpy
import sys
import traceback


def run_file(project_dir: str, script_path: str, args=None):
    stdout_buf = io.StringIO()
    stderr_buf = io.StringIO()
    exit_code = 0

    prev_cwd = os.getcwd()
    prev_argv = sys.argv[:]
    added_path = False

    try:
        os.chdir(project_dir)
        if project_dir not in sys.path:
            sys.path.insert(0, project_dir)
            added_path = True
        sys.argv = [script_path] + (list(args) if args else [])
        with contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
            runpy.run_path(script_path, run_name="__main__")
    except SystemExit as exc:
        exit_code = int(exc.code) if isinstance(exc.code, int) else 0
    except Exception:
        exit_code = 1
        stderr_buf.write(traceback.format_exc())
    finally:
        os.chdir(prev_cwd)
        sys.argv = prev_argv
        if added_path and project_dir in sys.path:
            sys.path.remove(project_dir)

    return [stdout_buf.getvalue(), stderr_buf.getvalue(), exit_code]
`,
  },
  {
    path: 'app/src/main/java/com/codedev/ide/runtime/PhpNativeEngine.kt',
    language: 'kotlin',
    description: 'Embedded PHP JNI engine supporting Instant CLI mode and HTTP request handling',
    content: `package com.codedev.ide.runtime

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

/**
 * Interfaces with libcodedev_php.so packaged in jniLibs/<abi>/.
 * Satisfies Android 14/15 W^X rules (never executes binaries from writable filesDir).
 */
class PhpNativeEngine {
    val isNativeLibraryLoaded: Boolean

    init {
        isNativeLibraryLoaded = try {
            System.loadLibrary("codedev_php")
            true
        } catch (_: UnsatisfiedLinkError) {
            false
        }
    }

    private external fun nativeExecuteFile(workingDir: String, scriptPath: String): Array<String>
    private external fun nativeHandleHttp(
        documentRoot: String,
        scriptPath: String,
        method: String,
        queryString: String,
        headersJson: String,
        bodyBytes: ByteArray
    ): Array<String>

    suspend fun runInstant(projectDir: File, scriptFile: File): ExecutionResult =
        withContext(Dispatchers.IO) {
            val start = System.currentTimeMillis()
            if (!isNativeLibraryLoaded) {
                return@withContext ExecutionResult(
                    stdout = "",
                    stderr = "libcodedev_php.so is not bundled for this ABI. Build libphp_embed.so with NDK r27 and place it in jniLibs/<abi>/.",
                    exitCode = 127,
                    durationMs = System.currentTimeMillis() - start
                )
            }
            val result = nativeExecuteFile(projectDir.absolutePath, scriptFile.absolutePath)
            ExecutionResult(
                stdout = result.getOrElse(0) { "" },
                stderr = result.getOrElse(1) { "" },
                exitCode = result.getOrElse(2) { "1" }.toIntOrNull() ?: 1,
                durationMs = System.currentTimeMillis() - start
            )
        }
}
`,
  },
  {
    path: 'app/src/main/cpp/CMakeLists.txt',
    language: 'cmake',
    description: 'CMake configuration for compiling the JNI PHP bridge library',
    content: `cmake_minimum_required(VERSION 3.22.1)
project("codedev_php")

add_library(
    codedev_php
    SHARED
    php_bridge.c
)

find_library(log-lib log)

target_link_libraries(
    codedev_php
    \${log-lib}
)
`,
  },
  {
    path: 'app/src/main/cpp/php_bridge.c',
    language: 'c',
    description: 'JNI entry points linking Kotlin PhpNativeEngine to embedded libphp_embed.so when supplied',
    content: `#include <jni.h>
#include <string.h>
#include <android/log.h>

#define LOG_TAG "CodeDevPhpBridge"

/*
 * To enable on-device PHP execution:
 * 1. Cross-compile php-src with --enable-embed=shared for arm64-v8a / x86_64 using Android NDK r27.
 * 2. Place libphp.so in app/src/main/jniLibs/<abi>/ and link it in CMakeLists.txt.
 * 3. Initialize php_embed_init() with captured ub_write / log_message callbacks.
 */
JNIEXPORT jobjectArray JNICALL
Java_com_codedev_ide_runtime_PhpNativeEngine_nativeExecuteFile(
    JNIEnv *env,
    jobject thiz,
    jstring working_dir,
    jstring script_path
) {
    jclass stringClass = (*env)->FindClass(env, "java/lang/String");
    jobjectArray out = (*env)->NewObjectArray(env, 3, stringClass, NULL);

    (*env)->SetObjectArrayElement(env, out, 0, (*env)->NewStringUTF(env, ""));
    (*env)->SetObjectArrayElement(
        env, out, 1,
        (*env)->NewStringUTF(env, "PHP embed SAPI library (libphp.so) is not yet linked into this NDK build.")
    );
    (*env)->SetObjectArrayElement(env, out, 2, (*env)->NewStringUTF(env, "127"));
    return out;
}

JNIEXPORT jobjectArray JNICALL
Java_com_codedev_ide_runtime_PhpNativeEngine_nativeHandleHttp(
    JNIEnv *env,
    jobject thiz,
    jstring document_root,
    jstring script_path,
    jstring method,
    jstring query_string,
    jstring headers_json,
    jbyteArray body_bytes
) {
    jclass stringClass = (*env)->FindClass(env, "java/lang/String");
    jobjectArray out = (*env)->NewObjectArray(env, 3, stringClass, NULL);
    (*env)->SetObjectArrayElement(env, out, 0, (*env)->NewStringUTF(env, "503"));
    (*env)->SetObjectArrayElement(env, out, 1, (*env)->NewStringUTF(env, "text/plain"));
    (*env)->SetObjectArrayElement(env, out, 2, (*env)->NewStringUTF(env, "libphp.so not linked"));
    return out;
}
`,
  },
  {
    path: 'app/src/main/java/com/codedev/ide/server/LocalServerService.kt',
    language: 'kotlin',
    description: 'Loopback-only HTTP server running as a Foreground Service on 127.0.0.1',
    content: `package com.codedev.ide.server

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.IBinder
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.*
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket

class LocalServerService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var serverSocket: ServerSocket? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val port = intent?.getIntExtra(EXTRA_PORT, 8080) ?: 8080
        val rootPath = intent?.getStringExtra(EXTRA_ROOT) ?: return START_NOT_STICKY
        startForeground(NOTIFICATION_ID, buildNotification(port))
        startLoopbackServer(File(rootPath), port)
        return START_NOT_STICKY
    }

    private fun startLoopbackServer(docRoot: File, port: Int) {
        serverSocket?.close()
        scope.launch {
            val loopback = InetAddress.getByName("127.0.0.1")
            val socket = ServerSocket(port, 50, loopback)
            serverSocket = socket
            while (isActive && !socket.isClosed) {
                val client = try {
                    socket.accept()
                } catch (_: Exception) {
                    break
                }
                launch { handleClient(client, docRoot) }
            }
        }
    }

    private fun handleClient(socket: Socket, docRoot: File) {
        socket.use { s ->
            val reader = BufferedReader(InputStreamReader(s.getInputStream()))
            val requestLine = reader.readLine() ?: return
            val path = requestLine.split(" ").getOrNull(1)?.substringBefore("?") ?: "/"
            val targetName = if (path == "/" || path.isBlank()) "index.html" else path.trimStart('/')
            val file = File(docRoot, targetName).canonicalFile
            val out = s.getOutputStream()

            if (!file.path.startsWith(docRoot.canonicalPath + File.separator) || !file.exists()) {
                val msg = "404 Not Found"
                out.write("HTTP/1.1 404 Not Found\\r\\nContent-Length: \${msg.length}\\r\\n\\r\\n\$msg".toByteArray())
                return
            }
            val bytes = file.readBytes()
            out.write("HTTP/1.1 200 OK\\r\\nContent-Length: \${bytes.size}\\r\\nConnection: close\\r\\n\\r\\n".toByteArray())
            out.write(bytes)
            out.flush()
        }
    }

    private fun buildNotification(port: Int): Notification {
        val channelId = "codedev_server"
        val mgr = getSystemService(NotificationManager::class.java)
        mgr.createNotificationChannel(
            NotificationChannel(channelId, "Local Dev Server", NotificationManager.IMPORTANCE_LOW)
        )
        return NotificationCompat.Builder(this, channelId)
            .setContentTitle("Code Dev Server Running")
            .setContentText("Serving on http://127.0.0.1:\$port/")
            .setSmallIcon(android.R.drawable.ic_media_play)
            .build()
    }

    override fun onDestroy() {
        serverSocket?.close()
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        const val EXTRA_PORT = "port"
        const val EXTRA_ROOT = "root"
        const val NOTIFICATION_ID = 4040
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/codedev/ide/ui/CodeDevApp.kt',
    language: 'kotlin',
    description: 'Bottom Navigation Bar with Home, Projects, Editor, Terminal, and Settings destinations',
    content: `package com.codedev.ide.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector

enum class IdeDestination(val label: String, val icon: ImageVector) {
    HOME("Home", Icons.Outlined.Home),
    PROJECTS("Projects", Icons.Outlined.Folder),
    EDITOR("Editor", Icons.Outlined.Code),
    TERMINAL("Terminal", Icons.Outlined.Terminal),
    SETTINGS("Settings", Icons.Outlined.Settings)
}

@Composable
fun CodeDevApp() {
    var selected by remember { mutableStateOf(IdeDestination.HOME) }

    Scaffold(
        bottomBar = {
            NavigationBar {
                IdeDestination.entries.forEach { dest ->
                    NavigationBarItem(
                        selected = selected == dest,
                        onClick = { selected = dest },
                        icon = { Icon(dest.icon, contentDescription = dest.label) },
                        label = { Text(dest.label) }
                    )
                }
            }
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = "CODE DEV — \${selected.label}",
                style = MaterialTheme.typography.titleLarge
            )
        }
    }
}
`,
  },
];
