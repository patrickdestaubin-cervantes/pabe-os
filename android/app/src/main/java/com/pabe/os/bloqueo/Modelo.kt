package com.pabe.os.bloqueo

import org.json.JSONArray
import org.json.JSONObject

/** Un día del horario. Horas en minutos desde las 00:00. Si fin <= inicio, termina al día siguiente. */
data class Dia(val on: Boolean = true, val inicio: Int = 20 * 60, val fin: Int = 7 * 60)

data class Grupo(val id: String, val nombre: String, val bloquear: Boolean, val apps: Set<String>)

/** Regla de una app suelta: AUTO = lo que diga su grupo. */
enum class ModoApp { AUTO, BLOQUEAR, PERMITIR }

data class Config(
    /** 0 = lunes … 6 = domingo */
    val dias: List<Dia> = List(7) { Dia() },
    val grupos: List<Grupo> = gruposIniciales(),
    val apps: Map<String, ModoApp> = emptyMap(),
    /** Qué hacer con las apps que no están en ningún grupo. */
    val bloquearSinGrupo: Boolean = true,
    /** Cambio solo para hoy: fecha (aaaa-mm-dd) y hora de inicio; -1 = hoy sin bloqueo. */
    val hoyFecha: String? = null,
    val hoyInicio: Int? = null,
    /** "Bloquear ya": hasta cuándo (epoch ms). */
    val manualHasta: Long = 0,
    /** Pausa en curso hasta (epoch ms) y momento en que se pidió. */
    val pausaHasta: Long = 0,
    val pausaPedida: Long = 0,
    val esperaMin: Int = 2,
    val pausaMin: Int = 15,
) {
    fun toJson(): String = JSONObject().apply {
        put("dias", JSONArray().apply {
            dias.forEach { put(JSONObject().put("on", it.on).put("inicio", it.inicio).put("fin", it.fin)) }
        })
        put("grupos", JSONArray().apply {
            grupos.forEach {
                put(JSONObject().put("id", it.id).put("nombre", it.nombre).put("bloquear", it.bloquear)
                    .put("apps", JSONArray(it.apps.toList())))
            }
        })
        put("apps", JSONObject().apply { apps.forEach { (k, v) -> put(k, v.name) } })
        put("bloquearSinGrupo", bloquearSinGrupo)
        hoyFecha?.let { put("hoyFecha", it) }
        hoyInicio?.let { put("hoyInicio", it) }
        put("manualHasta", manualHasta)
        put("pausaHasta", pausaHasta)
        put("pausaPedida", pausaPedida)
        put("esperaMin", esperaMin)
        put("pausaMin", pausaMin)
    }.toString()

    companion object {
        fun fromJson(s: String): Config = try {
            val o = JSONObject(s)
            val d = Config()
            val diasJ = o.optJSONArray("dias")
            val dias = if (diasJ != null && diasJ.length() == 7) List(7) { i ->
                val x = diasJ.getJSONObject(i)
                Dia(x.optBoolean("on", true), x.optInt("inicio", 20 * 60), x.optInt("fin", 7 * 60))
            } else d.dias
            val gj = o.optJSONArray("grupos")
            val grupos = if (gj != null) List(gj.length()) { i ->
                val x = gj.getJSONObject(i)
                val a = x.optJSONArray("apps") ?: JSONArray()
                Grupo(x.getString("id"), x.optString("nombre"), x.optBoolean("bloquear", true),
                    List(a.length()) { a.getString(it) }.toSet())
            } else d.grupos
            val aj = o.optJSONObject("apps")
            val apps = mutableMapOf<String, ModoApp>()
            aj?.keys()?.forEach { k ->
                runCatching { ModoApp.valueOf(aj.getString(k)) }.getOrNull()?.let { apps[k] = it }
            }
            Config(
                dias = dias,
                grupos = grupos,
                apps = apps,
                bloquearSinGrupo = o.optBoolean("bloquearSinGrupo", true),
                hoyFecha = if (o.has("hoyFecha")) o.getString("hoyFecha") else null,
                hoyInicio = if (o.has("hoyInicio")) o.getInt("hoyInicio") else null,
                manualHasta = o.optLong("manualHasta", 0),
                pausaHasta = o.optLong("pausaHasta", 0),
                pausaPedida = o.optLong("pausaPedida", 0),
                esperaMin = o.optInt("esperaMin", 2),
                pausaMin = o.optInt("pausaMin", 15),
            )
        } catch (e: Exception) {
            Config()
        }

        fun gruposIniciales() = listOf(
            Grupo("redes", "Redes sociales", true, setOf(
                "com.instagram.android", "com.facebook.katana", "com.facebook.lite",
                "com.zhiliaoapp.musically", "com.ss.android.ugc.trill", "com.twitter.android",
                "com.linkedin.android", "com.reddit.frontpage", "com.pinterest",
                "com.snapchat.android", "com.instagram.barcelona",
            )),
            Grupo("video", "Vídeo y series", true, setOf(
                "com.google.android.youtube", "com.netflix.mediaclient", "com.amazon.avod.thirdpartyclient",
                "com.disney.disneyplus", "com.hbo.hbonow", "com.wbd.stream", "tv.twitch.android.app",
                "com.movistarplus.androidapp", "es.rtve.rtveplay", "com.atresmedia.atresplayer",
            )),
            Grupo("navegador", "Navegadores", true, setOf(
                "com.android.chrome", "org.mozilla.firefox", "com.mi.globalbrowser",
                "com.brave.browser", "com.microsoft.emmx", "com.opera.browser",
            )),
            Grupo("juegos", "Juegos", true, emptySet()),
            Grupo("mensajes", "Mensajería", false, setOf(
                "com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger",
            )),
        )
    }
}
