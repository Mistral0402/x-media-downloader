package com.mistral0402.xmediadownloader

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class AnimatedGifEncoderTest {

    @Test
    fun encodesValidAnimatedGif89a() {
        val w = 64
        val h = 64
        val frames = (0 until 6).map { frameIdx ->
            IntArray(w * h) { pixelIdx ->
                val x = pixelIdx % w
                val y = pixelIdx / w
                val r = ((x * 4 + frameIdx * 35) and 0xFF)
                val g = ((y * 4) and 0xFF)
                val b = ((frameIdx * 40) and 0xFF)
                (0xFF shl 24) or (r shl 16) or (g shl 8) or b
            }
        }

        val gifBytes = AnimatedGifEncoder.encodeFramesToBytes(frames, w, h, delayCs = 8)

        // Verify GIF89a header
        val header = String(gifBytes, 0, 6, Charsets.US_ASCII)
        assertEquals("GIF89a", header)

        // Verify GIF trailer 0x3B
        assertEquals(0x3B.toByte(), gifBytes.last())

        // Verify NETSCAPE2.0 looping block exists
        val asAscii = String(gifBytes, Charsets.ISO_8859_1)
        assertTrue(asAscii.contains("NETSCAPE2.0"))
        assertTrue(gifBytes.size > 500)

        // Optionally write sample GIF for external ffmpeg verification
        val outPath = System.getenv("TEST_GIF_OUT")
        if (!outPath.isNullOrBlank()) {
            File(outPath).writeBytes(gifBytes)
        }
    }
}
