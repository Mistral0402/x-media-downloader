package com.mistral0402.xmediadownloader

import android.Manifest
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.inputmethod.EditorInfo
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.SeekBar
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.button.MaterialButton
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

class MainActivity : AppCompatActivity() {

    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private lateinit var urlInput: EditText
    private lateinit var pasteButton: MaterialButton
    private lateinit var extractButton: MaterialButton
    private lateinit var qualitySpinner: Spinner
    private lateinit var compressLabelText: TextView
    private lateinit var compressSeekBar: SeekBar
    private lateinit var progressBar: ProgressBar
    private lateinit var statusText: TextView
    private lateinit var batchBar: LinearLayout
    private lateinit var btnAllBoth: MaterialButton
    private lateinit var btnAllGif: MaterialButton
    private lateinit var btnAllMp4: MaterialButton
    private lateinit var mediaRecyclerView: RecyclerView

    private lateinit var adapter: MediaAdapter
    private var currentResult: TweetExtractionResult? = null
    private var isBusy = false

    private val presets = listOf(
        GifQualityPreset(maxWidth = 0, fps = 30),
        GifQualityPreset(maxWidth = 720, fps = 25),
        GifQualityPreset(maxWidth = 480, fps = 15)
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        urlInput = findViewById(R.id.urlInput)
        pasteButton = findViewById(R.id.pasteButton)
        extractButton = findViewById(R.id.extractButton)
        qualitySpinner = findViewById(R.id.qualitySpinner)
        compressLabelText = findViewById(R.id.compressLabelText)
        compressSeekBar = findViewById(R.id.compressSeekBar)
        progressBar = findViewById(R.id.progressBar)
        statusText = findViewById(R.id.statusText)
        batchBar = findViewById(R.id.batchBar)
        btnAllBoth = findViewById(R.id.btnAllBoth)
        btnAllGif = findViewById(R.id.btnAllGif)
        btnAllMp4 = findViewById(R.id.btnAllMp4)
        mediaRecyclerView = findViewById(R.id.mediaRecyclerView)

        val qualityLabels = listOf(
            getString(R.string.quality_hd),
            getString(R.string.quality_balanced),
            getString(R.string.quality_sticker)
        )
        qualitySpinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, qualityLabels)

        compressSeekBar.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                val snapped = (progress / 5) * 5
                compressLabelText.text = when {
                    snapped == 0 -> getString(R.string.compress_default)
                    snapped <= 35 -> getString(R.string.compress_light, snapped)
                    snapped <= 70 -> getString(R.string.compress_medium, snapped)
                    else -> getString(R.string.compress_heavy, snapped)
                }
            }
            override fun onStartTrackingTouch(seekBar: SeekBar?) {}
            override fun onStopTrackingTouch(seekBar: SeekBar?) {}
        })

        adapter = MediaAdapter(uiScope) { item, format ->
            downloadSingle(item, format)
        }
        mediaRecyclerView.layoutManager = LinearLayoutManager(this)
        mediaRecyclerView.adapter = adapter

        pasteButton.setOnClickListener {
            val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            val clipText = cm.primaryClip?.getItemAt(0)?.coerceToText(this)?.toString()?.trim().orEmpty()
            if (clipText.isNotBlank()) {
                urlInput.setText(clipText)
                if (XMediaExtractor.parseUrl(clipText) != null) {
                    runExtraction(clipText)
                }
            }
        }

        extractButton.setOnClickListener {
            runExtraction(urlInput.text.toString().trim())
        }

        urlInput.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_SEARCH) {
                runExtraction(urlInput.text.toString().trim())
                true
            } else {
                false
            }
        }

        btnAllBoth.setOnClickListener { downloadAll(DownloadFormat.BOTH) }
        btnAllGif.setOnClickListener { downloadAll(DownloadFormat.GIF) }
        btnAllMp4.setOnClickListener { downloadAll(DownloadFormat.MP4) }

        handleIncomingIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    override fun onDestroy() {
        super.onDestroy()
        uiScope.cancel()
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent?.action == Intent.ACTION_SEND && intent.type == "text/plain") {
            val shared = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
            if (shared.isNotBlank()) {
                urlInput.setText(shared)
                if (XMediaExtractor.parseUrl(shared) != null) {
                    runExtraction(shared)
                }
            }
        }
    }

    private fun ensureLegacyStoragePermission(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return true
        val granted = ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
        if (!granted) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE), 1001)
            return false
        }
        return true
    }

    private fun setBusy(busy: Boolean, message: String? = null) {
        isBusy = busy
        extractButton.isEnabled = !busy
        btnAllBoth.isEnabled = !busy
        btnAllGif.isEnabled = !busy
        btnAllMp4.isEnabled = !busy
        progressBar.visibility = if (busy) View.VISIBLE else View.GONE
        if (message != null) {
            statusText.visibility = View.VISIBLE
            statusText.text = message
        }
    }

    private fun runExtraction(rawUrl: String) {
        if (isBusy) return
        if (XMediaExtractor.parseUrl(rawUrl) == null) {
            statusText.visibility = View.VISIBLE
            statusText.text = getString(R.string.status_invalid_url)
            return
        }

        setBusy(true, getString(R.string.status_extracting))
        uiScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { XMediaExtractor.extract(rawUrl) }
                currentResult = res
                adapter.submitList(res.items)
                val hasVideos = res.items.any { it.kind != MediaKind.PHOTO }
                batchBar.visibility = if (res.items.size > 1 && hasVideos) View.VISIBLE else View.GONE
                setBusy(false, "@${res.user} · ${res.items.size} items (${res.sourceApi})")
            } catch (e: Exception) {
                setBusy(false, "Error: ${e.message}")
            }
        }
    }

    private fun currentPreset(): GifQualityPreset {
        val pos = qualitySpinner.selectedItemPosition.coerceIn(0, presets.lastIndex)
        val base = presets[pos]
        val comp = (compressSeekBar.progress / 5) * 5
        return base.copy(compressLevel = comp)
    }

    private fun downloadSingle(item: XMediaItem, format: DownloadFormat) {
        if (isBusy) return
        if (!ensureLegacyStoragePermission()) return
        val tweetId = currentResult?.tweetId ?: "xmedia"

        setBusy(true, getString(R.string.status_downloading_mp4, item.index))
        uiScope.launch {
            try {
                val savedDesc = withContext(Dispatchers.IO) {
                    processItem(tweetId, item, format, currentPreset())
                }
                setBusy(false, getString(R.string.status_saved, savedDesc))
                Toast.makeText(this@MainActivity, getString(R.string.status_saved, savedDesc), Toast.LENGTH_SHORT).show()
            } catch (e: Exception) {
                setBusy(false, "Download failed: ${e.message}")
            }
        }
    }

    private fun downloadAll(format: DownloadFormat) {
        val res = currentResult ?: return
        if (isBusy || res.items.isEmpty()) return
        if (!ensureLegacyStoragePermission()) return

        setBusy(true, getString(R.string.status_downloading_mp4, 1))
        uiScope.launch {
            try {
                val savedList = mutableListOf<String>()
                withContext(Dispatchers.IO) {
                    for (item in res.items) {
                        val actualFmt = if (item.kind == MediaKind.PHOTO) DownloadFormat.PHOTO else format
                        savedList.add(processItem(res.tweetId, item, actualFmt, currentPreset()))
                    }
                }
                val summary = "${savedList.size} files"
                setBusy(false, getString(R.string.status_saved, summary))
                Toast.makeText(this@MainActivity, getString(R.string.status_saved, summary), Toast.LENGTH_LONG).show()
            } catch (e: Exception) {
                setBusy(false, "Batch download failed: ${e.message}")
            }
        }
    }

    private suspend fun processItem(
        tweetId: String,
        item: XMediaItem,
        format: DownloadFormat,
        preset: GifQualityPreset
    ): String {
        val base = "x_${tweetId}_${item.index}"
        if (format == DownloadFormat.PHOTO) {
            val tmp = File(cacheDir, "$base.jpg")
            try {
                MediaSaver.downloadUrlToFile(item.url, tmp)
                return MediaSaver.saveImageToGallery(this, tmp, "$base.jpg", "image/jpeg")
            } finally {
                tmp.delete()
            }
        }

        val tmpMp4 = File(cacheDir, "$base.mp4")
        val tmpGif = File(cacheDir, "$base.gif")
        val saved = mutableListOf<String>()

        try {
            withContext(Dispatchers.Main) {
                statusText.text = getString(R.string.status_downloading_mp4, item.index)
            }
            MediaSaver.downloadUrlToFile(item.url, tmpMp4)

            if (format == DownloadFormat.MP4 || format == DownloadFormat.BOTH) {
                saved.add(MediaSaver.saveVideoToGallery(this, tmpMp4, "$base.mp4"))
            }

            if (format == DownloadFormat.GIF || format == DownloadFormat.BOTH) {
                AndroidGifConverter.convertMp4ToGif(tmpMp4, tmpGif, preset) { pct ->
                    uiScope.launch {
                        statusText.text = getString(R.string.status_converting_gif, item.index, pct)
                    }
                }
                saved.add(MediaSaver.saveImageToGallery(this, tmpGif, "$base.gif", "image/gif"))
            }
        } finally {
            tmpMp4.delete()
            tmpGif.delete()
        }

        return saved.joinToString(", ")
    }
}
