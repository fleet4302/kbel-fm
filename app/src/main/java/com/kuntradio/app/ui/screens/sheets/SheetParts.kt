package com.kuntradio.app.ui.screens.sheets

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SheetState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.kuntradio.app.ui.design.Kf
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** Sheet surface: v2's opaque settings surface #0D0F13. */
internal val SheetColor = Color(0xFF0D0F13)
internal val RowDivider = Color.White.copy(alpha = 0.08f)
internal val RowMinHeight = 56.dp
internal val ArtPlaceholder = Color(0xFF15171C)
private val CheckSize = 24.dp

/** Index of the item whose key is [currentKey], or 0, so a sheet opens scrolled to the current row. */
internal fun <T> initialListIndex(items: List<T>, currentKey: String?, key: (T) -> String): Int {
    if (currentKey == null) return 0
    return items.indexOfFirst { key(it) == currentKey }.coerceAtLeast(0)
}

/**
 * Lets one pick through per sheet: a second tap while the sheet is hiding must not tune twice.
 * Plain field (not state): it only gates callbacks and never needs to recompose anything.
 */
internal class PickLatch {
    private var picked = false
    fun pick(block: () -> Unit) {
        if (picked) return
        picked = true
        block()
    }
}

/** Picks once ([latch]), then hides the sheet and tells the caller to remove it. */
@OptIn(ExperimentalMaterial3Api::class)
internal fun pickThenHide(latch: PickLatch, scope: CoroutineScope, sheetState: SheetState, onDismiss: () -> Unit, pick: () -> Unit) =
    latch.pick {
        pick()
        hideThen(scope, sheetState, onDismiss)
    }

/** Hides the sheet with its own animation, then tells the caller to remove it. */
@OptIn(ExperimentalMaterial3Api::class)
internal fun hideThen(scope: CoroutineScope, sheetState: SheetState, onDismiss: () -> Unit) {
    scope.launch { sheetState.hide() }.invokeOnCompletion { if (!sheetState.isVisible) onDismiss() }
}

/** The restyled Material 3 modal sheet shared by the episode, playlist and pacing sheets. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun KfSheet(
    title: String,
    sheetState: SheetState,
    onDismiss: () -> Unit,
    content: @Composable ColumnScope.() -> Unit
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = SheetColor,
        contentColor = Kf.Ink100,
        dragHandle = { BottomSheetDefaults.DragHandle(color = Kf.Ink40) }
    ) {
        Text(
            text = title,
            style = Kf.Type.Title21,
            color = Kf.Ink100,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(start = Kf.Space.Margin, end = Kf.Space.Margin, bottom = Kf.Space.x2)
        )
        content()
        Spacer(Modifier.height(Kf.Space.x4))
    }
}

/**
 * One choice row: at least 56 dp, full-width tap target, selected semantics, and an accent check on
 * the current item (space for the check is always kept so text never reflows).
 */
@Composable
internal fun ChoiceRow(
    selected: Boolean,
    accent: Color,
    onClick: () -> Unit,
    leading: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = RowMinHeight)
            .selectable(selected = selected, role = Role.RadioButton, onClick = onClick)
            .padding(horizontal = Kf.Space.Margin, vertical = Kf.Space.x2),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (leading != null) {
            leading()
            Spacer(Modifier.width(Kf.Space.x3))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) { content() }
        Spacer(Modifier.width(Kf.Space.x3))
        Box(Modifier.size(CheckSize), contentAlignment = Alignment.Center) {
            if (selected) Icon(Icons.Rounded.Check, contentDescription = null, tint = accent, modifier = Modifier.size(CheckSize))
        }
    }
}

@Composable
internal fun RowSeparator() {
    HorizontalDivider(thickness = 1.dp, color = RowDivider, modifier = Modifier.padding(start = Kf.Space.Margin))
}

/** Plain centred message row for loading and empty lists. */
@Composable
internal fun SheetMessage(text: String, accent: Color, loading: Boolean = false) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = RowMinHeight)
            .padding(horizontal = Kf.Space.Margin, vertical = Kf.Space.x2),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (loading) {
            CircularProgressIndicator(color = accent, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(Kf.Space.x3))
        }
        Text(text, style = Kf.Type.Body15, color = Kf.Ink64)
    }
}
