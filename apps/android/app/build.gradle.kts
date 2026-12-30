// Levi's Castle Android App Module (M3 Parlor Compose Shell + M2 Data/JNI Skeleton).
// Locks per docs/adr/0001-stack-iced-and-uniffi-shared-core.md and
// docs/adr/0003-android-stockfish19-jni-vs-execve.md.

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

android {
    namespace = "com.leviscastle"
    compileSdk = 36
    // Google Play 16 KB page-size deadline (Feb 1, 2027) requires NDK r28+.
    ndkVersion = "28.0.12674087" // TODO(Verify installed NDK r28+ patch locally/CI)

    defaultConfig {
        applicationId = "com.leviscastle.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0-m4"

        ndk {
            abiFilters += listOf("arm64-v8a")
        }

        externalNativeBuild {
            cmake {
                arguments += listOf(
                    "-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON",
                    "-DCMAKE_SHARED_LINKER_FLAGS=-Wl,-z,max-page-size=16384",
                )
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    // Sync canonical fail-closed assets/models/manifest.json into APK assets without duplicating hashes.
    sourceSets {
        getByName("main") {
            assets.srcDirs("src/main/assets", "../../../assets/models")
        }
    }

    buildFeatures {
        compose = true
    }

    // ADR-0003: Keep uncompressed, 16 KB page-aligned native libraries inside the APK.
    // Stockfish 19 loads in-process via JNI (NOT ProcessBuilder/execve from nativeLibraryDir).
    packaging {
        jniLibs {
            useLegacyPackaging = false
        }
    }

    splits {
        abi {
            isEnable = true
            reset()
            include("arm64-v8a")
            isUniversalApk = false
        }
    }

    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.22.1"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
    arg("room.incremental", "true")
}

dependencies {
    // Jetpack Compose BOM 2026.12.00 + Material 3 1.5.0 (edge-to-edge parlor shell)
    val composeBom = platform("androidx.compose:compose-bom:2026.12.00") // TODO(Verify patch on Gradle sync)
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3:1.5.0") // TODO(Verify patch on Gradle sync)
    implementation("androidx.activity:activity-compose:1.11.0") // TODO(Verify patch on Gradle sync)
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.9.0") // TODO(Verify patch on Gradle sync)

    // Room local persistence (zero Firebase). TODO(Verify exact patch on Gradle sync)
    val roomVersion = "2.7.0" // TODO(Verify patch on Gradle sync)
    implementation("androidx.room:room-runtime:$roomVersion")
    implementation("androidx.room:room-ktx:$roomVersion")
    ksp("androidx.room:room-compiler:$roomVersion")

    // ONNX Runtime Android (MIT) — CPU/XNNPACK default provider for Maia-3 (5m)
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.31.1")

    // Kotlin coroutines for cancelable worker orchestration
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2") // TODO(Verify patch on Gradle sync)
}
