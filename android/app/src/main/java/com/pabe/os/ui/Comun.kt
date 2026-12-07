package com.pabe.os.ui

import android.app.TimePickerDialog
import android.content.ComponentName
import android.content.Context
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.produceState
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.pabe.os.bloqueo.BloqueoService
import com.pabe.os.bloqueo.Motor
import kotlinx.coroutines.delay
import java.time.LocalDateTime

fun hhmm(min: Int) = "%02d:%02d".format(min / 60, min % 60)
fun hhmm(t: LocalDateTime) = "%02d:%02d".format(t.hour, t.minute)

val nombresDias = listOf("Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo")

fun pedirHora(ctx: Context, inicial: Int, ok: (Int) -> Unit) {
    TimePickerDialog(ctx, { _, h, m -> ok(h * 60 + m) }, inicial / 60, inicial % 60, true).show()
}

/** Hora actual que se refresca cada segundo. */
@Composable
fun rememberAhora(): State<LocalDateTime> = produceState(Motor.ahora()) {
    while (true) {
        delay(1000)
        value = Motor.ahora()
    }
}

fun servicioActivo(ctx: Context): Boolean {
    val s = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
        ?: return false
    val yo = ComponentName(ctx, BloqueoService::class.java)
    return s.split(':').any {
        val cn = ComponentName.unflattenFromString(it)
        cn != null && cn.packageName == yo.packageName && cn.className == yo.className
    }
}

fun bateriaLibre(ctx: Context): Boolean {
    val pm = ctx.getSystemService(PowerManager::class.java) ?: return true
    return pm.isIgnoringBatteryOptimizations(ctx.packageName)
}

@Composable
fun Titulo(t: String, sub: String? = null) {
    Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 8.dp)) {
        Text(t, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        if (sub != null) Text(sub, style = MaterialTheme.typography.bodyMedium, color = Color(0xFF5F6B7A))
    }
}

/** Aviso de que la configuración está cerrada mientras dura el bloqueo. */
@Composable
fun AvisoCerrado(hasta: LocalDateTime?) {
    Text(
        "🔒 Durante el bloqueo no se puede cambiar esto" +
            (if (hasta != null) " (hasta las ${hhmm(hasta)})." else "."),
        modifier = Modifier
            .padding(horizontal = 16.dp, vertical = 4.dp)
            .fillMaxWidth()
            .background(Color(0xFFFFF3E0), RoundedCornerShape(12.dp))
            .padding(12.dp),
        style = MaterialTheme.typography.bodyMedium,
    )
}
