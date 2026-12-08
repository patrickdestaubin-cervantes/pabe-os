package com.pabe.os

import android.app.Application
import com.pabe.os.bloqueo.Almacen
import java.io.File

class PabeApp : Application() {
    override fun onCreate() {
        super.onCreate()
        // Si la app se cierra por un error, se guarda qué pasó; al abrirla de nuevo se sube a la nube para poder arreglarlo.
        val antes = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            runCatching {
                val v = runCatching { packageManager.getPackageInfo(packageName, 0).versionName }.getOrNull()
                File(filesDir, "ultimo-error.txt").writeText(
                    "app ${v} · ${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL} · Android ${android.os.Build.VERSION.RELEASE}\n" +
                    "hilo ${t.name} · ${java.util.Date()}\n" + e.stackTraceToString().take(6000)
                )
            }
            antes?.uncaughtException(t, e)
        }
        runCatching { Almacen.init(this) }
    }
}
