package com.pabe.os

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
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
        private const val MAX_COMPARTIR = 25 * 1024 * 1024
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

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Almacen.init(this)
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
            override fun onPageFinished(view: WebView, url: String) {
                if (!url.startsWith(BASE)) return
                listo = true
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

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
            }
        })

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl(BASE + "#notas")
        recibir(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        recibir(intent)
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

    /** «Compartir → PABE»: lo deja donde la web lo espera (caché pabe-share) y abre una nota nueva. */
    private fun compartir(i: Intent) {
        val uris = mutableListOf<Uri>()
        if (i.action == Intent.ACTION_SEND) {
            @Suppress("DEPRECATION")
            (i.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))?.let { uris.add(it) }
        } else {
            @Suppress("DEPRECATION")
            i.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
        }
        val files = JSONArray()
        var total = 0
        for (u in uris) {
            runCatching {
                val bytes = contentResolver.openInputStream(u)?.use { it.readBytes() } ?: return@runCatching
                total += bytes.size
                if (total > MAX_COMPARTIR) return@runCatching
                var nombre = "archivo"
                contentResolver.query(u, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                    if (c.moveToFirst()) nombre = c.getString(0) ?: nombre
                }
                files.put(JSONObject().put("name", nombre).put("type", contentResolver.getType(u) ?: "")
                    .put("b64", Base64.encodeToString(bytes, Base64.NO_WRAP)))
            }
        }
        val meta = JSONObject()
            .put("title", i.getStringExtra(Intent.EXTRA_SUBJECT) ?: i.getStringExtra(Intent.EXTRA_TITLE) ?: "")
            .put("text", i.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString() ?: "")
            .put("files", files)
        js(
            """(async()=>{try{const m=$meta,c=await caches.open('pabe-share'),id=Date.now().toString(36)+Math.random().toString(36).slice(2,6),
            base=new URL('./__compartido/'+id+'/',location.href).href,out={at:Date.now(),title:m.title,text:m.text,url:'',files:[]};
            for(let k=0;k<m.files.length;k++){const f=m.files[k],bin=atob(f.b64),a=new Uint8Array(bin.length);for(let j=0;j<bin.length;j++)a[j]=bin.charCodeAt(j);
            const key=base+k;await c.put(key,new Response(new Blob([a],{type:f.type})));out.files.push({key,name:f.name,type:f.type});}
            await c.put(base+'meta',new Response(JSON.stringify(out),{headers:{'Content-Type':'application/json'}}));
            if(location.hash==='#notas/compartido')location.hash='#notas';setTimeout(()=>location.hash='#notas/compartido',50);}catch(e){console.warn(e);}})()"""
        )
    }

    inner class Puente {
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
