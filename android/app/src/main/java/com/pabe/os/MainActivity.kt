package com.pabe.os

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import com.pabe.os.bloqueo.Almacen
import org.json.JSONArray
import org.json.JSONObject

/**
 * PABE: abre la web de PABE a pantalla completa (todos los módulos) y añade el módulo nativo Bloqueo.
 * La web guarda su copia para funcionar sin conexión; cada mejora de la web llega sola.
 */
class MainActivity : ComponentActivity() {

    companion object {
        const val BASE = "https://patrickdestaubin-cervantes.github.io/pabe-os/"
        private const val MAX_COMPARTIR = 60L * 1024 * 1024
        private const val TROZO = 512 * 1024
    }

    private lateinit var web: WebView
    private var listo = false
    private val pendientes = mutableListOf<String>()
    private var archivos: ValueCallback<Array<Uri>>? = null
    private var permisoWeb: PermissionRequest? = null

    private val elegirArchivo = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        archivos?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r.resultCode, r.data))
        archivos = null
    }

    private val pedirMicro = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        val p = permisoWeb ?: return@registerForActivityResult
        if (ok) p.grant(p.resources) else p.deny()
        permisoWeb = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Almacen.init(this)
        montarWeb()
        // Si Android cerró la pantalla en segundo plano y la vuelve a crear, «restoreState» de la web suele dejarla EN BLANCO.
        // Por eso siempre se carga PABE de nuevo, en el sitio donde estaba.
        val antes = savedInstanceState?.getString("url")?.takeIf { it.startsWith(BASE) }
        web.loadUrl(antes ?: (BASE + "#notas"))
        if (savedInstanceState == null) recibir(intent) // al girar la pantalla no se vuelve a compartir lo mismo

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
            }
        })
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun montarWeb() {
        listo = false
        web = WebView(this)
        web.setBackgroundColor(Color.WHITE)
        web.layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        setContentView(web)

        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            cacheMode = WebSettings.LOAD_DEFAULT
            userAgentString = "$userAgentString PABEApp/1"
        }
        web.addJavascriptInterface(Puente(), "PabeApp")

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean = abrirFuera(req.url)
            /**
             * Con la app en segundo plano, Android a veces cierra el motor de la web para liberar memoria.
             * Si no se atiende, se cierra toda la app («PABE sigue sin funcionar»): se monta una web nueva y sigue.
             */
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                if (view !== web) return true
                apuntar("motor de la web cerrado (crash=${detail.didCrash()}): se vuelve a abrir")
                rehacerWeb()
                return true
            }
            override fun onPageFinished(view: WebView, url: String) {
                if (!url.startsWith(BASE)) return
                listo = true
                subirError()
                val l = pendientes.toList(); pendientes.clear()
                l.forEach { web.evaluateJavascript(it, null) }
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val audio = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                    if (!audio) { request.grant(request.resources); return@runOnUiThread }
                    if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(request.resources)
                    } else {
                        permisoWeb = request
                        pedirMicro.launch(Manifest.permission.RECORD_AUDIO)
                    }
                }
            }

            override fun onShowFileChooser(view: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                archivos?.onReceiveValue(null)
                archivos = cb
                return runCatching { elegirArchivo.launch(params.createIntent()); true }.getOrElse { archivos = null; false }
            }
        }
        web.setDownloadListener { url, _, _, _, _ ->
            if (url.startsWith("http")) runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
        }
    }

    /**
     * Si la app se cerró sola (error, error nativo, «no responde», falta de memoria…), lo sube a la nube
     * (ajustes «ui:app-error») para poder verlo y arreglarlo. Usa el registro del propio Android, que ve también
     * los cierres que la app no puede atrapar.
     */
    private fun subirError() {
        val partes = mutableListOf<String>()
        val f = java.io.File(filesDir, "ultimo-error.txt")
        if (f.exists()) runCatching { partes.add(f.readText()) }
        val prefs = getSharedPreferences("errores", MODE_PRIVATE)
        var ultimo = prefs.getLong("visto", 0L)
        if (android.os.Build.VERSION.SDK_INT >= 30) runCatching {
            val am = getSystemService(android.app.ActivityManager::class.java)
            val nuevos = am.getHistoricalProcessExitReasons(packageName, 0, 10).filter { it.timestamp > ultimo }
            if (ultimo == 0L) { // primera vez: solo se miran los de los últimos 3 días
                val corte = System.currentTimeMillis() - 3 * 86_400_000L
                nuevos.filter { it.timestamp > corte }
            } else nuevos
        }.getOrNull()?.forEach { x ->
            if (x.timestamp > ultimo) ultimo = x.timestamp
            if (x.reason in setOf(android.app.ApplicationExitInfo.REASON_EXIT_SELF, android.app.ApplicationExitInfo.REASON_USER_REQUESTED,
                    android.app.ApplicationExitInfo.REASON_USER_STOPPED, android.app.ApplicationExitInfo.REASON_PACKAGE_UPDATED)) return@forEach
            var t = "cierre ${java.util.Date(x.timestamp)} · motivo ${x.reason} · ${x.description ?: ""} · proceso ${x.processName} · importancia ${x.importance} · memoria ${x.pss / 1024} MB"
            runCatching { x.traceInputStream?.bufferedReader()?.use { r -> t += "\n" + r.readText().take(5000) } }
            partes.add(t)
        }
        prefs.edit().putLong("visto", ultimo).apply()
        if (partes.isEmpty()) return
        val v = runCatching { packageManager.getPackageInfo(packageName, 0).versionName }.getOrNull()
        val texto = "app $v · ${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL} · Android ${android.os.Build.VERSION.RELEASE}\n" + partes.joinToString("\n---\n").take(30000)
        web.evaluateJavascript("import('./js/store.js').then(m=>{const a=(m.uiPrefs.get('app-error')||{}).lista||[];a.unshift({at:Date.now(),texto:" + JSONObject.quote(texto) + "});m.uiPrefs.set('app-error',{lista:a.slice(0,8)});m.syncNow&&setTimeout(m.syncNow,3000);}).catch(()=>{})", null)
        f.delete()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        runCatching { web.url?.let { outState.putString("url", it) } }
    }

    /** PABE ya abierta y le compartes algo (o vuelve la sesión de Chrome): llega aquí. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        recibir(intent)
    }

    // la web se entera de que PABE pasa a segundo plano y vuelve (así sincroniza y busca versión nueva al volver)
    override fun onResume() { super.onResume(); if (::web.isInitialized) runCatching { web.onResume() }; fallos = 0; sinCargar = 0; vigia.removeCallbacks(latido); vigia.postDelayed(latido, 4000) }
    override fun onPause() { vigia.removeCallbacks(latido); if (::web.isInitialized) runCatching { web.onPause() }; super.onPause() }

    /**
     * Vigía contra la «pantalla en blanco que se queda parada»: cada 8 s pregunta a la web si está viva y tiene PABE dibujado.
     * Si no contesta dos veces seguidas (unos 16 s colgada) o la pantalla está vacía, se monta una web nueva y se apunta para revisarlo.
     */
    private val vigia = Handler(Looper.getMainLooper())
    private var esperando = false
    private var fallos = 0
    private var sinCargar = 0
    private val latido: Runnable = object : Runnable {
        override fun run() {
            vigia.postDelayed(this, 8000)
            if (!::web.isInitialized) return
            if (!listo) { // la página no termina de cargar (pantalla en blanco al volver)
                if (++sinCargar >= 3) { sinCargar = 0; apuntar("la web no terminaba de cargar (~24 s): se vuelve a abrir"); rehacerWeb() }
                return
            }
            sinCargar = 0
            if (esperando) {
                if (++fallos >= 2) { fallos = 0; esperando = false; apuntar("la web no respondía (colgada ~16 s): se vuelve a abrir"); rehacerWeb() }
                return
            }
            esperando = true
            val w = web
            w.evaluateJavascript("(function(){var r=document.querySelector('#rail');return r&&r.getBoundingClientRect().height>0?1:0})()") { r ->
                if (w !== web) return@evaluateJavascript
                esperando = false; fallos = 0
                if (r == "0" && w.url?.startsWith(BASE) == true) { apuntar("pantalla vacía (sin la barra de PABE): se recarga"); w.reload() }
            }
        }
    }
    private fun rehacerWeb() {
        val viejo = web
        runCatching { (viejo.parent as? ViewGroup)?.removeView(viejo); viejo.destroy() }
        montarWeb()
        web.loadUrl(BASE + "#notas")
    }
    /** Deja constancia de un problema; se sube a la nube («ui:app-error») cuando la web vuelve a estar lista. */
    private fun apuntar(t: String) {
        runCatching { java.io.File(filesDir, "ultimo-error.txt").appendText("${java.util.Date()} · $t\n") }
    }

    private fun js(code: String) {
        if (listo) web.evaluateJavascript(code, null) else pendientes.add(code)
    }

    /** Enlaces: PABE se queda dentro; el resto se abre con su app o en Chrome. */
    private fun abrirFuera(u: Uri): Boolean {
        val s = u.toString()
        if (s.startsWith(BASE)) return false
        runCatching {
            val i = if (u.scheme == "intent") Intent.parseUri(s, Intent.URI_INTENT_SCHEME) else Intent(Intent.ACTION_VIEW, u)
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(i)
        }.onFailure {
            if (u.scheme == "intent") Intent.parseUri(s, Intent.URI_INTENT_SCHEME).getStringExtra("browser_fallback_url")
                ?.let { f -> runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(f))) } }
        }
        return true
    }

    private fun recibir(i: Intent?) {
        i ?: return
        when (i.action) {
            Intent.ACTION_VIEW -> {
                val d = i.data ?: return
                if (d.scheme == "pabe" && d.host == "sesion") {
                    val s = i.getStringExtra("s") ?: d.getQueryParameter("s") ?: return
                    // Sesión que llega de Chrome tras entrar con Google
                    js("try{localStorage.setItem('pabe:sb'," + JSONObject.quote(s) + ");}catch(e){};location.reload();")
                }
            }
            Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE -> compartir(i)
        }
    }

    /**
     * «Compartir → PABE»: copia los archivos a la caché de la app en segundo plano (sin cargarlos enteros en memoria)
     * y la web los va pidiendo a trozos (PabeApp.trozo). Antes se pasaban enteros en base64 dentro del JavaScript:
     * con fotos o PDF grandes la app se quedaba sin memoria y se cerraba («PABE sigue sin funcionar»).
     */
    private fun compartir(i: Intent) {
        val uris = mutableListOf<Uri>()
        runCatching {
            if (i.action == Intent.ACTION_SEND) {
                @Suppress("DEPRECATION")
                (i.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))?.let { uris.add(it) }
            } else {
                @Suppress("DEPRECATION")
                i.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
            }
        }
        val titulo = i.getStringExtra(Intent.EXTRA_SUBJECT) ?: i.getStringExtra(Intent.EXTRA_TITLE) ?: ""
        val texto = runCatching { i.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString() }.getOrNull() ?: ""
        val id = System.currentTimeMillis().toString(36)
        Thread {
            val files = JSONArray()
            var total = 0L
            val dir = java.io.File(cacheDir, "compartir/$id").apply { mkdirs() }
            uris.forEachIndexed { k, u ->
                runCatching {
                    var nombre = "archivo"
                    runCatching {
                        contentResolver.query(u, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                            if (c.moveToFirst()) nombre = c.getString(0) ?: nombre
                        }
                    }
                    val f = java.io.File(dir, k.toString())
                    var n = 0L
                    contentResolver.openInputStream(u)?.use { inp -> f.outputStream().use { out ->
                        val buf = ByteArray(64 * 1024)
                        while (true) { val r = inp.read(buf); if (r < 0) break; n += r; if (total + n > MAX_COMPARTIR) break; out.write(buf, 0, r) }
                    } } ?: return@runCatching
                    if (total + n > MAX_COMPARTIR) { f.delete(); return@runCatching }
                    total += n
                    files.put(JSONObject().put("k", k).put("name", nombre).put("type", runCatching { contentResolver.getType(u) }.getOrNull() ?: "").put("size", n))
                }
            }
            val meta = JSONObject().put("id", id).put("title", titulo).put("text", texto).put("files", files)
            runOnUiThread {
                js(
                    """(async()=>{try{const m=$meta,c=await caches.open('pabe-share'),
                    base=new URL('./__compartido/'+m.id+'/',location.href).href,out={at:Date.now(),title:m.title,text:m.text,url:'',files:[]};
                    for(const f of m.files){const parts=[];for(let o=0;o<f.size;o+=$TROZO){const b=atob(PabeApp.trozo(m.id,f.k,o,$TROZO)),a=new Uint8Array(b.length);for(let j=0;j<b.length;j++)a[j]=b.charCodeAt(j);parts.push(a);}
                    const key=base+f.k;await c.put(key,new Response(new Blob(parts,{type:f.type})));out.files.push({key,name:f.name,type:f.type});}
                    await c.put(base+'meta',new Response(JSON.stringify(out),{headers:{'Content-Type':'application/json'}}));
                    PabeApp.limpiar(m.id);
                    if(location.hash==='#notas/compartido')location.hash='#notas';setTimeout(()=>location.hash='#notas/compartido',50);}catch(e){console.warn(e);}})()"""
                )
            }
        }.start()
    }

    inner class Puente {
        /** Un trozo (base64) de un archivo compartido, para que la web lo copie sin llenar la memoria. */
        @JavascriptInterface fun trozo(id: String, k: Int, desde: Long, cuanto: Int): String = runCatching {
            if (!id.matches(Regex("[a-z0-9]+"))) return ""
            java.io.RandomAccessFile(java.io.File(cacheDir, "compartir/$id/$k"), "r").use { f ->
                f.seek(desde); val b = ByteArray(minOf(cuanto.toLong(), f.length() - desde).coerceAtLeast(0).toInt()); f.readFully(b)
                Base64.encodeToString(b, Base64.NO_WRAP)
            }
        }.getOrDefault("")

        @JavascriptInterface fun limpiar(id: String) {
            if (id.matches(Regex("[a-z0-9]+"))) runCatching { java.io.File(cacheDir, "compartir/$id").deleteRecursively() }
        }

        /** La web pregunta si está dentro de la app. */
        @JavascriptInterface fun version(): String =
            runCatching { packageManager.getPackageInfo(packageName, 0).versionName }.getOrNull() ?: ""

        @JavascriptInterface fun abrirBloqueo() {
            runOnUiThread { startActivity(Intent(this@MainActivity, BloqueoActivity::class.java)) }
        }

        /** Google no deja entrar desde una app propia: se entra en Chrome y la sesión vuelve a la app. */
        @JavascriptInterface fun login() {
            runOnUiThread {
                val u = Uri.parse(BASE + "#applogin")
                runCatching { CustomTabsIntent.Builder().build().launchUrl(this@MainActivity, u) }
                    .onFailure { runCatching { startActivity(Intent(Intent.ACTION_VIEW, u)) } }
            }
        }
    }
}
