package com.pabe.os.bloqueo

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Telephony
import android.telecom.TelecomManager
import android.view.inputmethod.InputMethodManager
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

/** Decide si ahora toca bloquear y qué apps. */
object Motor {
    private val zona: ZoneId get() = ZoneId.systemDefault()

    fun ahora(): LocalDateTime = LocalDateTime.now(zona)
    fun aMillis(t: LocalDateTime): Long = t.atZone(zona).toInstant().toEpochMilli()
    fun deMillis(ms: Long): LocalDateTime = LocalDateTime.ofInstant(Instant.ofEpochMilli(ms), zona)

    fun indiceDia(d: LocalDate) = d.dayOfWeek.value - 1

    /** Hora de inicio del bloqueo de ese día, o null si ese día no hay bloqueo. */
    fun inicioDe(c: Config, d: LocalDate): Int? {
        if (c.hoyFecha == d.toString() && c.hoyInicio != null) {
            return if (c.hoyInicio < 0) null else c.hoyInicio
        }
        val dia = c.dias[indiceDia(d)]
        return if (dia.on) dia.inicio else null
    }

    /** Franja de bloqueo que empieza ese día (inicio, fin). */
    fun franja(c: Config, d: LocalDate): Pair<LocalDateTime, LocalDateTime>? {
        val i = inicioDe(c, d) ?: return null
        val f = c.dias[indiceDia(d)].fin
        val ini = d.atStartOfDay().plusMinutes(i.toLong()) // plusMinutes: 24:00 no rompe
        val fin = if (f <= i) d.plusDays(1).atStartOfDay().plusMinutes(f.toLong()) else d.atStartOfDay().plusMinutes(f.toLong())
        return ini to fin
    }

    /** Si ahora hay bloqueo (sin contar la pausa), hasta cuándo dura. */
    fun bloqueoHasta(c: Config, ahora: LocalDateTime = ahora()): LocalDateTime? {
        var hasta: LocalDateTime? = null
        val hoy = ahora.toLocalDate()
        for (d in listOf(hoy.minusDays(1), hoy)) {
            val fr = franja(c, d) ?: continue
            if (!ahora.isBefore(fr.first) && ahora.isBefore(fr.second)) {
                if (hasta == null || fr.second.isAfter(hasta)) hasta = fr.second
            }
        }
        if (c.manualHasta > aMillis(ahora)) {
            val m = deMillis(c.manualHasta)
            if (hasta == null || m.isAfter(hasta)) hasta = m
        }
        return hasta
    }

    fun enPausa(c: Config, ms: Long = System.currentTimeMillis()) = c.pausaHasta > ms

    /** ¿Está bloqueando ahora mismo? (bloqueo activo y sin pausa) */
    fun bloqueando(c: Config): Boolean = bloqueoHasta(c) != null && !enPausa(c)

    /** ¿Hay bloqueo (aunque esté en pausa)? Mientras, no se puede aflojar la configuración. */
    fun configCerrada(c: Config, ahora: LocalDateTime = ahora()): Boolean = bloqueoHasta(c, ahora) != null

    /** Próximo inicio de bloqueo (para mostrar "hoy se bloquea a las…"). */
    fun proximoInicio(c: Config, ahora: LocalDateTime = ahora()): LocalDateTime? {
        val hoy = ahora.toLocalDate()
        for (k in 0..7) {
            val fr = franja(c, hoy.plusDays(k.toLong())) ?: continue
            if (fr.first.isAfter(ahora)) return fr.first
        }
        return null
    }

    /** Fin "natural" para Bloquear ya: la próxima hora de fin del horario de hoy. */
    fun finParaBloquearYa(c: Config, ahora: LocalDateTime = ahora()): LocalDateTime {
        val f = c.dias[indiceDia(ahora.toLocalDate())].fin
        var t = ahora.toLocalDate().atStartOfDay().plusMinutes(f.toLong())
        if (!t.isAfter(ahora)) t = t.plusDays(1)
        return t
    }

    /** ¿Esta app está en la lista de bloqueadas? (sin mirar el horario) */
    fun appBloqueada(c: Config, pkg: String): Boolean {
        when (c.apps[pkg]) {
            ModoApp.BLOQUEAR -> return true
            ModoApp.PERMITIR -> return false
            else -> {}
        }
        val gs = c.grupos.filter { pkg in it.apps }
        if (gs.isNotEmpty()) return gs.any { it.bloquear }
        return c.bloquearSinGrupo
    }

    /** Por qué: texto corto para la lista de apps. */
    fun motivo(c: Config, pkg: String): String {
        when (c.apps[pkg]) {
            ModoApp.BLOQUEAR -> return "Bloqueada (a mano)"
            ModoApp.PERMITIR -> return "Permitida (a mano)"
            else -> {}
        }
        val gs = c.grupos.filter { pkg in it.apps }
        if (gs.isNotEmpty()) {
            val b = gs.any { it.bloquear }
            return (if (b) "Bloqueada" else "Permitida") + " · " + gs.joinToString { it.nombre }
        }
        return if (c.bloquearSinGrupo) "Bloqueada · sin grupo" else "Permitida · sin grupo"
    }

    private val fijas = setOf(
        "com.android.systemui", "com.android.settings", "com.miui.securitycenter",
        "com.android.phone", "com.android.server.telecom", "com.android.incallui",
        "com.google.android.dialer", "com.android.dialer", "com.android.contacts",
        "com.google.android.contacts", "com.android.mms", "com.google.android.apps.messaging",
        "com.android.deskclock", "com.google.android.deskclock", "com.android.emergency",
        "com.android.packageinstaller", "com.google.android.packageinstaller",
        "com.miui.home", "com.mi.android.globallauncher", "com.google.android.permissioncontroller",
        "android",
        // Piezas internas de Google que usan Chrome y otras apps (inicio de sesión, autorrelleno, visor web)
        "com.google.android.gms", "com.google.android.gsf", "com.google.android.webview",
        "com.android.webview", "com.google.android.trichromelibrary", "com.google.android.documentsui",
        "com.android.documentsui", "com.google.android.providers.media.module",
    )

    /** Apps de apoyo (Google, Lens, Asistente): se permiten si las abre una app permitida. */
    val ayudantes = setOf(
        "com.google.android.googlequicksearchbox", "com.google.ar.lens",
        "com.google.android.apps.googleassistant", "com.google.android.tts",
    )

    /** Apps que nunca se bloquean: PABE, el escritorio, teléfono, mensajes, reloj, teclados y ajustes. */
    fun siemprePermitidas(ctx: Context): Set<String> {
        val s = HashSet(fijas)
        s.add(ctx.packageName)
        val pm = ctx.packageManager
        runCatching {
            val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            pm.queryIntentActivities(home, PackageManager.MATCH_DEFAULT_ONLY).forEach {
                s.add(it.activityInfo.packageName)
            }
        }
        runCatching {
            val imm = ctx.getSystemService(InputMethodManager::class.java)
            imm?.enabledInputMethodList?.forEach { s.add(it.packageName) }
        }
        runCatching {
            Telephony.Sms.getDefaultSmsPackage(ctx)?.let { s.add(it) }
        }
        runCatching {
            val tm = ctx.getSystemService(TelecomManager::class.java)
            tm?.defaultDialerPackage?.let { s.add(it) }
        }
        return s
    }
}
