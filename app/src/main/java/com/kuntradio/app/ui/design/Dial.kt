package com.kuntradio.app.ui.design

import kotlin.math.abs
import kotlin.math.roundToInt

data class DialStation(val index: Int, val frequency: Float)

private val frequencyPattern = Regex("""\d+(?:\.\d+)?""")

/** Reads the number out of a label like "88.5 FM"; null when there is none. */
fun parseFrequency(label: String): Float? =
    frequencyPattern.find(label)?.value?.toFloatOrNull()

/** Stations in dial (frequency) order; labels without a frequency are dropped. */
fun dialStations(labels: List<String>): List<DialStation> =
    labels.mapIndexedNotNull { i, label -> parseFrequency(label)?.let { DialStation(i, it) } }
        .sortedBy { it.frequency }

/**
 * The station closest to [frequency]. On a tie (equal distance, including two stations on one
 * frequency) the station [preferIndex] wins when it is among the tied; otherwise the lower
 * frequency, then the first in [stations] order.
 */
fun nearestStation(stations: List<DialStation>, frequency: Float, preferIndex: Int? = null): DialStation? =
    stations.minWithOrNull(
        compareBy<DialStation> { abs(it.frequency.toDouble() - frequency.toDouble()) }
            .thenBy { if (preferIndex != null && it.index == preferIndex) 0 else 1 }
            .thenBy { it.frequency }
    )

/** Frequency rounded to the nearest odd tenth (FM channel spacing), one decimal, e.g. "88.5". */
fun stepReadout(frequency: Float): String {
    var tenths = (frequency.toDouble() * 10.0).roundToInt()
    if (tenths % 2 == 0) tenths += 1
    return "${tenths / 10}.${tenths % 10}"
}

