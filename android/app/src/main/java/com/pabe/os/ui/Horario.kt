package com.pabe.os.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.pabe.os.bloqueo.Almacen
import com.pabe.os.bloqueo.Config
import com.pabe.os.bloqueo.Motor

@Composable
fun PantallaHorario(c: Config, modifier: Modifier) {
    val ctx = LocalContext.current
    val ahora by rememberAhora()
    val cerrado = Motor.configCerrada(c, ahora)

    fun cambiarDia(i: Int, f: (com.pabe.os.bloqueo.Dia) -> com.pabe.os.bloqueo.Dia) =
        Almacen.ajustar { cfg -> cfg.copy(dias = cfg.dias.mapIndexed { k, d -> if (k == i) f(d) else d }) }

    Column(modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        Titulo("Horario", "Cada día: desde qué hora se bloquea y hasta cuándo.")
        if (cerrado) AvisoCerrado(Motor.bloqueoHasta(c))

        c.dias.forEachIndexed { i, d ->
            Card(Modifier.padding(horizontal = 16.dp, vertical = 6.dp).fillMaxWidth()) {
                Column(Modifier.padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(nombresDias[i], fontWeight = FontWeight.Bold, fontSize = 18.sp, modifier = Modifier.weight(1f))
                        Text(if (d.on) "Bloquear" else "Libre", color = Color(0xFF5F6B7A))
                        Switch(
                            checked = d.on,
                            onCheckedChange = { v -> cambiarDia(i) { it.copy(on = v) } },
                            enabled = !cerrado,
                            modifier = Modifier.padding(start = 8.dp),
                        )
                    }
                    if (d.on) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            TextButton(enabled = !cerrado, onClick = {
                                pedirHora(ctx, d.inicio) { m -> cambiarDia(i) { it.copy(inicio = m) } }
                            }) { Text("Desde ${hhmm(d.inicio)}", fontSize = 18.sp) }
                            Text("→")
                            TextButton(enabled = !cerrado, onClick = {
                                pedirHora(ctx, d.fin) { m -> cambiarDia(i) { it.copy(fin = m) } }
                            }) { Text("Hasta ${hhmm(d.fin)}", fontSize = 18.sp) }
                            if (d.fin <= d.inicio) Text("(día sig.)", color = Color(0xFF5F6B7A), fontSize = 13.sp)
                        }
                    }
                }
            }
        }

        Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(enabled = !cerrado, onClick = {
                Almacen.ajustar { cfg -> cfg.copy(dias = List(7) { cfg.dias[0] }) }
            }) { Text("Lunes → todos") }
            OutlinedButton(enabled = !cerrado, onClick = {
                Almacen.ajustar { cfg -> cfg.copy(dias = List(7) { k -> if (k < 5) cfg.dias[0] else cfg.dias[k] }) }
            }) { Text("Lunes → laborables") }
        }
        Text(
            "Para cambiar solo hoy, usa «Cambiar hora» en Inicio.",
            modifier = Modifier.padding(horizontal = 20.dp),
            color = Color(0xFF5F6B7A),
        )
        Spacer(Modifier.height(24.dp))
    }
}
