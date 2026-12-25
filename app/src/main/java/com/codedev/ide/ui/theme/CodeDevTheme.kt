package com.codedev.ide.ui.theme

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
    primaryContainer = Color(0xFFE6EEFC),
    onPrimaryContainer = Color(0xFF0F3CA3),
    background = Color(0xFFF6F8FC),
    surface = Color.White,
    surfaceVariant = Color(0xFFEDF1F8),
    onBackground = Color(0xFF141820),
    onSurface = Color(0xFF141820),
    onSurfaceVariant = Color(0xFF5D6675)
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFF7AA6FF),
    onPrimary = Color(0xFF0A1E4D),
    primaryContainer = Color(0xFF1B2A44),
    onPrimaryContainer = Color(0xFFC6D8FF),
    background = Color(0xFF0C0F14),
    surface = Color(0xFF141921),
    surfaceVariant = Color(0xFF1C232F),
    onBackground = Color(0xFFEEF2F8),
    onSurface = Color(0xFFEEF2F8),
    onSurfaceVariant = Color(0xFF93A0B5)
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
