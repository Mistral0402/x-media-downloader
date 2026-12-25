package com.mistral0402.xmediadownloader

import java.io.ByteArrayOutputStream
import java.io.OutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Pure-Kotlin GIF89a animated GIF encoder (zero native/JNI dependencies).
 * Uses a deterministic 256-color palette (6x6x6 color cube + 40 grayscale shades)
 * with Floyd-Steinberg ordered/nearest mapping and standard 12-bit LZW compression.
 */
class AnimatedGifEncoder(
    private val out: OutputStream,
    private val width: Int,
    private val height: Int,
    private val loopCount: Int = 0
) {
    private var started = false
    private val palette: ByteArray = buildPalette()

    fun start() {
        if (started) return
        started = true

        // Header: GIF89a
        out.write(byteArrayOf('G'.code.toByte(), 'I'.code.toByte(), 'F'.code.toByte(), '8'.code.toByte(), '9'.code.toByte(), 'a'.code.toByte()))
        // Logical Screen Descriptor
        writeShort(out, width)
        writeShort(out, height)
        out.write(0xF7) // Global Color Table flag + 8-bit resolution + 256 colors
        out.write(0x00) // Background color index
        out.write(0x00) // Pixel aspect ratio

        // Global Color Table (256 * 3 bytes)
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
                ((loopCount shr 8) and 0xFF).toByte(),
                0x00
            )
        )
    }

    /**
     * Add a single ARGB_8888 frame (`IntArray` of length `width * height`) with delay in centiseconds (1/100s).
     */
    fun addFrame(argbPixels: IntArray, delayCentiseconds: Int) {
        require(argbPixels.size == width * height) {
            "Expected ${width * height} pixels, got ${argbPixels.size}"
        }
        if (!started) start()

        val delay = max(2, delayCentiseconds)

        // Graphic Control Extension
        out.write(byteArrayOf(0x21, 0xF9.toByte(), 0x04, 0x04))
        writeShort(out, delay)
        out.write(byteArrayOf(0x00, 0x00))

        // Image Descriptor
        out.write(0x2C)
        writeShort(out, 0)
        writeShort(out, 0)
        writeShort(out, width)
        writeShort(out, height)
        out.write(0x00) // Use Global Color Table

        val indices = mapPixelsToIndices(argbPixels)
        lzwEncode(indices, 8, out)
    }

    fun finish() {
        if (!started) start()
        out.write(0x3B) // GIF Trailer
        out.flush()
    }

    private fun buildPalette(): ByteArray {
        val pal = ByteArray(256 * 3)
        var idx = 0
        for (r in 0 until 6) {
            for (g in 0 until 6) {
                for (b in 0 until 6) {
                    pal[idx++] = ((r * 255) / 5).toByte()
                    pal[idx++] = ((g * 255) / 5).toByte()
                    pal[idx++] = ((b * 255) / 5).toByte()
                }
            }
        }
        for (i in 0 until 40) {
            val v = ((i * 255) / 39).toByte()
            pal[idx++] = v
            pal[idx++] = v
            pal[idx++] = v
        }
        return pal
    }

    private fun mapPixelsToIndices(argb: IntArray): ByteArray {
        val indices = ByteArray(argb.size)
        for (i in argb.indices) {
            val px = argb[i]
            val r = (px shr 16) and 0xFF
            val g = (px shr 8) and 0xFF
            val b = px and 0xFF

            val maxC = max(r, max(g, b))
            val minC = min(r, min(g, b))
            val colorIndex = if (maxC - minC < 12) {
                val lum = (r * 0.299 + g * 0.587 + b * 0.114)
                216 + ((lum * 39.0) / 255.0).roundToInt().coerceIn(0, 39)
            } else {
                val ri = ((r * 5.0) / 255.0).roundToInt().coerceIn(0, 5)
                val gi = ((g * 5.0) / 255.0).roundToInt().coerceIn(0, 5)
                val bi = ((b * 5.0) / 255.0).roundToInt().coerceIn(0, 5)
                ri * 36 + gi * 6 + bi
            }
            indices[i] = colorIndex.toByte()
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

        // Open-addressing hash table for fast zero-allocation LZW dictionary
        val tableSize = 8192
        val keys = IntArray(tableSize) { -1 }
        val values = IntArray(tableSize)

        fun clearTable() {
            keys.fill(-1)
        }

        var codeSize = minCodeSize + 1
        var nextCode = eoiCode + 1

        emit(clearCode, codeSize)

        var prefix = indices[0].toInt() and 0xFF
        for (i in 1 until indices.size) {
            val k = indices[i].toInt() and 0xFF
            val key = (prefix shl 8) or k
            var slot = ((key * 2654435761L).toInt() ushr 19) and (tableSize - 1)
            var found = -1
            while (keys[slot] != -1) {
                if (keys[slot] == key) {
                    found = values[slot]
                    break
                }
                slot = (slot + 1) and (tableSize - 1)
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
                    clearTable()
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
        target.write(0x00) // Block terminator
    }

    private fun writeShort(os: OutputStream, value: Int) {
        os.write(value and 0xFF)
        os.write((value ushr 8) and 0xFF)
    }

    companion object {
        fun encodeFramesToBytes(frames: List<IntArray>, width: Int, height: Int, delayCs: Int): ByteArray {
            val baos = ByteArrayOutputStream()
            val encoder = AnimatedGifEncoder(baos, width, height, loopCount = 0)
            encoder.start()
            for (frame in frames) {
                encoder.addFrame(frame, delayCs)
            }
            encoder.finish()
            return baos.toByteArray()
        }
    }
}
