package com.mistral0402.xmediadownloader

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.math.roundToInt

enum class MediaKind { GIF, VIDEO, PHOTO }

data class XMediaItem(
    val index: Int,
    val kind: MediaKind,
    val url: String,
    val thumbnailUrl: String,
    val width: Int,
    val height: Int,
    val durationSec: Double
)

data class TweetExtractionResult(
    val tweetId: String,
    val user: String,
    val text: String,
    val sourceApi: String,
    val items: List<XMediaItem>
)

data class ParsedXUrl(val user: String, val tweetId: String)

object XMediaExtractor {
    private const val API_UA = "x-media-downloader-android/2.0 (+https://github.com/Mistral0402/x-media-downloader)"
    private val URL_REGEX = Regex(
        """(?:https?://)?(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com)/([^/\s?]+)/status/(\d+)""",
        RegexOption.IGNORE_CASE
    )

    fun parseUrl(rawText: String?): ParsedXUrl? {
        if (rawText.isNullOrBlank()) return null
        val match = URL_REGEX.find(rawText) ?: return null
        return ParsedXUrl(user = match.groupValues[1], tweetId = match.groupValues[2])
    }

    fun extract(rawText: String): TweetExtractionResult {
        val parsed = parseUrl(rawText)
            ?: throw IllegalArgumentException("Invalid X / Twitter status URL")
        val errors = mutableListOf<String>()

        // 1. FxTwitter API
        try {
            val encodedUser = URLEncoder.encode(parsed.user, "UTF-8")
            val json = httpGetJson("https://api.fxtwitter.com/$encodedUser/status/${parsed.tweetId}")
            val tweet = json.optJSONObject("tweet")
            val media = tweet?.optJSONObject("media")
            if (media != null) {
                val rawList = mutableListOf<JSONObject>()
                val allArr = media.optJSONArray("all")
                if (allArr != null) {
                    for (i in 0 until allArr.length()) allArr.optJSONObject(i)?.let { rawList.add(it) }
                } else {
                    media.optJSONArray("videos")?.let { arr ->
                        for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { rawList.add(it) }
                    }
                    media.optJSONArray("photos")?.let { arr ->
                        for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { rawList.add(it) }
                    }
                }
                val items = mutableListOf<XMediaItem>()
                for (m in rawList) {
                    val type = m.optString("type", "video")
                    if (type == "photo") {
                        var imgUrl = m.optString("url", "")
                        if (imgUrl.isNotBlank() && !imgUrl.contains("name=")) {
                            imgUrl += (if (imgUrl.contains("?")) "&" else "?") + "name=orig"
                        }
                        if (imgUrl.isNotBlank()) {
                            items.add(
                                XMediaItem(
                                    index = items.size + 1,
                                    kind = MediaKind.PHOTO,
                                    url = imgUrl,
                                    thumbnailUrl = m.optString("url", imgUrl),
                                    width = m.optInt("width", 0),
                                    height = m.optInt("height", 0),
                                    durationSec = 0.0
                                )
                            )
                        }
                    } else {
                        val best = pickBestMp4(m.optJSONArray("variants"), m.optString("url", ""))
                        if (!best.isNullOrBlank()) {
                            val dur = (m.optDouble("duration", 0.0) * 100.0).roundToInt() / 100.0
                            items.add(
                                XMediaItem(
                                    index = items.size + 1,
                                    kind = if (type == "gif" || type == "animated_gif") MediaKind.GIF else MediaKind.VIDEO,
                                    url = best,
                                    thumbnailUrl = m.optString("thumbnail_url", ""),
                                    width = m.optInt("width", 0),
                                    height = m.optInt("height", 0),
                                    durationSec = dur
                                )
                            )
                        }
                    }
                }
                if (items.isNotEmpty()) {
                    val author = tweet.optJSONObject("author")
                    return TweetExtractionResult(
                        tweetId = parsed.tweetId,
                        user = author?.optString("screen_name", parsed.user).orEmpty().ifBlank { parsed.user },
                        text = tweet.optString("text", ""),
                        sourceApi = "fxtwitter",
                        items = items
                    )
                }
            }
        } catch (e: Exception) {
            errors.add("fxtwitter: ${e.message}")
        }

        // 2. VxTwitter API fallback
        try {
            val encodedUser = URLEncoder.encode(parsed.user, "UTF-8")
            val vx = httpGetJson("https://api.vxtwitter.com/$encodedUser/status/${parsed.tweetId}")
            val ext = vx.optJSONArray("media_extended")
            if (ext != null && ext.length() > 0) {
                val items = mutableListOf<XMediaItem>()
                for (i in 0 until ext.length()) {
                    val m = ext.optJSONObject(i) ?: continue
                    val type = m.optString("type", "video")
                    val size = m.optJSONObject("size")
                    val url = m.optString("url", "")
                    if (url.isBlank()) continue
                    if (type == "image") {
                        items.add(
                            XMediaItem(
                                index = items.size + 1,
                                kind = MediaKind.PHOTO,
                                url = url,
                                thumbnailUrl = m.optString("thumbnail_url", url),
                                width = size?.optInt("width", 0) ?: 0,
                                height = size?.optInt("height", 0) ?: 0,
                                durationSec = 0.0
                            )
                        )
                    } else {
                        val dur = ((m.optDouble("duration_millis", 0.0) / 1000.0) * 100.0).roundToInt() / 100.0
                        items.add(
                            XMediaItem(
                                index = items.size + 1,
                                kind = if (type == "gif") MediaKind.GIF else MediaKind.VIDEO,
                                url = url,
                                thumbnailUrl = m.optString("thumbnail_url", ""),
                                width = size?.optInt("width", 0) ?: 0,
                                height = size?.optInt("height", 0) ?: 0,
                                durationSec = dur
                            )
                        )
                    }
                }
                if (items.isNotEmpty()) {
                    return TweetExtractionResult(
                        tweetId = parsed.tweetId,
                        user = vx.optString("user_screen_name", parsed.user).ifBlank { parsed.user },
                        text = vx.optString("text", ""),
                        sourceApi = "vxtwitter",
                        items = items
                    )
                }
            }
        } catch (e: Exception) {
            errors.add("vxtwitter: ${e.message}")
        }

        // 3. Twitter Syndication fallback
        try {
            val syn = httpGetJson("https://cdn.syndication.twimg.com/tweet-result?id=${parsed.tweetId}&lang=en&token=x")
            val details = syn.optJSONArray("mediaDetails")
            if (details != null && details.length() > 0) {
                val items = mutableListOf<XMediaItem>()
                for (i in 0 until details.length()) {
                    val m = details.optJSONObject(i) ?: continue
                    val type = m.optString("type", "")
                    val orig = m.optJSONObject("original_info")
                    if (type == "photo") {
                        val base = m.optString("media_url_https", "")
                        if (base.isNotBlank()) {
                            items.add(
                                XMediaItem(
                                    index = items.size + 1,
                                    kind = MediaKind.PHOTO,
                                    url = "$base?name=orig",
                                    thumbnailUrl = base,
                                    width = orig?.optInt("width", 0) ?: 0,
                                    height = orig?.optInt("height", 0) ?: 0,
                                    durationSec = 0.0
                                )
                            )
                        }
                    } else {
                        val vinfo = m.optJSONObject("video_info")
                        val best = pickBestMp4(vinfo?.optJSONArray("variants"), null)
                        if (!best.isNullOrBlank()) {
                            val dur = (((vinfo?.optDouble("duration_millis", 0.0) ?: 0.0) / 1000.0) * 100.0).roundToInt() / 100.0
                            items.add(
                                XMediaItem(
                                    index = items.size + 1,
                                    kind = if (type == "animated_gif") MediaKind.GIF else MediaKind.VIDEO,
                                    url = best,
                                    thumbnailUrl = m.optString("media_url_https", ""),
                                    width = orig?.optInt("width", 0) ?: 0,
                                    height = orig?.optInt("height", 0) ?: 0,
                                    durationSec = dur
                                )
                            )
                        }
                    }
                }
                if (items.isNotEmpty()) {
                    val uObj = syn.optJSONObject("user")
                    return TweetExtractionResult(
                        tweetId = parsed.tweetId,
                        user = uObj?.optString("screen_name", parsed.user).orEmpty().ifBlank { parsed.user },
                        text = syn.optString("text", ""),
                        sourceApi = "syndication",
                        items = items
                    )
                }
            }
        } catch (e: Exception) {
            errors.add("syndication: ${e.message}")
        }

        throw RuntimeException(
            if (errors.isNotEmpty()) "Extraction failed: ${errors.joinToString("; ")}"
            else "No downloadable media found in this post."
        )
    }

    private fun pickBestMp4(variants: JSONArray?, fallback: String?): String? {
        if (variants != null) {
            var bestUrl: String? = null
            var bestBitrate = -1L
            for (i in 0 until variants.length()) {
                val v = variants.optJSONObject(i) ?: continue
                val url = v.optString("url", "")
                val ct = v.optString("content_type", "")
                if (ct == "video/mp4" || url.contains(".mp4")) {
                    val br = v.optLong("bitrate", 0L)
                    if (bestUrl == null || br > bestBitrate) {
                        bestBitrate = br
                        bestUrl = url
                    }
                }
            }
            if (!bestUrl.isNullOrBlank()) return bestUrl
        }
        return fallback?.takeIf { it.isNotBlank() }
    }

    private fun httpGetJson(urlStr: String): JSONObject {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 15000
            setRequestProperty("User-Agent", API_UA)
            setRequestProperty("Accept", "application/json")
        }
        try {
            val code = conn.responseCode
            if (code !in 200..299) {
                throw RuntimeException("HTTP $code")
            }
            val body = BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use { it.readText() }
            return JSONObject(body)
        } finally {
            conn.disconnect()
        }
    }
}
