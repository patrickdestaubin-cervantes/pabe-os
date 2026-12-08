package com.pabe.os.bloqueo

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import com.pabe.os.BloqueoActivity
import com.pabe.os.MainActivity
import java.time.format.DateTimeFormatter

/**
 * Servicio de accesibilidad: solo escucha qué app pasa a primer plano.
 * Si toca bloquearla, tapa la pantalla con el aviso de PABE.
 */
class BloqueoService : AccessibilityService() {

    private val handler = Handler(Looper.getMainLooper())
    private var actual: String? = null
    private var permitidas: Set<String> = emptySet()
    private var ultimaRecarga = 0L
    private var tapa: View? = null
    private var tapaTexto: TextView? = null
    private var tapaApp: TextView? = null

    private val tic = object : Runnable {
        override fun run() {
            runCatching { revisar() }
            handler.postDelayed(this, 15_000)
        }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        Almacen.init(this)
        recargarPermitidas(true)
        activo = true
        handler.removeCallbacks(tic)
        handler.post(tic)
    }

    // un fallo al mirar una ventana nunca debe cerrar la app entera
    override fun onAccessibilityEvent(e: AccessibilityEvent?) { runCatching { evento(e) } }

    private fun evento(e: AccessibilityEvent?) {
        if (e == null || e.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = e.packageName?.toString() ?: return
        if (pkg == packageName) {
            // Ventanas propias: solo cuenta la app PABE, no el aviso de bloqueo.
            val cls = e.className?.toString()
            if (cls != MainActivity::class.java.name && cls != BloqueoActivity::class.java.name) return
        }
        if (pkg == "com.android.systemui") return
        recargarPermitidas(false)
        if (esTeclado(pkg)) return
        // Solo cuentan las pantallas de verdad (actividades). Ventanitas emergentes,
        // avisos o autorrelleno de otra app no cambian la app que estás usando.
        if (pkg != packageName && !esActividad(pkg, e.className?.toString())) return
        val c = Almacen.config.value
        if (pkg in Motor.ayudantes) {
            // Google/Lens abiertos desde una app permitida (p. ej. Chrome): se permiten.
            if (actual != pkg) ayudanteOk = actual != null && libre(actual!!, c)
        } else {
            ayudanteOk = false
        }
        actual = pkg
        revisar()
    }

    private var ayudanteOk = false

    private fun libre(pkg: String, c: Config) =
        pkg in permitidas || !Motor.appBloqueada(c, pkg) || (pkg in Motor.ayudantes && ayudanteOk)

    private fun esActividad(pkg: String, cls: String?): Boolean {
        if (cls.isNullOrEmpty()) return false
        return runCatching {
            packageManager.getActivityInfo(android.content.ComponentName(pkg, cls), 0); true
        }.getOrDefault(false)
    }

    private val teclados = HashSet<String>()
    private fun esTeclado(pkg: String) = pkg in teclados

    private fun recargarPermitidas(forzar: Boolean) {
        val now = System.currentTimeMillis()
        if (!forzar && now - ultimaRecarga < 60_000) return
        ultimaRecarga = now
        permitidas = Motor.siemprePermitidas(this)
        teclados.clear()
        runCatching {
            getSystemService(android.view.inputmethod.InputMethodManager::class.java)
                ?.enabledInputMethodList?.forEach { teclados.add(it.packageName) }
        }
    }

    private fun revisar() {
        val pkg = actual
        val c = Almacen.config.value
        if (pkg != null && Motor.bloqueando(c) && !libre(pkg, c)) {
            mostrarTapa(pkg, c)
        } else {
            quitarTapa()
        }
    }

    private fun nombreApp(pkg: String): String = runCatching {
        val pm = packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    }.getOrDefault(pkg)

    private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    private fun mostrarTapa(pkg: String, c: Config) {
        val hasta = Motor.bloqueoHasta(c)
        val texto = if (hasta != null) "Hasta las " + hasta.format(DateTimeFormatter.ofPattern("HH:mm")) else "Ahora"
        if (tapa != null) {
            tapaTexto?.text = texto
            tapaApp?.text = nombreApp(pkg) + " está bloqueada"
            return
        }
        val wm = getSystemService(WINDOW_SERVICE) as WindowManager

        val raiz = object : FrameLayout(this) {
            override fun dispatchKeyEvent(event: KeyEvent): Boolean {
                if (event.keyCode == KeyEvent.KEYCODE_BACK) {
                    if (event.action == KeyEvent.ACTION_UP) irAlInicio()
                    return true
                }
                return super.dispatchKeyEvent(event)
            }
        }
        raiz.setBackgroundColor(Color.parseColor("#F2111418"))
        raiz.isFocusable = true
        raiz.isFocusableInTouchMode = true

        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(32), dp(32), dp(32), dp(32))
        }
        fun tv(t: String, sp: Float, color: String, bold: Boolean = false) = TextView(this).apply {
            text = t
            setTextColor(Color.parseColor(color))
            textSize = sp
            gravity = Gravity.CENTER
            if (bold) typeface = Typeface.DEFAULT_BOLD
        }
        col.addView(tv("PABE · Bloqueo", 15f, "#12A594", true))
        col.addView(View(this), LinearLayout.LayoutParams(1, dp(24)))
        col.addView(tv("🌙", 56f, "#FFFFFF"))
        col.addView(View(this), LinearLayout.LayoutParams(1, dp(16)))
        val tTexto = tv(texto, 34f, "#FFFFFF", true)
        col.addView(tTexto)
        col.addView(View(this), LinearLayout.LayoutParams(1, dp(8)))
        val tApp = tv(nombreApp(pkg) + " está bloqueada", 17f, "#B8C0CC")
        col.addView(tApp)
        col.addView(View(this), LinearLayout.LayoutParams(1, dp(40)))

        fun boton(t: String, fondo: String, accion: () -> Unit) = Button(this).apply {
            text = t
            isAllCaps = false
            textSize = 17f
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                cornerRadius = dp(28).toFloat()
                setColor(Color.parseColor(fondo))
            }
            setOnClickListener { accion() }
        }
        val lp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(56)).apply { bottomMargin = dp(12) }
        col.addView(boton("Ir al inicio", "#12A594") { irAlInicio() }, lp)
        col.addView(boton("Abrir Bloqueo (pausa)", "#2A313B") {
            quitarTapa()
            startActivity(Intent(this, BloqueoActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }, LinearLayout.LayoutParams(lp))

        raiz.addView(col, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER))

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT,
        )
        runCatching {
            wm.addView(raiz, params)
            tapa = raiz
            tapaTexto = tTexto
            tapaApp = tApp
            raiz.requestFocus()
        }
    }

    private fun irAlInicio() {
        performGlobalAction(GLOBAL_ACTION_HOME)
        quitarTapa()
    }

    private fun quitarTapa() {
        val v = tapa ?: return
        runCatching { (getSystemService(WINDOW_SERVICE) as WindowManager).removeView(v) }
        tapa = null
        tapaTexto = null
        tapaApp = null
    }

    override fun onInterrupt() {}

    override fun onDestroy() {
        activo = false
        handler.removeCallbacks(tic)
        quitarTapa()
        super.onDestroy()
    }

    companion object {
        /** true mientras el servicio está encendido (para la pantalla de Inicio). */
        @Volatile
        var activo = false
    }
}
