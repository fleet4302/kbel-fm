package com.kuntradio.app.ui.design

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.remember

/*
 * The only things that animate on their own (spec, Visual system): the ON AIR dot and the dial glow
 * (the level needles have their own). Each screen holds one of each and reads the value in a draw /
 * layer lambda, so a frame redraws without recomposing or allocating.
 */

private const val PulseLow = 0.45f
private val PulseHalf = tween<Float>(800, easing = FastOutSlowInEasing)   // 1 -> 0.45 -> 1 in 1.6 s
private val GlowRise = tween<Float>(300, easing = LinearOutSlowInEasing)
private val GlowFall = tween<Float>(200, easing = FastOutSlowInEasing)

/**
 * The ON AIR dot's alpha: pulses 1 -> 0.45 -> 1 every 1.6 s while [active] (on air and not paused);
 * a steady 1 otherwise, and always with system animations off.
 */
@Composable
fun rememberOnAirPulse(active: Boolean, animationsOn: Boolean): State<Float> {
    val alpha = remember { Animatable(1f) }
    LaunchedEffect(active, animationsOn) {
        if (!active || !animationsOn) {
            alpha.snapTo(1f)
            return@LaunchedEffect
        }
        while (true) {
            alpha.animateTo(PulseLow, PulseHalf)
            alpha.animateTo(1f, PulseHalf)
        }
    }
    return alpha.asState()
}

/**
 * The dial lamp's glow level 0..1: rises over 300 ms when [lit] turns true (sign-on), dims when it
 * turns false. Starts at its target (opening the player on air shows it lit); cuts with animations off.
 */
@Composable
fun rememberDialGlow(lit: Boolean, animationsOn: Boolean): State<Float> {
    val level = remember { Animatable(if (lit) 1f else 0f) }
    LaunchedEffect(lit, animationsOn) {
        val target = if (lit) 1f else 0f
        if (!animationsOn) level.snapTo(target) else level.animateTo(target, if (lit) GlowRise else GlowFall)
    }
    return level.asState()
}
