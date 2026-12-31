package dev.sandiko.musang

import android.annotation.SuppressLint
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/**
 * Kamar akun Muse di Android (ADR 0009): Activity WebView tersendiri
 * supaya profil AndroidX WebKit bisa dipasang SEBELUM WebView memuat
 * apa pun — syarat `WebViewCompat.setProfile`. WebView utama Tauri
 * sudah memuat shell, jadi profilnya tidak bisa diganti di tengah jalan;
 * kamar karena itu tidak hidup di WebView utama.
 *
 * Sesi login muse.ai tinggal di profil kamar ini di perangkat.
 * Tidak ada kode di sini yang membaca cookie/sesi atau mengirimnya
 * ke mana pun.
 */
class RoomActivity : AppCompatActivity() {
  private var webView: WebView? = null

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val label = intent.getStringExtra(EXTRA_LABEL)?.take(80).orEmpty()
    title = if (label.isEmpty()) "Kamar Muse" else "Kamar Muse — $label"

    val view = WebView(this)
    webView = view

    // Profil dipasang sebelum settings/client/load apa pun. Bila WebView
    // perangkat tidak mendukung MULTI_PROFILE, kamar jalan dengan sesi
    // bersama dan pengguna diberi tahu apa adanya (bukan diam-diam).
    val profileName = intent.getStringExtra(EXTRA_PROFILE)
    if (profileName != null) {
      val isolated =
        try {
          if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
            WebViewCompat.setProfile(view, profileName)
            true
          } else {
            false
          }
        } catch (_: Throwable) {
          false
        }
      if (!isolated) {
        Toast.makeText(
            this,
            "WebView perangkat ini tidak mendukung profil terpisah; kamar memakai sesi bersama.",
            Toast.LENGTH_LONG,
          )
          .show()
      }
    }

    view.layoutParams =
      ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      )
    view.webViewClient = WebViewClient()
    view.webChromeClient = WebChromeClient()
    view.settings.javaScriptEnabled = true
    view.settings.domStorageEnabled = true
    CookieManager.getInstance().setAcceptCookie(true)
    CookieManager.getInstance().setAcceptThirdPartyCookies(view, true)
    setContentView(view)

    onBackPressedDispatcher.addCallback(
      this,
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          val current = webView
          if (current != null && current.canGoBack()) {
            current.goBack()
          } else {
            finish()
          }
        }
      },
    )

    view.loadUrl(MUSE_URL)
  }

  override fun onDestroy() {
    // Hancurkan WebView kamar supaya profilnya bisa dihapus ProfileStore
    // setelah kamar ditutup (deleteProfile menolak profil yang dipakai).
    webView?.let { view ->
      (view.parent as? ViewGroup)?.removeView(view)
      view.stopLoading()
      view.webChromeClient = null
      view.webViewClient = WebViewClient()
      view.destroy()
    }
    webView = null
    super.onDestroy()
  }

  companion object {
    const val EXTRA_PROFILE = "dev.sandiko.musang.extra.PROFILE"
    const val EXTRA_LABEL = "dev.sandiko.musang.extra.LABEL"
    private const val MUSE_URL = "https://muse.ai"
  }
}
