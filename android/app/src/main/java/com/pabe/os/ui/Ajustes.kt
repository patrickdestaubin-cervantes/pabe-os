package com.pabe.os.ui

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
import androidx.compose.material3.Card
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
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
fun PantallaAjustes(c: Config, modifier: Modifier) {
    val ctx = LocalContext.current
    val ahora by rememberAhora()
    val cerrado = Motor.configCerrada(c, ahora)
    val version = runCatching { ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName }.getOrNull() ?: ""

    Column(modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        Titulo("Ajustes", "Cómo de difícil es saltarse el bloqueo.")
        if (cerrado) AvisoCerrado(Motor.bloqueoHasta(c))

        Contador(
            "Espera antes de una pausa", "${c.esperaMin} min", !cerrado,
            menos = { Almacen.ajustar { it.copy(esperaMin = (it.esperaMin - 1).coerceAtLeast(0)) } },
            mas = { Almacen.ajustar { it.copy(esperaMin = (it.esperaMin + 1).coerceAtMost(30)) } },
        )
        Contador(
            "Duración de la pausa", "${c.pausaMin} min", !cerrado,
            menos = { Almacen.ajustar { it.copy(pausaMin = (it.pausaMin - 5).coerceAtLeast(5)) } },
            mas = { Almacen.ajustar { it.copy(pausaMin = (it.pausaMin + 5).coerceAtMost(120)) } },
        )

        Card(Modifier.padding(16.dp).fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("Permisos", fontWeight = FontWeight.Bold, fontSize = 17.sp)
                Spacer(Modifier.height(8.dp))
                OutlinedButton(onClick = { abrirAutoinicio(ctx) }) { Text("Inicio automático (Xiaomi)") }
                OutlinedButton(onClick = { abrirInfoApp(ctx) }) { Text("Información de la app / batería") }
            }
        }

        Text(
            "Cómo funciona: PABE Bloqueo solo mira qué app se abre. Si está bloqueada y estás en horario, " +
                "tapa la pantalla. Teléfono, mensajes, reloj, teclado y ajustes nunca se bloquean. " +
                "Todo se guarda en este aparato, sin internet.",
            modifier = Modifier.padding(horizontal = 20.dp),
            color = Color(0xFF5F6B7A),
        )
        Spacer(Modifier.height(12.dp))
        Text("Versión $version", modifier = Modifier.padding(horizontal = 20.dp), color = Color(0xFF9AA4B2), fontSize = 13.sp)
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun Contador(titulo: String, valor: String, enabled: Boolean, menos: () -> Unit, mas: () -> Unit) {
    Card(Modifier.padding(horizontal = 16.dp, vertical = 6.dp).fillMaxWidth()) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(titulo, modifier = Modifier.weight(1f), fontSize = 16.sp)
            OutlinedButton(onClick = menos, enabled = enabled) { Text("−", fontSize = 18.sp) }
            Text(valor, modifier = Modifier.padding(horizontal = 12.dp), fontWeight = FontWeight.Bold, fontSize = 16.sp)
            OutlinedButton(onClick = mas, enabled = enabled) { Text("+", fontSize = 18.sp) }
            Spacer(Modifier.width(0.dp))
        }
    }
}
