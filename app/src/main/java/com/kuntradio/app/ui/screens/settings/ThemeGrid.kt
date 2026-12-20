package com.kuntradio.app.ui.screens.settings

import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kuntradio.app.R
import com.kuntradio.app.data.migratedThemeId
import com.kuntradio.app.ui.design.Kf

private val TileShape = RoundedCornerShape(12.dp)
private val TileGap = 8.dp
private val BadgeSize = 24.dp

/** Bottom fade: clear at the top, ≥ 80% black from 45% down, 88% at the bottom edge (text sits there). */
private val NameFade = Brush.verticalGradient(
    0f to Color.Transparent,
    0.45f to Color.Black.copy(alpha = 0.80f),
    1f to Color.Black.copy(alpha = 0.88f)
)

/** The Settings thumbnail of each world (`theme_<id>` in drawable-nodpi). */
@DrawableRes
private fun themePicture(id: String): Int = when (id) {
    "lounge_auto" -> R.drawable.theme_lounge_auto
    "lounge_dark" -> R.drawable.theme_lounge_dark
    "lounge_light" -> R.drawable.theme_lounge_light
    "forest" -> R.drawable.theme_forest
    "coast" -> R.drawable.theme_coast
    "aurora" -> R.drawable.theme_aurora
    "christmas" -> R.drawable.theme_christmas
    "neon_city" -> R.drawable.theme_neon_city
    "reef" -> R.drawable.theme_reef
    "orbit" -> R.drawable.theme_orbit
    "night_drive" -> R.drawable.theme_night_drive
    else -> R.drawable.theme_lounge_auto
}

/**
 * Three across, compact picture tiles laid out as plain rows (no lazy grid: this sits inside the
 * screen's vertical scroll). Tapping a tile applies the theme immediately.
 */
@Composable
internal fun ThemeGrid(selectedTheme: String, accent: Color, onSelectTheme: (String) -> Unit) {
    val current = migratedThemeId(selectedTheme)
    val index = ThemeTiles.indexOfFirst { it.id == current }.coerceAtLeast(0)
    val active = ThemeTiles[index]
    val step: (Int) -> Unit = { delta ->
        onSelectTheme(ThemeTiles[(index + delta + ThemeTiles.size) % ThemeTiles.size].id)
    }
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = Kf.Space.Margin)
            .padding(bottom = TileGap)
            .clip(TileShape)
            .background(Brush.horizontalGradient(listOf(accent.copy(alpha = 0.13f), Kf.Ink100.copy(alpha = 0.035f))))
            .border(1.dp, accent.copy(alpha = 0.22f), TileShape),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f).padding(horizontal = 14.dp, vertical = 10.dp)) {
            Text(
                "WORLD  ${(index + 1).toString().padStart(2, '0')} / ${ThemeTiles.size.toString().padStart(2, '0')}",
                style = Kf.Type.Caption12.copy(letterSpacing = 1.sp), color = accent
            )
            Text(active.fullName, style = Kf.Type.Title21, color = Kf.Ink100)
        }
        IconButton(onClick = { step(-1) }) {
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "Previous world", tint = Kf.Ink100)
        }
        IconButton(onClick = { step(1) }) {
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, "Next world", tint = Kf.Ink100)
        }
    }
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = Kf.Space.Margin)
            .selectableGroup(),
        verticalArrangement = Arrangement.spacedBy(TileGap)
    ) {
        ThemeTiles.chunked(ThemeColumns).forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(TileGap)) {
                row.forEach { tile ->
                    ThemeTileView(
                        tile = tile,
                        selected = tile.id == current,
                        accent = accent,
                        onClick = { onSelectTheme(tile.id) },
                        modifier = Modifier.weight(1f)
                    )
                }
                // Keep tile width constant if a row is ever short.
                repeat(ThemeColumns - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
private fun ThemeTileView(tile: ThemeTile, selected: Boolean, accent: Color, onClick: () -> Unit, modifier: Modifier) {
    Box(
        modifier
            .heightIn(min = 100.dp)
            .clip(TileShape)
            .background(Color.Black)
            .selectable(selected = selected, role = Role.RadioButton, onClick = onClick)
            // One spoken name: the short name on the tile is cleared, the full name is read.
            .clearAndSetSemantics { contentDescription = "${tile.fullName} theme" }
    ) {
        Image(
            painter = painterResource(themePicture(tile.id)),
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.matchParentSize()
        )
        Box(
            Modifier
                .align(Alignment.BottomStart)
                .fillMaxWidth()
                .background(NameFade)
                .padding(start = Kf.Space.x2, end = Kf.Space.x2, top = Kf.Space.x5, bottom = Kf.Space.x2)
        ) {
            Text(tile.name, style = Kf.Type.Caption12, color = if (selected) accent else Kf.Ink100, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (!selected) {
            Box(Modifier.matchParentSize().border(1.dp, Kf.Ink100.copy(alpha = 0.12f), TileShape))
        }
        if (selected) {
            Box(
                Modifier
                    .align(Alignment.TopEnd)
                    .padding(6.dp)
                    .size(BadgeSize)
                    .clip(CircleShape)
                    .background(accent),
                contentAlignment = Alignment.Center
            ) {
                Icon(Icons.Rounded.Check, contentDescription = null, tint = SettingsBackground, modifier = Modifier.size(16.dp))
            }
            // Outline drawn last so it sits over the picture edge.
            Box(Modifier.matchParentSize().border(2.dp, accent, TileShape))
        }
    }
}
