# ProGuard / R8 keep rules for Levi's Castle (Android arm64-v8a).
# TODO(Verify keep rules on release build with Gradle + NDK r28+ + real UniFFI bindings)

# Preserve UniFFI JNA/JNI generated Rust FFI bindings and structs (uniffi = 0.33.0)
-keep class uniffi.chess_core.** { *; }
-keepclassmembers class uniffi.chess_core.** { *; }

# Preserve JNI Stockfish in-process bridge signatures invoked from C++ (libstockfish19.so)
-keep class com.leviscastle.engine.StockfishEngineBridge {
    *;
}

# Preserve ONNX Runtime Android Java/JNI bridge
-keep class ai.onnxruntime.** { *; }

# Preserve Room entities & generated database adapters
-keep class * extends androidx.room.RoomDatabase
-keep @androidx.room.Entity class * { *; }
-keep @androidx.room.Dao interface * { *; }
