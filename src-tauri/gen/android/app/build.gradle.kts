import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("rust")
}

val tauriProperties = Properties().apply {
    val propFile = file("tauri.properties")
    if (propFile.exists()) {
        propFile.inputStream().use { load(it) }
    }
}

// Which installation this package is (L-1): production, "dev" or "test".
// Tauri ties the Java package to its identifier, so test and development
// builds keep that identifier and get their own Android application id
// instead (…notebook.test, …notebook.dev). Android gives each application id
// its own private storage, so none can reach production's notebook. The
// recorded build passes it (ORG_GRADLE_PROJECT_gusInstallation=test), and a
// test build refuses to run under any other application id (src-tauri/src/lib.rs).
val gusInstallation = (project.findProperty("gusInstallation") as String?).orEmpty()
require(gusInstallation in listOf("", "dev", "test")) { "gusInstallation must be empty, dev or test" }

// Release signing (L-4): the key and its passwords stay outside the repository,
// in a properties file the recorded build names (ORG_GRADLE_PROJECT_gusSigning):
// storeFile, storePassword, keyAlias, keyPassword. Without it a release
// package is left unsigned.
val gusSigning = (project.findProperty("gusSigning") as String?)?.let { path ->
    Properties().apply { file(path).inputStream().use { load(it) } }
}

android {
    compileSdk = 37
    namespace = "io.github.stockol.notebook"
    defaultConfig {
        manifestPlaceholders["usesCleartextTraffic"] = "false"
        applicationId = "io.github.stockol.notebook"
        if (gusInstallation.isNotEmpty()) applicationIdSuffix = ".$gusInstallation"
        val name = when (gusInstallation) { "test" -> "Gus Test"; "dev" -> "Gus Development"; else -> "Gus" }
        resValue("string", "app_name", name)
        resValue("string", "main_activity_title", name)
        minSdk = 24
        targetSdk = 37
        versionCode = tauriProperties.getProperty("tauri.android.versionCode", "1").toInt()
        versionName = tauriProperties.getProperty("tauri.android.versionName", "1.0")
    }
    signingConfigs {
        if (gusSigning != null) create("gus") {
            storeFile = file(gusSigning.getProperty("storeFile"))
            storePassword = gusSigning.getProperty("storePassword")
            keyAlias = gusSigning.getProperty("keyAlias")
            keyPassword = gusSigning.getProperty("keyPassword")
        }
    }
    buildTypes {
        getByName("debug") {
            manifestPlaceholders["usesCleartextTraffic"] = "true"
            isDebuggable = true
            isJniDebuggable = true
            isMinifyEnabled = false
            packaging {
                jniLibs.keepDebugSymbols.add("*/arm64-v8a/*.so")
                jniLibs.keepDebugSymbols.add("*/armeabi-v7a/*.so")
                jniLibs.keepDebugSymbols.add("*/x86/*.so")
                jniLibs.keepDebugSymbols.add("*/x86_64/*.so")
            }
        }
        getByName("release") {
            if (gusSigning != null) signingConfig = signingConfigs.getByName("gus")
            optimization {
               enable = true
            }
            proguardFiles(
                *fileTree(".") {
                  include("**/*.pro")
                  exclude("build/**")
                }.files.toTypedArray()
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
    buildFeatures {
        buildConfig = true
        resValues = true // the app's name, per installation (above)
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_1_8
    }
}

rust {
    rootDirRel = "../../../"
}

dependencies {
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.lifecycle:lifecycle-process:2.10.0")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.1.4")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.5.0")
}

apply(from = file("tauri.build.gradle.kts"))
