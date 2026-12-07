package com.pabe.os.bloqueo

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** Guarda la configuración del bloqueo en el propio aparato (sin internet). */
object Almacen {
    private var prefs: SharedPreferences? = null
    private val _config = MutableStateFlow(Config())
    val config: StateFlow<Config> = _config

    fun init(ctx: Context) {
        if (prefs != null) return
        val p = ctx.applicationContext.getSharedPreferences("bloqueo", Context.MODE_PRIVATE)
        prefs = p
        p.getString("config", null)?.let { _config.value = Config.fromJson(it) }
    }

    @Synchronized
    fun cambiar(f: (Config) -> Config) {
        val nueva = f(_config.value)
        _config.value = nueva
        prefs?.edit()?.putString("config", nueva.toJson())?.apply()
    }

    /** Cambio de configuración que afloja el bloqueo: no hace nada si hay un bloqueo en curso. */
    @Synchronized
    fun ajustar(f: (Config) -> Config): Boolean {
        if (Motor.configCerrada(_config.value)) return false
        cambiar(f)
        return true
    }
}
