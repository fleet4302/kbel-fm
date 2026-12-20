package com.kuntradio.app.ui.screens.settings

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextFieldColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kuntradio.app.ui.design.Kf
import com.kuntradio.app.ui.screens.sheets.RowDivider
import com.kuntradio.app.ui.screens.sheets.RowMinHeight
import com.kuntradio.app.ui.screens.sheets.SheetColor

/** Settings screen surface: the same opaque #0D0F13 the sheets use. */
internal val SettingsBackground = SheetColor

/** Upper-case section title (THEME, RADIO, ACCOUNT), as in the v2 mock. */
@Composable
internal fun SectionTitle(text: String) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = Kf.Space.Margin)
            .padding(top = Kf.Space.x5, bottom = Kf.Space.x2),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = text.uppercase(),
            style = Kf.Type.Caption12.copy(letterSpacing = 1.6.sp),
            color = Kf.Ink64,
            modifier = Modifier.semantics { heading() }
        )
        Spacer(Modifier.width(Kf.Space.x3))
        HorizontalDivider(Modifier.weight(1f), color = RowDivider)
    }
}

/** Label (15 sp, Ink100) over an optional one-line helper (13 sp, Ink64). */
@Composable
internal fun ColumnScope.RowTexts(label: String, helper: String?, helperColor: Color = Kf.Ink64, helperLines: Int = 2) {
    Text(label, style = Kf.Type.Body15, color = Kf.Ink100, maxLines = 2, overflow = TextOverflow.Ellipsis)
    if (!helper.isNullOrBlank()) {
        Text(helper, style = Kf.Type.Label13, color = helperColor, maxLines = helperLines, overflow = TextOverflow.Ellipsis)
    }
}

/** A switch row: the whole ≥56 dp row toggles (Role.Switch, merged semantics); accent checked track. */
@Composable
internal fun SwitchRow(
    label: String,
    helper: String,
    checked: Boolean,
    accent: Color,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = RowMinHeight)
            .background(if (checked) accent.copy(alpha = 0.045f) else Color.Transparent)
            .toggleable(value = checked, role = Role.Switch, onValueChange = onCheckedChange)
            .padding(horizontal = Kf.Space.Margin, vertical = Kf.Space.x2),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) { RowTexts(label, helper) }
        Spacer(Modifier.width(Kf.Space.x3))
        Switch(
            checked = checked,
            onCheckedChange = null,
            colors = SwitchDefaults.colors(
                checkedTrackColor = accent,
                checkedThumbColor = SettingsBackground,
                checkedBorderColor = accent,
                uncheckedTrackColor = Kf.Ink100.copy(alpha = 0.20f),
                uncheckedThumbColor = Kf.Ink100.copy(alpha = 0.86f),
                uncheckedBorderColor = Color.Transparent
            )
        )
    }
}

/** A plain ≥56 dp row with optional leading content, texts and trailing content (not itself clickable). */
@Composable
internal fun InfoRow(
    modifier: Modifier = Modifier,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable RowScope.() -> Unit)? = null,
    texts: @Composable ColumnScope.() -> Unit
) {
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = RowMinHeight)
            .padding(horizontal = Kf.Space.Margin, vertical = Kf.Space.x2),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (leading != null) {
            leading()
            Spacer(Modifier.width(Kf.Space.x3))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) { texts() }
        if (trailing != null) {
            Spacer(Modifier.width(Kf.Space.x2))
            trailing()
        }
    }
}

/** A text action at the end of a row (≥48 dp tall), e.g. "Sign out", "Check for update". */
@Composable
internal fun RowAction(text: String, color: Color, enabled: Boolean = true, onClick: () -> Unit) {
    TextButton(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.heightIn(min = Kf.Space.Tap),
        shape = RoundedCornerShape(10.dp)
    ) {
        Text(text, style = Kf.Type.Label13, color = if (enabled) color else Kf.Ink40)
    }
}

/** A whole-row button (≥56 dp): optional leading icon, label and helper. */
@Composable
internal fun ActionRow(
    label: String,
    helper: String? = null,
    labelColor: Color = Kf.Ink100,
    enabled: Boolean = true,
    leading: (@Composable () -> Unit)? = null,
    onClick: () -> Unit
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = RowMinHeight)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = Kf.Space.Margin, vertical = Kf.Space.x2),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (leading != null) {
            leading()
            Spacer(Modifier.width(Kf.Space.x3))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(label, style = Kf.Type.Body15, color = if (enabled) labelColor else Kf.Ink40)
            if (!helper.isNullOrBlank()) {
                Text(helper, style = Kf.Type.Label13, color = Kf.Ink64, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/** A row that opens/closes a block below it: label, optional value, chevron that turns. */
@Composable
internal fun ExpandRow(
    label: String,
    expanded: Boolean,
    onToggle: () -> Unit,
    value: String? = null,
    labelColor: Color = Kf.Ink100,
    animate: Boolean = true
) {
    val turn by animateFloatAsState(
        targetValue = if (expanded) 180f else 0f,
        animationSpec = if (animate) tween(if (expanded) 240 else 160) else tween(0),
        label = "chevron"
    )
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = RowMinHeight)
            .clickable(role = Role.Button, onClickLabel = if (expanded) "Collapse" else "Expand", onClick = onToggle)
            .semantics { stateDescription = if (expanded) "Expanded" else "Collapsed" }
            .padding(horizontal = Kf.Space.Margin, vertical = Kf.Space.x2),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, style = Kf.Type.Body15, color = labelColor, modifier = Modifier.weight(1f))
        if (!value.isNullOrBlank()) {
            Spacer(Modifier.width(Kf.Space.x2))
            Text(
                value,
                style = Kf.Type.Label13,
                color = Kf.Ink64,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false)
            )
        }
        Spacer(Modifier.width(Kf.Space.x2))
        Box(Modifier.size(24.dp), contentAlignment = Alignment.Center) {
            Icon(Icons.Rounded.ExpandMore, contentDescription = null, tint = Kf.Ink64, modifier = Modifier.rotate(turn))
        }
    }
}

/** A value with a copy button; tapping the row or the button copies (as before). */
@Composable
internal fun CopyRow(label: String, value: String, accent: Color, onCopy: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = RowMinHeight)
            .clickable(onClickLabel = "Copy $label", onClick = onCopy)
            .padding(start = Kf.Space.Margin, end = Kf.Space.x2, top = Kf.Space.x2, bottom = Kf.Space.x2),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(label, style = Kf.Type.Caption12, color = Kf.Ink64)
            Text(value, style = Kf.Type.Label13, color = Kf.Ink100, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        IconButton(onClick = onCopy, modifier = Modifier.size(Kf.Space.Tap)) {
            Icon(Icons.Rounded.ContentCopy, contentDescription = "Copy $label", tint = accent, modifier = Modifier.size(20.dp))
        }
    }
}

@Composable
internal fun settingsTextFieldColors(accent: Color): TextFieldColors = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = accent,
    unfocusedBorderColor = Kf.Ink100.copy(alpha = 0.22f),
    focusedContainerColor = accent.copy(alpha = 0.05f),
    unfocusedContainerColor = Kf.Ink100.copy(alpha = 0.04f),
    focusedTextColor = Kf.Ink100,
    unfocusedTextColor = Kf.Ink100,
    focusedLabelColor = accent,
    unfocusedLabelColor = Kf.Ink64,
    cursorColor = accent
)
