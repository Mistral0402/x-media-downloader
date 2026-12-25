package com.mistral0402.xmediadownloader

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.os.Build
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

data class GifQualityPreset(
    val maxWidth: Int,
    val fps: Int,
    val compressLevel: Int = 0
)

object AndroidGifConverter {

    fun convertMp4ToGif(
        mp4File: File,
        gifFile: File,
        preset: GifQualityPreset,
        onProgress: (Int) -> Unit = {}
    ) {
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(mp4File.absolutePath)
            val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 1000L
            val srcW = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 480
            val srcH = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 480
            val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0

            val displayW = if (rotation == 90 || rotation == 270) srcH else srcW
            val displayH = if (rotation == 90 || rotation == 270) srcW else srcH

            val c = preset.compressLevel.coerceIn(0, 100)
            val maxColors: Int
            val ditherStrength: Float
            val diffTol: Int
            val widthScale: Float
            val fpsCap: Int

            when {
                c == 0 -> {
                    maxColors = 255; ditherStrength = 5.0f; diffTol = 0; widthScale = 1.0f; fpsCap = 0
                }
                c <= 35 -> {
                    val t = c / 35.0f
                    maxColors = (255 - t * 63f).roundToInt()
                    ditherStrength = 5.0f - t * 1.5f
                    diffTol = (3 + t * 8f).roundToInt()
                    widthScale = 1.0f
                    fpsCap = if (c >= 25) 24 else 0
                }
                c <= 70 -> {
                    val t = (c - 35) / 35.0f
                    maxColors = (192 - t * 64f).roundToInt()
                    ditherStrength = 3.0f - t * 1.0f
                    diffTol = (11 + t * 8f).roundToInt()
                    widthScale = 1.0f - t * 0.35f
                    fpsCap = (20 - t * 5f).roundToInt()
                }
                else -> {
                    val t = (c - 70) / 30.0f
                    maxColors = (128 - t * 64f).roundToInt()
                    ditherStrength = max(0f, 2.0f - t * 2.0f)
                    diffTol = (19 + t * 8f).roundToInt()
                    widthScale = 0.65f - t * 0.30f
                    fpsCap = (15 - t * 6f).roundToInt()
                }
            }

            var targetMaxW = if (preset.maxWidth > 0) preset.maxWidth else displayW
            if (widthScale < 1.0f) {
                targetMaxW = max(180, (targetMaxW * widthScale).roundToInt())
            }
            val scale = if (displayW > targetMaxW) targetMaxW.toFloat() / displayW.toFloat() else 1f
            val outW = max(16, (displayW * scale).roundToInt())
            val outH = max(16, (displayH * scale).roundToInt())

            val effectiveDurationMs = min(durationMs, 15_000L)
            var fps = if (effectiveDurationMs > 10_000L) min(preset.fps, 20) else preset.fps
            if (fpsCap > 0) fps = min(fps, fpsCap)
            val frameCount = max(1, min(300, ((effectiveDurationMs / 1000.0) * fps).roundToInt()))

            BufferedOutputStream(FileOutputStream(gifFile), 64 * 1024).use { bos ->
                val encoder = AnimatedGifEncoder(
                    out = bos,
                    width = outW,
                    height = outH,
                    loopCount = 0,
                    ditherStrength = ditherStrength,
                    maxPaletteColors = maxColors,
                    diffTolerance = diffTol
                )

                // Pass 1: Fast color histogram sampling across up to 12 frames (uses ~160KB RAM)
                val sampleCount = min(frameCount, 12)
                val sampleW = min(outW, 360)
                val sampleH = max(16, (outH * (sampleW.toFloat() / outW.toFloat())).roundToInt())
                val samplePixels = IntArray(sampleW * sampleH)
                for (s in 0 until sampleCount) {
                    val timeUs = if (sampleCount == 1) 0L else (s * effectiveDurationMs * 1000L) / sampleCount
                    val bmp = extractScaledFrame(retriever, timeUs, sampleW, sampleH) ?: continue
                    bmp.getPixels(samplePixels, 0, sampleW, 0, 0, sampleW, sampleH)
                    bmp.recycle()
                    encoder.collectPixels(samplePixels, stride = 2)
                    onProgress(((s + 1) * 20) / sampleCount)
                }

                encoder.preparePalette()
                encoder.start()

                // Pass 2: Midpoint-aligned streaming encode with cumulative centisecond rounding (exact 30fps timing)
                val pixels = IntArray(outW * outH)
                for (i in 0 until frameCount) {
                    val timeUs = if (frameCount == 1) 0L else (((i + 0.5) / frameCount) * effectiveDurationMs * 1000.0).toLong()
                    val bmp = extractScaledFrame(retriever, timeUs, outW, outH) ?: continue
                    bmp.getPixels(pixels, 0, outW, 0, 0, outW, outH)
                    bmp.recycle()
                    val csStart = ((i.toDouble() / fps) * 100.0).roundToInt()
                    val csEnd = (((i + 1).toDouble() / fps) * 100.0).roundToInt()
                    val frameDelayCs = max(2, csEnd - csStart)
                    encoder.addFrame(pixels, frameDelayCs)
                    onProgress(20 + (((i + 1) * 80) / frameCount))
                }

                encoder.finish()
            }
        } finally {
            try {
                retriever.release()
            } catch (_: Exception) {
            }
        }
    }

    private fun extractScaledFrame(
        retriever: MediaMetadataRetriever,
        timeUs: Long,
        targetW: Int,
        targetH: Int
    ): Bitmap? {
        val raw = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            retriever.getScaledFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST, targetW, targetH)
                ?: retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        } else {
            retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST)
                ?: retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        } ?: return null

        return if (raw.width != targetW || raw.height != targetH) {
            Bitmap.createScaledBitmap(raw, targetW, targetH, true).also {
                if (it !== raw) raw.recycle()
            }
        } else {
            raw
        }
    }
}
