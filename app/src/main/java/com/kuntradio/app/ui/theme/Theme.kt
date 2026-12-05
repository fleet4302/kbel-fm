package com.kuntradio.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.kuntradio.app.R

val PlusJakartaSans = FontFamily(
    Font(R.font.plus_jakarta_regular, FontWeight.Normal),
    Font(R.font.plus_jakarta_medium, FontWeight.Medium),
    Font(R.font.plus_jakarta_semibold, FontWeight.SemiBold),
    Font(R.font.plus_jakarta_bold, FontWeight.Bold),
    Font(R.font.plus_jakarta_extrabold, FontWeight.ExtraBold)
)

object RadioTokens {
    // 70s Earthy PNW Forest & Warm Smoke Surfaces
    val ChassisObsidian = Color(0xFF090D0A)
    val DeckCharcoal = Color(0xFF111713)
    val PanelWalnut = Color(0xFF18201B)
    val PanelElevated = Color(0xFF212C25)
    val HairlineBrass = Color(0xFF2D3A31)

    // Warm 70s Golden-Hour Amber & Forest Emerald Accents
    val NixieAmber = Color(0xFFE8A438)
    val TubeAmberBright = Color(0xFFF4C152)
    val AmberDim = Color(0xFF3A2A12)
    val OnAirCrimson = Color(0xFFEF4444)
    val OnAirCrimsonDim = Color(0xFF3A1616)
    val PhosphorMint = Color(0xFF4ADE80)
    val PhosphorMintDim = Color(0xFF133321)

    // Warm Cream & Soft Sage Typography Inks
    val CreamInk = Color(0xFFF5F2EB)
    val ParchmentMuted = Color(0xFFAAB5AC)
    val DimSteel = Color(0xFF7B877E)
}

private val KuntRadioColorScheme = darkColorScheme(
    primary = RadioTokens.NixieAmber,
    onPrimary = RadioTokens.ChassisObsidian,
    primaryContainer = RadioTokens.AmberDim,
    onPrimaryContainer = RadioTokens.TubeAmberBright,
    secondary = RadioTokens.PhosphorMint,
    onSecondary = RadioTokens.ChassisObsidian,
    secondaryContainer = RadioTokens.PhosphorMintDim,
    onSecondaryContainer = RadioTokens.PhosphorMint,
    tertiary = RadioTokens.OnAirCrimson,
    onTertiary = RadioTokens.CreamInk,
    background = RadioTokens.ChassisObsidian,
    onBackground = RadioTokens.CreamInk,
    surface = RadioTokens.DeckCharcoal,
    onSurface = RadioTokens.CreamInk,
    surfaceVariant = RadioTokens.PanelWalnut,
    onSurfaceVariant = RadioTokens.ParchmentMuted,
    outline = RadioTokens.HairlineBrass,
    error = RadioTokens.OnAirCrimson,
    onError = RadioTokens.CreamInk
)

val RadioTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = PlusJakartaSans,
        fontWeight = FontWeight.ExtraBold,
        fontSize = 28.sp,
        lineHeight = 34.sp,
        letterSpacing = (-0.5).sp
    ),
    headlineSmall = TextStyle(
        fontFamily = PlusJakartaSans,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.3).sp
    ),
    titleMedium = TextStyle(
        fontFamily = PlusJakartaSans,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = PlusJakartaSans,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp
    ),
    labelMedium = TextStyle(
        fontFamily = PlusJakartaSans,
        fontWeight = FontWeight.SemiBold,
        fontSize = 13.sp,
        lineHeight = 16.sp
    ),
    labelSmall = TextStyle(
        fontFamily = PlusJakartaSans,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp
    )
)

@Composable
fun KuntRadioTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = KuntRadioColorScheme,
        typography = RadioTypography,
        content = content
    )
}
