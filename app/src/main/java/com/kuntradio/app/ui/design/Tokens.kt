package com.kuntradio.app.ui.design

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kuntradio.app.ui.theme.PlusJakartaSans
import kotlin.math.pow

/** Design tokens for the radio UI: ink, accents, type scale and spacing. */
object Kf {
    val Ink100 = Color.White
    val Ink64 = Color.White.copy(alpha = 0.64f)
    val Ink40 = Color.White.copy(alpha = 0.40f)

    /** Red is reserved for the ON AIR dot and destructive actions. */
    val OnAirRed = Color(0xFFE5432F)

    private val DefaultAccent = Color(0xFFF2A93B)

    private val accents = mapOf(
        "forest" to Color(0xFF6FCF6A),
        "christmas" to Color(0xFFD9B44A),
        "desert" to Color(0xFFD9B27A),
        "coast" to Color(0xFF4FB3E8),
        "aurora" to Color(0xFF3DDBB4),
        "rooftop" to DefaultAccent,
        "lounge" to Color(0xFFD9A15F),
        "heaven" to Color(0xFFF3D98B),
        "hell" to Color(0xFFFF9F1C)
    )

    /** One accent per theme id; unknown ids get the rooftop amber. */
    fun accentFor(themeId: String): Color = accents[themeId] ?: DefaultAccent

    object Type {
        val Display34 = TextStyle(
            fontFamily = PlusJakartaSans, fontWeight = FontWeight.ExtraBold,
            fontSize = 34.sp, lineHeight = 40.sp, letterSpacing = (-0.5).sp,
            fontFeatureSettings = "tnum"
        )
        val Title24 = TextStyle(
            fontFamily = PlusJakartaSans, fontWeight = FontWeight.ExtraBold,
            fontSize = 24.sp, lineHeight = 30.sp, letterSpacing = (-0.3).sp
        )
        val Title21 = TextStyle(
            fontFamily = PlusJakartaSans, fontWeight = FontWeight.ExtraBold,
            fontSize = 21.sp, lineHeight = 27.sp, letterSpacing = (-0.2).sp
        )
        val Body15 = TextStyle(
            fontFamily = PlusJakartaSans, fontWeight = FontWeight.Medium,
            fontSize = 15.sp, lineHeight = 22.sp
        )
        val Label13 = TextStyle(
            fontFamily = PlusJakartaSans, fontWeight = FontWeight.SemiBold,
            fontSize = 13.sp, lineHeight = 18.sp, letterSpacing = 0.2.sp,
            fontFeatureSettings = "tnum"
        )
        val Caption12 = TextStyle(
            fontFamily = PlusJakartaSans, fontWeight = FontWeight.SemiBold,
            fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 0.3.sp,
            fontFeatureSettings = "tnum"
        )
    }

    object Space {
        val x1 = 4.dp
        val x2 = 8.dp
        val x3 = 12.dp
        val x4 = 16.dp
        val x5 = 20.dp
        val x6 = 24.dp
        val Margin = 20.dp
        val Tap = 48.dp
    }
}

private fun channel(c: Float): Double {
    val v = c.toDouble()
    return if (v <= 0.03928) v / 12.92 else ((v + 0.055) / 1.055).pow(2.4)
}

private fun luminance(c: Color): Double =
    0.2126 * channel(c.red) + 0.7152 * channel(c.green) + 0.0722 * channel(c.blue)

/** WCAG 2.x contrast ratio between two opaque colours (1.0 to 21.0). */
internal fun contrastRatio(a: Color, b: Color): Double {
    val la = luminance(a)
    val lb = luminance(b)
    return (maxOf(la, lb) + 0.05) / (minOf(la, lb) + 0.05)
}

/** HSV hue of a colour in degrees, 0 until 360 (0 for greys). */
internal fun hueDegrees(c: Color): Float {
    val max = maxOf(c.red, c.green, c.blue)
    val min = minOf(c.red, c.green, c.blue)
    val d = max - min
    if (d == 0f) return 0f
    val h = when (max) {
        c.red -> ((c.green - c.blue) / d).let { if (it < 0f) it + 6f else it }
        c.green -> (c.blue - c.red) / d + 2f
        else -> (c.red - c.green) / d + 4f
    }
    return h * 60f
}
