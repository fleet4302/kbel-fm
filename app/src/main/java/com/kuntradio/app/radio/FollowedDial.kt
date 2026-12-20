package com.kuntradio.app.radio

/**
 * Room retains old shows for resume. Until the library loads, only resume the current
 * broadcast. A successful empty load means no show is eligible, even the current one.
 */
internal fun <T> followedDial(
    saved: List<T>,
    current: T,
    followed: Set<String>?,
    showId: (T) -> String
): List<T> {
    if (followed == null) return listOf(current)
    return saved.filter { showId(it) in followed }.ifEmpty {
        listOf(current).filter { showId(it) in followed }
    }
}
