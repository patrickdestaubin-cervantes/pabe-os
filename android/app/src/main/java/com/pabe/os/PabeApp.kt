package com.pabe.os

import android.app.Application
import com.pabe.os.bloqueo.Almacen

class PabeApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Almacen.init(this)
    }
}
