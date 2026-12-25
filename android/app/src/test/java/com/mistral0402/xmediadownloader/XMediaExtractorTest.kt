package com.mistral0402.xmediadownloader

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class XMediaExtractorTest {

    @Test
    fun parseStandardAndSharedUrls() {
        val p1 = XMediaExtractor.parseUrl("https://x.com/ZHhn0622/status/2135990769228136875?wN=ONhNz9r0HwpjsMYdXBA&s=19")
        assertNotNull(p1)
        assertEquals("ZHhn0622", p1!!.user)
        assertEquals("2135990769228136875", p1.tweetId)

        val p2 = XMediaExtractor.parseUrl("Check this out: https://mobile.twitter.com/alice/status/9876543210 nice!")
        assertNotNull(p2)
        assertEquals("alice", p2!!.user)
        assertEquals("9876543210", p2.tweetId)

        assertNull(XMediaExtractor.parseUrl("https://example.com/no-tweet"))
    }

    @Test
    fun liveExtractionWhenEnabled() {
        if (System.getenv("RUN_LIVE_TESTS") != "1") return
        val res = XMediaExtractor.extract("https://x.com/ZHhn0622/status/2135990769228136875?s=19")
        assertEquals("2135990769228136875", res.tweetId)
        assertEquals(4, res.items.size)
        assertTrue(res.items.all { it.url.contains("video.twimg.com") && it.url.contains(".mp4") })
    }
}
