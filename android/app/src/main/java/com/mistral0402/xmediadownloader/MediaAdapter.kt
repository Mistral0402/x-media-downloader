package com.mistral0402.xmediadownloader

import android.graphics.BitmapFactory
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.button.MaterialButton
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL

enum class DownloadFormat { MP4, GIF, BOTH, PHOTO }

class MediaAdapter(
    private val scope: CoroutineScope,
    private val onDownloadClick: (XMediaItem, DownloadFormat) -> Unit
) : RecyclerView.Adapter<MediaAdapter.MediaViewHolder>() {

    private val items = mutableListOf<XMediaItem>()

    fun submitList(newItems: List<XMediaItem>) {
        items.clear()
        items.addAll(newItems)
        notifyDataSetChanged()
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): MediaViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_media, parent, false)
        return MediaViewHolder(view)
    }

    override fun onBindViewHolder(holder: MediaViewHolder, position: Int) {
        val item = items[position]
        holder.badgeText.text = "#${item.index} ${item.kind.name}"
        val resText = if (item.width > 0) "${item.width}×${item.height}" else "HD"
        val durText = if (item.durationSec > 0) " · ${item.durationSec}s" else ""
        holder.metaText.text = "$resText$durText"

        holder.thumbImage.setImageDrawable(null)
        val thumbUrl = item.thumbnailUrl.ifBlank { if (item.kind == MediaKind.PHOTO) item.url else "" }
        holder.thumbImage.tag = thumbUrl
        if (thumbUrl.isNotBlank()) {
            scope.launch(Dispatchers.IO) {
                try {
                    val conn = (URL(thumbUrl).openConnection() as HttpURLConnection).apply {
                        connectTimeout = 10000
                        readTimeout = 10000
                        setRequestProperty("User-Agent", "Mozilla/5.0")
                    }
                    val bmp = conn.inputStream.use { BitmapFactory.decodeStream(it) }
                    conn.disconnect()
                    if (bmp != null) {
                        withContext(Dispatchers.Main) {
                            if (holder.thumbImage.tag == thumbUrl) {
                                holder.thumbImage.setImageBitmap(bmp)
                            }
                        }
                    }
                } catch (_: Exception) {
                }
            }
        }

        if (item.kind == MediaKind.PHOTO) {
            holder.videoButtonsRow.visibility = View.GONE
            holder.btnDownloadPhoto.visibility = View.VISIBLE
            holder.btnDownloadPhoto.setOnClickListener { onDownloadClick(item, DownloadFormat.PHOTO) }
        } else {
            holder.videoButtonsRow.visibility = View.VISIBLE
            holder.btnDownloadPhoto.visibility = View.GONE
            holder.btnDownloadMp4.setOnClickListener { onDownloadClick(item, DownloadFormat.MP4) }
            holder.btnDownloadGif.setOnClickListener { onDownloadClick(item, DownloadFormat.GIF) }
            holder.btnDownloadBoth.setOnClickListener { onDownloadClick(item, DownloadFormat.BOTH) }
        }
    }

    override fun getItemCount(): Int = items.size

    class MediaViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val thumbImage: ImageView = view.findViewById(R.id.thumbImage)
        val badgeText: TextView = view.findViewById(R.id.badgeText)
        val metaText: TextView = view.findViewById(R.id.metaText)
        val videoButtonsRow: LinearLayout = view.findViewById(R.id.videoButtonsRow)
        val btnDownloadMp4: MaterialButton = view.findViewById(R.id.btnDownloadMp4)
        val btnDownloadGif: MaterialButton = view.findViewById(R.id.btnDownloadGif)
        val btnDownloadBoth: MaterialButton = view.findViewById(R.id.btnDownloadBoth)
        val btnDownloadPhoto: MaterialButton = view.findViewById(R.id.btnDownloadPhoto)
    }
}
