plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.pabe.os"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.pabe.os"
        minSdk = 26
        targetSdk = 35
        versionCode = (System.getenv("PABE_VERSION_CODE") ?: "1").toInt()
        versionName = "0.1." + (System.getenv("PABE_VERSION_CODE") ?: "1")
    }

    signingConfigs {
        create("pabe") {
            // Clave propia para instalar por APK y poder actualizar encima.
            storeFile = rootProject.file("pabe.keystore")
            storePassword = "pabe-android"
            keyAlias = "pabe"
            keyPassword = "pabe-android"
            // firmas v1+v2+v3: algunos Samsung no abren el APK solo con v2 («no se ha podido analizar el paquete»)
            enableV1Signing = true
            enableV2Signing = true
            enableV3Signing = true
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("pabe")
        }
        debug {
            signingConfig = signingConfigs.getByName("pabe")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true }
    // librerías comprimidas y extraídas al instalar (más compatible con instaladores de algunos móviles)
    packaging { jniLibs { useLegacyPackaging = true } }
}

dependencies {
    val bom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(bom)
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.browser:browser:1.8.0")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-core")
}
