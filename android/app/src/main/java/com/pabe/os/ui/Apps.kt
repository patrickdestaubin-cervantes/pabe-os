package com.pabe.os.ui

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.graphics.drawable.toBitmap
import com.pabe.os.bloqueo.Almacen
import com.pabe.os.bloqueo.Config
import com.pabe.os.bloqueo.Grupo
import com.pabe.os.bloqueo.ModoApp
import com.pabe.os.bloqueo.Motor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

data class InfoApp(val pkg: String, val nombre: String, val icono: ImageBitmap?)

fun cargarApps(ctx: Context): List<InfoApp> {
    val pm = ctx.packageManager
    val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
    return pm.queryIntentActivities(i, 0)
        .map { it.activityInfo.packageName }
        .distinct()
        .filter { it != ctx.packageName }
        .mapNotNull { pkg ->
            runCatching {
                val ai = pm.getApplicationInfo(pkg, 0)
                val ic = runCatching { pm.getApplicationIcon(ai).toBitmap(96, 96).asImageBitmap() }.getOrNull()
                InfoApp(pkg, pm.getApplicationLabel(ai).toString(), ic)
            }.getOrNull()
        }
        .sortedBy { it.nombre.lowercase() }
}

@Composable
fun PantallaApps(c: Config, modifier: Modifier) {
    val ctx = LocalContext.current
    val apps by produceState<List<InfoApp>?>(null) { value = withContext(Dispatchers.IO) { cargarApps(ctx) } }
    val siempre = remember { Motor.siemprePermitidas(ctx) }
    val ahora by rememberAhora()
    val cerrado = Motor.configCerrada(c, ahora)
    var buscar by remember { mutableStateOf("") }
    var editando by remember { mutableStateOf<Grupo?>(null) }
    val instaladas = remember(apps) { apps?.map { it.pkg }?.toSet() ?: emptySet() }

    LazyColumn(modifier.fillMaxSize()) {
        item { Titulo("Apps", "Qué se bloquea durante el horario.") }
        if (cerrado) item { AvisoCerrado(Motor.bloqueoHasta(c)) }

        item {
            Card(Modifier.padding(horizontal = 16.dp, vertical = 6.dp).fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    Text("Apps que no están en ningún grupo", fontWeight = FontWeight.Bold)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(selected = c.bloquearSinGrupo, enabled = !cerrado,
                            onClick = { Almacen.ajustar { it.copy(bloquearSinGrupo = true) } },
                            label = { Text("Bloquear") })
                        FilterChip(selected = !c.bloquearSinGrupo, enabled = !cerrado,
                            onClick = { Almacen.ajustar { it.copy(bloquearSinGrupo = false) } },
                            label = { Text("Permitir") })
                    }
                }
            }
        }

        item {
            Row(Modifier.padding(start = 20.dp, end = 8.dp, top = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Grupos", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                TextButton(enabled = !cerrado, onClick = {
                    editando = Grupo("g" + System.currentTimeMillis(), "", true, emptySet())
                }) {
                    Icon(Icons.Filled.Add, null)
                    Text("Nuevo grupo")
                }
            }
        }
        items(c.grupos, key = { it.id }) { g ->
            val n = if (apps == null) g.apps.size else g.apps.count { it in instaladas }
            Card(
                Modifier.padding(horizontal = 16.dp, vertical = 6.dp).fillMaxWidth()
                    .clickable(enabled = !cerrado) { editando = g }
            ) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(g.nombre, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                        Text("$n apps · tocar para editar", color = Color(0xFF5F6B7A), fontSize = 13.sp)
                    }
                    FilterChip(selected = g.bloquear, enabled = !cerrado,
                        onClick = { cambiarGrupo(g.copy(bloquear = true)) }, label = { Text("Bloquear") })
                    Spacer(Modifier.size(6.dp))
                    FilterChip(selected = !g.bloquear, enabled = !cerrado,
                        onClick = { cambiarGrupo(g.copy(bloquear = false)) }, label = { Text("Permitir") })
                }
            }
        }

        item {
            Text("Apps una a una", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(start = 20.dp, top = 20.dp, bottom = 4.dp))
            OutlinedTextField(
                value = buscar, onValueChange = { buscar = it },
                leadingIcon = { Icon(Icons.Filled.Search, null) },
                placeholder = { Text("Buscar app") }, singleLine = true,
                modifier = Modifier.padding(horizontal = 16.dp).fillMaxWidth(),
            )
        }
        val lista = apps
        if (lista == null) {
            item { Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() } }
        } else {
            val filtradas = lista.filter { buscar.isBlank() || it.nombre.contains(buscar, ignoreCase = true) }
            items(filtradas, key = { it.pkg }) { a ->
                FilaApp(a, c, a.pkg in siempre, cerrado)
                HorizontalDivider(Modifier.padding(start = 72.dp))
            }
        }
        item { Spacer(Modifier.height(24.dp)) }
    }

    editando?.let { g ->
        EditorGrupo(
            grupo = g,
            nuevo = c.grupos.none { it.id == g.id },
            apps = apps ?: emptyList(),
            siempre = siempre,
            cerrar = { editando = null },
        )
    }
}

private fun cambiarGrupo(g: Grupo) = Almacen.ajustar { cfg ->
    if (cfg.grupos.any { it.id == g.id }) cfg.copy(grupos = cfg.grupos.map { if (it.id == g.id) g else it })
    else cfg.copy(grupos = cfg.grupos + g)
}

@Composable
private fun Icono(a: InfoApp) {
    val ic = a.icono
    if (ic != null) Image(ic, null, Modifier.size(40.dp))
    else Box(Modifier.size(40.dp).background(Color(0xFFE6E9EE), RoundedCornerShape(10.dp)))
}

@Composable
private fun FilaApp(a: InfoApp, c: Config, siempre: Boolean, cerrado: Boolean) {
    var menu by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Icono(a)
        Column(Modifier.weight(1f).padding(start = 16.dp)) {
            Text(a.nombre, fontSize = 16.sp)
            val bloq = !siempre && Motor.appBloqueada(c, a.pkg)
            Text(
                if (siempre) "Siempre permitida" else Motor.motivo(c, a.pkg),
                fontSize = 13.sp,
                color = if (bloq) Color(0xFFC62828) else Color(0xFF2E7D32),
            )
        }
        if (!siempre) {
            Box {
                val modo = c.apps[a.pkg] ?: ModoApp.AUTO
                TextButton(enabled = !cerrado, onClick = { menu = true }) {
                    Text(when (modo) { ModoApp.AUTO -> "Auto"; ModoApp.BLOQUEAR -> "Bloquear"; ModoApp.PERMITIR -> "Permitir" })
                }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    fun poner(m: ModoApp) {
                        Almacen.ajustar { cfg ->
                            cfg.copy(apps = if (m == ModoApp.AUTO) cfg.apps - a.pkg else cfg.apps + (a.pkg to m))
                        }
                        menu = false
                    }
                    DropdownMenuItem(text = { Text("Auto (según su grupo)") }, onClick = { poner(ModoApp.AUTO) })
                    DropdownMenuItem(text = { Text("Bloquear siempre") }, onClick = { poner(ModoApp.BLOQUEAR) })
                    DropdownMenuItem(text = { Text("Permitir siempre") }, onClick = { poner(ModoApp.PERMITIR) })
                }
            }
        }
    }
}

@Composable
private fun EditorGrupo(grupo: Grupo, nuevo: Boolean, apps: List<InfoApp>, siempre: Set<String>, cerrar: () -> Unit) {
    var nombre by remember { mutableStateOf(grupo.nombre) }
    var sel by remember { mutableStateOf(grupo.apps) }
    var buscar by remember { mutableStateOf("") }
    var borrar by remember { mutableStateOf(false) }

    Dialog(onDismissRequest = cerrar, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxSize(), color = Color.White) {
            Column(Modifier.safeDrawingPadding().imePadding()) {
                Row(Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = cerrar) { Text("Cancelar") }
                    Text(if (nuevo) "Nuevo grupo" else "Editar grupo", fontWeight = FontWeight.Bold, fontSize = 18.sp,
                        modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                    TextButton(onClick = {
                        cambiarGrupo(grupo.copy(nombre = nombre.ifBlank { "Grupo" }, apps = sel))
                        cerrar()
                    }) { Text("Guardar", fontWeight = FontWeight.Bold) }
                }
                OutlinedTextField(
                    value = nombre, onValueChange = { nombre = it }, label = { Text("Nombre del grupo") }, singleLine = true,
                    modifier = Modifier.padding(horizontal = 16.dp).fillMaxWidth(),
                )
                OutlinedTextField(
                    value = buscar, onValueChange = { buscar = it }, placeholder = { Text("Buscar app") },
                    leadingIcon = { Icon(Icons.Filled.Search, null) }, singleLine = true,
                    modifier = Modifier.padding(16.dp).fillMaxWidth(),
                )
                Text("${sel.count { s -> apps.any { it.pkg == s } }} apps elegidas",
                    modifier = Modifier.padding(horizontal = 20.dp), color = Color(0xFF5F6B7A))
                val lista = apps.filter { it.pkg !in siempre && (buscar.isBlank() || it.nombre.contains(buscar, true)) }
                    .sortedByDescending { it.pkg in grupo.apps }
                LazyColumn(Modifier.weight(1f)) {
                    items(lista, key = { it.pkg }) { a ->
                        val marcado = a.pkg in sel
                        Row(
                            Modifier.fillMaxWidth().clickable { sel = if (marcado) sel - a.pkg else sel + a.pkg }
                                .padding(horizontal = 16.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icono(a)
                            Text(a.nombre, modifier = Modifier.weight(1f).padding(start = 16.dp), fontSize = 16.sp)
                            Checkbox(checked = marcado, onCheckedChange = { sel = if (it) sel + a.pkg else sel - a.pkg })
                        }
                    }
                }
                if (!nuevo) {
                    TextButton(onClick = { borrar = true }, modifier = Modifier.padding(8.dp)) {
                        Text("Borrar este grupo", color = Color(0xFFC62828))
                    }
                }
            }
        }
    }
    if (borrar) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { borrar = false },
            title = { Text("¿Borrar «${grupo.nombre}»?") },
            text = { Text("Las apps no se borran; solo se quitan de este grupo.") },
            confirmButton = {
                TextButton(onClick = {
                    Almacen.ajustar { cfg -> cfg.copy(grupos = cfg.grupos.filter { it.id != grupo.id }) }
                    borrar = false
                    cerrar()
                }) { Text("Borrar") }
            },
            dismissButton = { TextButton(onClick = { borrar = false }) { Text("Cancelar") } },
        )
    }
}
