package dev.sandiko.musang

import android.app.Activity
import android.content.Intent
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewFeature

@InvokeArg
class RoomArgs {
  var id: String = ""
  var label: String = ""
}

/**
 * Jembatan Rust -> Android untuk kamar akun (ADR 0009). Hanya membuka
 * RoomActivity, menghapus profil kamar, dan melaporkan dukungan
 * MULTI_PROFILE perangkat. Tidak ada perintah pembaca cookie/sesi;
 * jangan tambahkan tanpa meninjau ulang ADR 0009.
 */
@TauriPlugin
class RoomPlugin(activity: Activity) : Plugin(activity) {
  private fun profileName(id: String): String? =
    if (ID_RE.matches(id)) "musang-$id" else null

  private fun multiProfileSupported(): Boolean =
    try {
      WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
    } catch (_: Throwable) {
      false
    }

  @Command
  fun openRoom(invoke: Invoke) {
    val args = invoke.parseArgs(RoomArgs::class.java)
    val profile = profileName(args.id)
    if (profile == null) {
      invoke.reject("Id kamar tidak valid.")
      return
    }
    val activity = invoke.activity
    if (activity == null) {
      invoke.reject("Activity tidak tersedia.")
      return
    }
    val supported = multiProfileSupported()
    activity.runOnUiThread {
      // Buat profil lebih dulu di UI thread (syarat ProfileStore);
      // RoomActivity memasangnya ke WebView kamar sebelum load.
      if (supported) {
        try {
          ProfileStore.getInstance().getOrCreateProfile(profile)
        } catch (_: Throwable) {
          // RoomActivity akan mencoba setProfile dan memberi tahu
          // pengguna bila isolasi gagal; jangan gagalkan pembukaan.
        }
      }
      val intent =
        Intent(activity, RoomActivity::class.java).apply {
          if (supported) putExtra(RoomActivity.EXTRA_PROFILE, profile)
          putExtra(RoomActivity.EXTRA_LABEL, args.label.take(80))
        }
      activity.startActivity(intent)
      val result = JSObject()
      result.put("isolation", if (supported) "terisolasi" else "bersama")
      invoke.resolve(result)
    }
  }

  @Command
  fun deleteRoom(invoke: Invoke) {
    val args = invoke.parseArgs(RoomArgs::class.java)
    val profile = profileName(args.id)
    if (profile == null) {
      invoke.reject("Id kamar tidak valid.")
      return
    }
    val activity = invoke.activity
    if (activity == null) {
      invoke.reject("Activity tidak tersedia.")
      return
    }
    activity.runOnUiThread {
      var deleted = false
      if (multiProfileSupported()) {
        deleted =
          try {
            ProfileStore.getInstance().deleteProfile(profile)
          } catch (_: Throwable) {
            // Profil masih dipakai WebView yang belum hancur; data
            // dihapus async/restart berikutnya oleh WebView.
            false
          }
      }
      val result = JSObject()
      result.put("deleted", deleted)
      invoke.resolve(result)
    }
  }

  @Command
  fun isolationInfo(invoke: Invoke) {
    val result = JSObject()
    result.put("supported", multiProfileSupported())
    invoke.resolve(result)
  }

  private companion object {
    val ID_RE = Regex("^[0-9a-f]{32}$")
  }
}
