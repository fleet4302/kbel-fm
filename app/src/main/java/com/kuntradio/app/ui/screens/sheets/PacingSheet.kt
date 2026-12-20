package com.kuntradio.app.ui.screens.sheets

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.kuntradio.app.ui.design.Kf
import kotlin.math.roundToInt

private val ThumbSize = 20.dp
private val InactiveTrack = Color.White.copy(alpha = 0.16f)
private val SwitchOffTrack = Color.White.copy(alpha = 0.20f)
private val SwitchOffThumb = Color(0xFFDDDDDD)
private val ValueStyle = Kf.Type.Body15.copy(fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum")
private val HintStyle = Kf.Type.Label13.copy(fontWeight = FontWeight.Medium)

/**
 * Station pacing: the same five sliders (same ranges, whole-number steps) and the smart-chapters
 * switch as today. Every change goes out through [onChange] already clamped with [clampPacing].
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PacingSheet(
    values: PacingValues,
    accent: Color,
    onChange: (PacingValues) -> Unit,
    onDismiss: () -> Unit,
    title: String = "Station pacing"
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val emit: (PacingValues) -> Unit = { onChange(clampPacing(it)) }

    KfSheet(accent = accent, title = title, sheetState = sheetState, onDismiss = onDismiss) {
        Column(
            Modifier
                .weight(1f, fill = false)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = Kf.Space.Margin)
        ) {
            PacingSlider("Podcast minimum", "${values.minPod} min", values.minPod, MinPodRange, accent) {
                emit(values.copy(minPod = it))
            }
            PacingSlider("Podcast maximum", "${values.maxPod} min", values.maxPod, MaxPodRange, accent) {
                emit(values.copy(maxPod = it))
            }
            RowSeparator()
            PacingSlider("Minimum songs", "${values.minSongs}", values.minSongs, MinSongsRange, accent) {
                emit(values.copy(minSongs = it))
            }
            PacingSlider("Maximum songs", "${values.maxSongs}", values.maxSongs, MaxSongsRange, accent) {
                emit(values.copy(maxSongs = it))
            }
            RowSeparator()
            PacingSlider("Rewind on return", "${values.rewindSec}s", values.rewindSec, RewindRange, accent) {
                emit(values.copy(rewindSec = it))
            }

            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = RowMinHeight)
                    .toggleable(
                        value = values.smartChapters,
                        role = Role.Switch,
                        onValueChange = { emit(values.copy(smartChapters = it)) }
                    )
                    .padding(vertical = Kf.Space.x2),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text("Smart chapter breaks", style = Kf.Type.Body15, color = Kf.Ink100)
                    Text(
                        "Break at description or RSS chapters when available",
                        style = HintStyle,
                        color = Kf.Ink64
                    )
                }
                Spacer(Modifier.width(Kf.Space.x3))
                Switch(
                    checked = values.smartChapters,
                    onCheckedChange = null,
                    colors = SwitchDefaults.colors(
                        checkedTrackColor = accent,
                        checkedThumbColor = SheetColor,
                        checkedBorderColor = Color.Transparent,
                        uncheckedTrackColor = SwitchOffTrack,
                        uncheckedThumbColor = SwitchOffThumb,
                        uncheckedBorderColor = Color.Transparent
                    )
                )
            }
        }
    }
}

/** Label on the left, value at the row's right in the accent, standard round-handled slider below. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PacingSlider(
    label: String,
    valueText: String,
    value: Int,
    range: IntRange,
    accent: Color,
    onValue: (Int) -> Unit
) {
    val colors = SliderDefaults.colors(
        thumbColor = accent,
        activeTrackColor = accent,
        inactiveTrackColor = InactiveTrack
    )
    Column(
        Modifier
            .fillMaxWidth()
            .heightIn(min = RowMinHeight)
            .padding(top = Kf.Space.x2)
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                label,
                style = Kf.Type.Body15,
                color = Kf.Ink100,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
            )
            Spacer(Modifier.width(Kf.Space.x3))
            Text(
                valueText, style = ValueStyle, color = accent, maxLines = 1,
                modifier = Modifier.background(accent.copy(alpha = 0.10f), RoundedCornerShape(6.dp))
                    .padding(horizontal = 10.dp, vertical = 2.dp)
            )
        }
        Slider(
            value = value.toFloat(),
            onValueChange = { v ->
                val n = v.roundToInt()
                if (n != value) onValue(n)
            },
            valueRange = range.first.toFloat()..range.last.toFloat(),
            colors = colors,
            thumb = {
                Box(
                    Modifier
                        .size(ThumbSize)
                        .background(accent, CircleShape)
                )
            },
            track = { sliderState ->
                SliderDefaults.Track(
                    sliderState = sliderState,
                    colors = colors,
                    drawStopIndicator = null,
                    thumbTrackGapSize = 0.dp
                )
            },
            modifier = Modifier.semantics {
                contentDescription = label
                stateDescription = valueText
            }
        )
    }
}
