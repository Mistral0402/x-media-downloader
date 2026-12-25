package com.mistral0402.xmediadownloader

import java.io.ByteArrayOutputStream
import java.io.OutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * Studio-quality pure-Kotlin GIF89a animated GIF encoder (zero native/JNI dependencies).
 *
 * Quality pipeline (matches FFmpeg palettegen + paletteuse=dither=bayer:bayer_scale=3):
 *   1. Exact 8-bit averaged RGB555 histogram collected across video frames.
 *   2. Perceptually weighted Median-Cut quantization -> 255 custom colors tailored
 *      to the video (+ index 255 reserved for inter-frame diff transparency).
 *   3. 32 KB perceptual RGB555 -> palette LUT for O(1) pixel mapping.
 *   4. Subtle 4x4 Bayer ordered dithering (smooth gradients, zero inter-frame flicker).
 *   5. Inter-frame diff transparency + tight dirty-rectangle cropping + fast hash-table LZW.
 */
class AnimatedGifEncoder(
    private val out: OutputStream,
    private val width: Int,
    private val height: Int,
    private val loopCount: Int = 0,
    private val ditherStrength: Float = 6.0f
) {
    private val histCounts = IntArray(32768)
    private val histR = LongArray(32768)
    private val histG = LongArray(32768)
    private val histB = LongArray(32768)
    private var hasCollectedHistogram = false

    private var palette = ByteArray(256 * 3)
    private var colorCount = 255
    private var lut = ByteArray(32768)
    private var paletteBuilt = false
    private var started = false
    private var prevIndices: ByteArray? = null

    /**
     * Pass 1: Feed representative frames (at any resolution) to build an exact
     * per-video 255-color adaptive palette before calling [start] / [addFrame].
     */
    fun collectPixels(argbPixels: IntArray, stride: Int = 1) {
        val step = max(1, stride)
        var i = 0
        while (i < argbPixels.size) {
            val px = argbPixels[i]
            val r = (px ushr 16) and 0xFF
            val g = (px ushr 8) and 0xFF
            val b = px and 0xFF
            val key = ((r ushr 3) shl 10) or ((g ushr 3) shl 5) or (b ushr 3)
            histCounts[key]++
            histR[key] += r.toLong()
            histG[key] += g.toLong()
            histB[key] += b.toLong()
            i += step
        }
        hasCollectedHistogram = true
    }

    /**
     * Finalize the adaptive palette and perceptual LUT from collected histogram samples.
     */
    fun preparePalette() {
        if (paletteBuilt) return
        if (hasCollectedHistogram) {
            buildMedianCutPalette()
        } else {
            buildFallbackPalette()
        }
        buildLut()
        paletteBuilt = true
    }

    fun start() {
        if (started) return
        if (!paletteBuilt) preparePalette()
        started = true

        // Header: GIF89a
        out.write(byteArrayOf('G'.code.toByte(), 'I'.code.toByte(), 'F'.code.toByte(), '8'.code.toByte(), '9'.code.toByte(), 'a'.code.toByte()))
        writeShort(out, width)
        writeShort(out, height)
        out.write(0xF7) // Global Color Table (256 entries)
        out.write(0x00)
        out.write(0x00)
        out.write(palette)

        // NETSCAPE 2.0 Application Extension (looping)
        out.write(
            byteArrayOf(
                0x21, 0xFF.toByte(), 0x0B,
                'N'.code.toByte(), 'E'.code.toByte(), 'T'.code.toByte(), 'S'.code.toByte(),
                'C'.code.toByte(), 'A'.code.toByte(), 'P'.code.toByte(), 'E'.code.toByte(),
                '2'.code.toByte(), '.'.code.toByte(), '0'.code.toByte(),
                0x03, 0x01,
                (loopCount and 0xFF).toByte(),
                ((loopCount ushr 8) and 0xFF).toByte(),
                0x00
            )
        )
    }

    /**
     * Pass 2: Encode one ARGB_8888 frame (`IntArray` of length `width * height`).
     */
    fun addFrame(argbPixels: IntArray, delayCentiseconds: Int) {
        require(argbPixels.size == width * height) {
            "Expected ${width * height} pixels, got ${argbPixels.size}"
        }
        if (!paletteBuilt) {
            collectPixels(argbPixels)
            preparePalette()
        }
        if (!started) start()

        val delay = max(2, delayCentiseconds)
        val currIndices = mapFrameWithBayer(argbPixels)

        var minX = 0
        var minY = 0
        var maxX = width - 1
        var maxY = height - 1
        var useTrans = false
        val frameData: ByteArray

        val prev = prevIndices
        if (prev != null) {
            minX = width
            minY = height
            maxX = -1
            maxY = -1
            for (y in 0 until height) {
                val row = y * width
                for (x in 0 until width) {
                    if (currIndices[row + x] != prev[row + x]) {
                        if (x < minX) minX = x
                        if (x > maxX) maxX = x
                        if (y < minY) minY = y
                        if (y > maxY) maxY = y
                    }
                }
            }
            if (maxX < minX) {
                minX = 0; minY = 0; maxX = 0; maxY = 0
                frameData = byteArrayOf(TRANSPARENT_INDEX.toByte())
                useTrans = true
            } else {
                val cropW = maxX - minX + 1
                val cropH = maxY - minY + 1
                frameData = ByteArray(cropW * cropH)
                var outP = 0
                for (y in minY..maxY) {
                    val row = y * width
                    for (x in minX..maxX) {
                        val c = currIndices[row + x]
                        frameData[outP++] = if (c == prev[row + x]) TRANSPARENT_INDEX.toByte() else c
                    }
                }
                useTrans = true
            }
        } else {
            frameData = currIndices
        }

        val cropW = maxX - minX + 1
        val cropH = maxY - minY + 1

        // Graphic Control Extension
        out.write(byteArrayOf(0x21, 0xF9.toByte(), 0x04, if (useTrans) 0x05 else 0x04))
        writeShort(out, delay)
        out.write(byteArrayOf(if (useTrans) TRANSPARENT_INDEX.toByte() else 0x00, 0x00))

        // Image Descriptor
        out.write(0x2C)
        writeShort(out, minX)
        writeShort(out, minY)
        writeShort(out, cropW)
        writeShort(out, cropH)
        out.write(0x00)

        lzwEncode(frameData, 8, out)
        prevIndices = currIndices
    }

    fun finish() {
        if (!started) start()
        out.write(0x3B)
        out.flush()
    }

    private class ColorEntry(val r: Double, val g: Double, val b: Double, val count: Int)

    private class ColorBox(val entries: List<ColorEntry>) {
        val total: Long
        val channel: Int // 0=R, 1=G, 2=B
        val maxSpan: Double
        val priority: Double

        init {
            var rMin = 255.0; var rMax = 0.0
            var gMin = 255.0; var gMax = 0.0
            var bMin = 255.0; var bMax = 0.0
            var sum = 0L
            for (e in entries) {
                if (e.r < rMin) rMin = e.r
                if (e.r > rMax) rMax = e.r
                if (e.g < gMin) gMin = e.g
                if (e.g > gMax) gMax = e.g
                if (e.b < bMin) bMin = e.b
                if (e.b > bMax) bMax = e.b
                sum += e.count
            }
            total = sum
            val rSpan = (rMax - rMin) * 1.41
            val gSpan = (gMax - gMin) * 2.0
            val bSpan = (bMax - bMin) * 1.22
            maxSpan = max(rSpan, max(gSpan, bSpan))
            channel = when {
                gSpan >= rSpan && gSpan >= bSpan -> 1
                rSpan >= bSpan -> 0
                else -> 2
            }
            priority = maxSpan * total.toDouble().pow(0.38)
        }
    }

    private fun buildMedianCutPalette() {
        val entries = ArrayList<ColorEntry>(2048)
        for (i in 0 until 32768) {
            val c = histCounts[i]
            if (c > 0) {
                entries.add(ColorEntry(histR[i].toDouble() / c, histG[i].toDouble() / c, histB[i].toDouble() / c, c))
            }
        }
        palette = ByteArray(256 * 3)
        if (entries.isEmpty()) {
            colorCount = 1
            return
        }

        val maxColors = 255
        if (entries.size <= maxColors) {
            colorCount = entries.size
            for (i in entries.indices) {
                palette[i * 3] = entries[i].r.roundToInt().coerceIn(0, 255).toByte()
                palette[i * 3 + 1] = entries[i].g.roundToInt().coerceIn(0, 255).toByte()
                palette[i * 3 + 2] = entries[i].b.roundToInt().coerceIn(0, 255).toByte()
            }
            return
        }

        val boxes = ArrayList<ColorBox>(maxColors)
        boxes.add(ColorBox(entries))

        while (boxes.size < maxColors) {
            var bestIdx = -1
            var bestPri = -1.0
            for (i in boxes.indices) {
                val b = boxes[i]
                if (b.entries.size > 1 && b.maxSpan > 0.0 && b.priority > bestPri) {
                    bestPri = b.priority
                    bestIdx = i
                }
            }
            if (bestIdx == -1) break

            val box = boxes.removeAt(bestIdx)
            val sorted = when (box.channel) {
                0 -> box.entries.sortedBy { it.r }
                1 -> box.entries.sortedBy { it.g }
                else -> box.entries.sortedBy { it.b }
            }

            val half = box.total / 2L
            var acc = 0L
            var split = 1
            for (i in 0 until sorted.size - 1) {
                acc += sorted[i].count
                if (acc >= half) {
                    split = i + 1
                    break
                }
            }
            boxes.add(ColorBox(sorted.subList(0, split)))
            boxes.add(ColorBox(sorted.subList(split, sorted.size)))
        }

        colorCount = min(maxColors, boxes.size)
        for (i in 0 until colorCount) {
            var rSum = 0.0; var gSum = 0.0; var bSum = 0.0; var wSum = 0.0
            for (e in boxes[i].entries) {
                val w = e.count.toDouble()
                rSum += e.r * w
                gSum += e.g * w
                bSum += e.b * w
                wSum += w
            }
            palette[i * 3] = (rSum / wSum).roundToInt().coerceIn(0, 255).toByte()
            palette[i * 3 + 1] = (gSum / wSum).roundToInt().coerceIn(0, 255).toByte()
            palette[i * 3 + 2] = (bSum / wSum).roundToInt().coerceIn(0, 255).toByte()
        }
    }

    private fun buildFallbackPalette() {
        palette = ByteArray(256 * 3)
        var idx = 0
        for (r in 0 until 6) {
            for (g in 0 until 6) {
                for (b in 0 until 6) {
                    palette[idx++] = ((r * 255) / 5).toByte()
                    palette[idx++] = ((g * 255) / 5).toByte()
                    palette[idx++] = ((b * 255) / 5).toByte()
                }
            }
        }
        for (i in 0 until 39) {
            val v = ((i * 255) / 38).toByte()
            palette[idx++] = v
            palette[idx++] = v
            palette[idx++] = v
        }
        colorCount = 255
    }

    private fun buildLut() {
        val pr = IntArray(colorCount) { palette[it * 3].toInt() and 0xFF }
        val pg = IntArray(colorCount) { palette[it * 3 + 1].toInt() and 0xFF }
        val pb = IntArray(colorCount) { palette[it * 3 + 2].toInt() and 0xFF }

        var idx = 0
        for (r5 in 0 until 32) {
            val r = (r5 shl 3) or (r5 ushr 2)
            for (g5 in 0 until 32) {
                val g = (g5 shl 3) or (g5 ushr 2)
                for (b5 in 0 until 32) {
                    val b = (b5 shl 3) or (b5 ushr 2)
                    var best = 0
                    var bestDist = Int.MAX_VALUE
                    for (c in 0 until colorCount) {
                        val dr = r - pr[c]
                        val dg = g - pg[c]
                        val db = b - pb[c]
                        val dist = (dr * dr * 2) + (dg * dg * 4) + (db * db * 3)
                        if (dist < bestDist) {
                            bestDist = dist
                            best = c
                            if (dist == 0) break
                        }
                    }
                    lut[idx++] = best.toByte()
                }
            }
        }
    }

    private fun mapFrameWithBayer(argb: IntArray): ByteArray {
        val indices = ByteArray(width * height)
        var p = 0
        for (y in 0 until height) {
            val rowOffset = (y and 3) shl 2
            for (x in 0 until width) {
                val px = argb[p]
                val d = BAYER_4X4[rowOffset or (x and 3)] * ditherStrength
                val r = (((px ushr 16) and 0xFF) + d + 0.5f).toInt().coerceIn(0, 255)
                val g = (((px ushr 8) and 0xFF) + d + 0.5f).toInt().coerceIn(0, 255)
                val b = ((px and 0xFF) + d + 0.5f).toInt().coerceIn(0, 255)
                indices[p++] = lut[((r ushr 3) shl 10) or ((g ushr 3) shl 5) or (b ushr 3)]
            }
        }
        return indices
    }

    private fun lzwEncode(indices: ByteArray, minCodeSize: Int, target: OutputStream) {
        val clearCode = 1 shl minCodeSize
        val eoiCode = clearCode + 1

        target.write(minCodeSize)

        val subBlock = ByteArray(255)
        var subLen = 0
        var bitBuf = 0
        var bitCount = 0

        fun flushBlock() {
            if (subLen > 0) {
                target.write(subLen)
                target.write(subBlock, 0, subLen)
                subLen = 0
            }
        }

        fun emit(code: Int, size: Int) {
            bitBuf = bitBuf or (code shl bitCount)
            bitCount += size
            while (bitCount >= 8) {
                subBlock[subLen++] = (bitBuf and 0xFF).toByte()
                bitBuf = bitBuf ushr 8
                bitCount -= 8
                if (subLen == 255) flushBlock()
            }
        }

        val tableSize = 8192
        val mask = tableSize - 1
        val keys = IntArray(tableSize) { -1 }
        val values = IntArray(tableSize)

        var codeSize = minCodeSize + 1
        var nextCode = eoiCode + 1

        emit(clearCode, codeSize)

        var prefix = indices[0].toInt() and 0xFF
        for (i in 1 until indices.size) {
            val k = indices[i].toInt() and 0xFF
            val key = (prefix shl 8) or k
            var slot = ((key * 2654435761L).toInt() ushr 19) and mask
            var found = -1
            while (keys[slot] != -1) {
                if (keys[slot] == key) {
                    found = values[slot]
                    break
                }
                slot = (slot + 1) and mask
            }

            if (found != -1) {
                prefix = found
            } else {
                emit(prefix, codeSize)
                if (nextCode < 4096) {
                    keys[slot] = key
                    values[slot] = nextCode++
                    if (nextCode > (1 shl codeSize) && codeSize < 12) {
                        codeSize++
                    }
                } else {
                    emit(clearCode, codeSize)
                    keys.fill(-1)
                    codeSize = minCodeSize + 1
                    nextCode = eoiCode + 1
                }
                prefix = k
            }
        }

        emit(prefix, codeSize)
        emit(eoiCode, codeSize)

        if (bitCount > 0) {
            subBlock[subLen++] = (bitBuf and 0xFF).toByte()
        }
        flushBlock()
        target.write(0x00)
    }

    private fun writeShort(os: OutputStream, value: Int) {
        os.write(value and 0xFF)
        os.write((value ushr 8) and 0xFF)
    }

    companion object {
        private const val TRANSPARENT_INDEX = 255

        private val BAYER_4X4 = floatArrayOf(
             0f,  8f,  2f, 10f,
            12f,  4f, 14f,  6f,
             3f, 11f,  1f,  9f,
            15f,  7f, 13f,  5f
        ).map { (it / 16f) - 0.5f }.toFloatArray()

        fun encodeFramesToBytes(frames: List<IntArray>, width: Int, height: Int, delayCs: Int): ByteArray {
            val baos = ByteArrayOutputStream()
            val encoder = AnimatedGifEncoder(baos, width, height, loopCount = 0)
            for (frame in frames) {
                encoder.collectPixels(frame)
            }
            encoder.preparePalette()
            encoder.start()
            for (frame in frames) {
                encoder.addFrame(frame, delayCs)
            }
            encoder.finish()
            return baos.toByteArray()
        }
    }
}
