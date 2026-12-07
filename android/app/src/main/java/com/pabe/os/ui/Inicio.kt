package com.pabe.os.ui

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.pabe.os.Verde
import com.pabe.os.bloqueo.Almacen
import com.pabe.os.bloqueo.Config
import com.pabe.os.bloqueo.Motor

const val URL_PABE = "https://patrickdestaubin-cervantes.github.io/pabe-os/"

@Composable
fun PantallaInicio(c: Config, modifier: Modifier) {
    val ctx = LocalContext.current
    val ahora by rememberAhora()
    val ms = Motor.aMillis(ahora)
    val hasta = Motor.bloqueoHasta(c, ahora)
    val pausa = c.pausaHasta > ms
    val activo = remember(ahora.minute, ahora.second / 3) { servicioActivo(ctx) }
    val bateria = remember(ahora.minute, ahora.second / 3) { bateriaLibre(ctx) }
    var confirmarYa by remember { mutableStateOf(false) }

    Column(modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        Titulo("PABE", "Bloqueo")

        if (!activo || !bateria) TarjetaPermisos(ctx, activo, bateria)

        // Estado
        val (fondo, titulo, sub) = when {
            hasta != null && !pausa -> Triple(Color(0xFF1B2028), "Bloqueado", "hasta las ${hhmm(hasta)}")
            hasta != null -> Triple(Color(0xFF8A5A00), "En pausa",
                "hasta las ${hhmm(Motor.deMillis(c.pausaHasta))} · el bloqueo sigue hasta las ${hhmm(hasta)}")
            else -> {
                val p = Motor.proximoInicio(c, ahora)
                val txt = when {
                    p == null -> "Sin bloqueos programados"
                    p.toLocalDate() == ahora.toLocalDate() -> "Hoy se bloquea a las ${hhmm(p)}"
                    p.toLocalDate() == ahora.toLocalDate().plusDays(1) -> "Mañana se bloquea a las ${hhmm(p)}"
                    else -> "Próximo bloqueo: ${nombresDias[Motor.indiceDia(p.toLocalDate())].lowercase()} a las ${hhmm(p)}"
                }
                Triple(Verde, "Libre", txt)
            }
        }
        Card(
            Modifier.padding(16.dp).fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = fondo),
        ) {
            Column(Modifier.padding(24.dp)) {
                Text(titulo, color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.Bold)
                Text(sub, color = Color.White.copy(alpha = 0.9f), fontSize = 17.sp)
                if (!activo) {
                    Spacer(Modifier.height(8.dp))
                    Text("⚠ El bloqueo está apagado en Accesibilidad", color = Color(0xFFFFD27A), fontSize = 14.sp)
                }
            }
        }

        if (hasta == null) {
            TarjetaHoy(ctx, c, ahora)
            Button(
                onClick = { confirmarYa = true },
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth().height(52.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1B2028)),
            ) { Text("Bloquear ya", fontSize = 17.sp) }
        } else {
            TarjetaPausa(c, ms)
        }

        OutlinedButton(
            onClick = {
                runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(URL_PABE))) }
            },
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth().height(52.dp),
        ) { Text("Abrir PABE en la web", fontSize = 16.sp) }
        Spacer(Modifier.height(24.dp))
    }

    if (confirmarYa) {
        val fin = Motor.finParaBloquearYa(c, ahora)
        AlertDialog(
            onDismissRequest = { confirmarYa = false },
            title = { Text("¿Bloquear ya?") },
            text = { Text("Se bloquean las apps hasta las ${hhmm(fin)}. Solo podrás usarlas con una pausa.") },
            confirmButton = {
                TextButton(onClick = {
                    Almacen.cambiar { it.copy(manualHasta = Motor.aMillis(fin), pausaHasta = 0, pausaPedida = 0) }
                    confirmarYa = false
                }) { Text("Bloquear") }
            },
            dismissButton = { TextButton(onClick = { confirmarYa = false }) { Text("Cancelar") } },
        )
    }
}

@Composable
private fun TarjetaPermisos(ctx: Context, activo: Boolean, bateria: Boolean) {
    Card(
        Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = Color(0xFFFFF3E0)),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Para que funcione", fontWeight = FontWeight.Bold, fontSize = 17.sp)
            if (!activo) {
                Text("1. Accesibilidad → Apps descargadas → PABE Bloqueo → activar.")
                Button(onClick = {
                    ctx.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }) { Text("Abrir Accesibilidad") }
            }
            if (!bateria) {
                Text("2. Batería: que Xiaomi no la cierre (Sin restricciones).")
                Button(onClick = {
                    runCatching {
                        ctx.startActivity(
                            Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + ctx.packageName))
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        )
                    }.onFailure { abrirInfoApp(ctx) }
                }) { Text("Quitar límite de batería") }
            }
            Text("3. Inicio automático (Xiaomi): activar PABE.")
            Button(onClick = { abrirAutoinicio(ctx) }) { Text("Abrir Inicio automático") }
        }
    }
}

fun abrirInfoApp(ctx: Context) {
    runCatching {
        ctx.startActivity(
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.packageName))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
    }
}

fun abrirAutoinicio(ctx: Context) {
    val i = Intent().setComponent(
        ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")
    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { ctx.startActivity(i) }.onFailure { abrirInfoApp(ctx) }
}

@Composable
private fun TarjetaHoy(ctx: Context, c: Config, ahora: java.time.LocalDateTime) {
    val hoy = ahora.toLocalDate()
    val inicio = Motor.inicioDe(c, hoy)
    val cambiado = c.hoyFecha == hoy.toString() && c.hoyInicio != null
    Card(Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text("Hoy, ${nombresDias[Motor.indiceDia(hoy)].lowercase()}", fontWeight = FontWeight.Bold, fontSize = 17.sp)
            Text(
                (if (inicio == null) "Sin bloqueo" else "Bloqueo desde las ${hhmm(inicio)} hasta las ${hhmm(c.dias[Motor.indiceDia(hoy)].fin)}") +
                    (if (cambiado) " (solo hoy)" else ""),
                color = Color(0xFF5F6B7A),
            )
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = {
                    pedirHora(ctx, inicio ?: (20 * 60)) { m ->
                        Almacen.cambiar { it.copy(hoyFecha = hoy.toString(), hoyInicio = m) }
                    }
                }) { Text("Cambiar hora") }
                if (cambiado) {
                    OutlinedButton(onClick = { Almacen.cambiar { it.copy(hoyFecha = null, hoyInicio = null) } }) {
                        Text("Horario normal")
                    }
                } else if (inicio != null) {
                    OutlinedButton(onClick = { Almacen.cambiar { it.copy(hoyFecha = hoy.toString(), hoyInicio = -1) } }) {
                        Text("Hoy sin bloqueo")
                    }
                }
            }
        }
    }
}

@Composable
private fun TarjetaPausa(c: Config, ms: Long) {
    Card(Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val esperaMs = c.esperaMin * 60_000L
            val listo = c.pausaPedida + esperaMs
            val pedidaVigente = c.pausaPedida > 0 && ms < listo + 10 * 60_000L
            when {
                c.pausaHasta > ms -> {
                    Text("Pausa en curso", fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    Text("Las apps se vuelven a bloquear a las ${hhmm(Motor.deMillis(c.pausaHasta))}.")
                    OutlinedButton(onClick = { Almacen.cambiar { it.copy(pausaHasta = 0) } }) { Text("Terminar pausa ya") }
                }
                pedidaVigente && ms < listo -> {
                    val s = ((listo - ms) / 1000).toInt()
                    Text("Pausa pedida", fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    Text("Espera %d:%02d. ¿Seguro que la necesitas?".format(s / 60, s % 60), fontSize = 20.sp)
                    OutlinedButton(onClick = { Almacen.cambiar { it.copy(pausaPedida = 0) } }) { Text("Cancelar") }
                }
                pedidaVigente -> {
                    Text("Ya puedes empezar la pausa", fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    Button(onClick = {
                        Almacen.cambiar {
                            it.copy(pausaHasta = System.currentTimeMillis() + it.pausaMin * 60_000L, pausaPedida = 0)
                        }
                    }) { Text("Empezar pausa de ${c.pausaMin} min") }
                    OutlinedButton(onClick = { Almacen.cambiar { it.copy(pausaPedida = 0) } }) { Text("Mejor no") }
                }
                else -> {
                    Text("¿Necesitas el móvil un momento?", fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    Text(
                        if (c.esperaMin > 0) "Pide una pausa: tendrás que esperar ${c.esperaMin} min y luego tendrás ${c.pausaMin} min libres."
                        else "Pausa de ${c.pausaMin} min libres.",
                        color = Color(0xFF5F6B7A),
                    )
                    Button(onClick = {
                        Almacen.cambiar {
                            if (it.esperaMin <= 0) it.copy(pausaHasta = System.currentTimeMillis() + it.pausaMin * 60_000L)
                            else it.copy(pausaPedida = System.currentTimeMillis())
                        }
                    }) { Text("Pedir una pausa") }
                }
            }
        }
    }
    Spacer(Modifier.width(1.dp))
}
