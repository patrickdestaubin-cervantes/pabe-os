package com.pabe.os

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.TextButton
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import com.pabe.os.bloqueo.Almacen
import com.pabe.os.ui.PantallaAjustes
import com.pabe.os.ui.PantallaApps
import com.pabe.os.ui.PantallaHorario
import com.pabe.os.ui.PantallaInicio

val Verde = Color(0xFF12A594)

class BloqueoActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Almacen.init(this)
        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = Verde,
                    secondaryContainer = Color(0xFFCDEFEA),
                    background = Color.White,
                    surface = Color.White,
                )
            ) { AppPabe(volver = { finish() }) }
        }
    }
}

@Composable
fun AppPabe(volver: () -> Unit) {
    var tab by rememberSaveable { mutableIntStateOf(0) }
    val c by Almacen.config.collectAsState()
    Scaffold(
        topBar = {
            TextButton(onClick = volver, modifier = Modifier.statusBarsPadding()) { Text("← Volver a PABE") }
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(selected = tab == 0, onClick = { tab = 0 },
                    icon = { Icon(Icons.Filled.Home, null) }, label = { Text("Inicio") })
                NavigationBarItem(selected = tab == 1, onClick = { tab = 1 },
                    icon = { Icon(Icons.Filled.DateRange, null) }, label = { Text("Horario") })
                NavigationBarItem(selected = tab == 2, onClick = { tab = 2 },
                    icon = { Icon(Icons.Filled.List, null) }, label = { Text("Apps") })
                NavigationBarItem(selected = tab == 3, onClick = { tab = 3 },
                    icon = { Icon(Icons.Filled.Settings, null) }, label = { Text("Ajustes") })
            }
        }
    ) { pad ->
        val m = Modifier.padding(pad)
        when (tab) {
            0 -> PantallaInicio(c, m)
            1 -> PantallaHorario(c, m)
            2 -> PantallaApps(c, m)
            else -> PantallaAjustes(c, m)
        }
    }
}
