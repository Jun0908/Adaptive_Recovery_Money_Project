plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

val relayPort = providers.gradleProperty("blueTruthRelayPort").orElse("8772").get().toInt()
require(relayPort in 1..65535) { "blueTruthRelayPort must be a valid TCP port" }

android {
    namespace = "org.xrpl.bluetoothdemo"
    compileSdk = 36

    defaultConfig {
        applicationId = "org.xrpl.bluetoothdemo"
        minSdk = 23
        targetSdk = 36
        versionCode = 1
        versionName = "0.1"
        buildConfigField("String", "RELIEF_CLAIM_URL", "\"http://127.0.0.1:$relayPort/api/relief/claim\"")
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation("com.journeyapps:zxing-android-embedded:4.3.0") {
        exclude(group = "com.google.zxing", module = "core")
    }
    implementation("com.google.zxing:core:3.3.3")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.compose.material3:material3:1.3.2")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250107")
}
