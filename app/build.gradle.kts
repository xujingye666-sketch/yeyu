import java.util.Properties
import javax.inject.Inject

plugins {
    alias(libs.plugins.android.application)
}

val localProperties = Properties().apply {
    val localFile = rootProject.file("local.properties")
    if (localFile.isFile) {
        localFile.reader(Charsets.UTF_8).use(::load)
    }
}

val signingStorePath = localProperties.getProperty("yeyu.signing.storeFile")
val signingStorePassword = localProperties.getProperty("yeyu.signing.storePassword")
val signingKeyAlias = localProperties.getProperty("yeyu.signing.keyAlias")
val signingKeyPassword = localProperties.getProperty("yeyu.signing.keyPassword")
val hasOriginalSigning = listOf(
    signingStorePath,
    signingStorePassword,
    signingKeyAlias,
    signingKeyPassword
).all { !it.isNullOrBlank() }

android {
    namespace = "com.yeyu.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.yeyu.app"
        minSdk = 33
        targetSdk = 35
        versionCode = 388
        versionName = "1.2.7"
    }

    signingConfigs {
        if (hasOriginalSigning) {
            create("original") {
                storeFile = file(requireNotNull(signingStorePath))
                storePassword = requireNotNull(signingStorePassword)
                keyAlias = requireNotNull(signingKeyAlias)
                keyPassword = requireNotNull(signingKeyPassword)
            }
        }
    }

    buildTypes {
        release {
            if (hasOriginalSigning) {
                signingConfig = signingConfigs.getByName("original")
            }
            // Takes out what the network library brings along unused; the app's own classes stay as written.
            isMinifyEnabled = true
            proguardFiles("shrink-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // The APK ships the built web assets only; src/main/assets is their source (see buildWebAssets).
    sourceSets.getByName("main").assets.setSrcDirs(emptyList<Any>())
}

abstract class BuildWebAssets : DefaultTask() {
    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val sourceAssets: DirectoryProperty

    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val buildTools: ConfigurableFileCollection

    @get:Internal
    abstract val projectRoot: DirectoryProperty

    @get:OutputDirectory
    abstract val outputDir: DirectoryProperty

    @get:Inject
    abstract val execOperations: ExecOperations

    @TaskAction
    fun build() {
        execOperations.exec {
            workingDir = projectRoot.get().asFile
            commandLine(
                "node", "tools/packaging/build_web_assets.js",
                "--source", sourceAssets.get().asFile.absolutePath,
                "--out", outputDir.get().asFile.absolutePath
            )
        }
    }
}

val buildWebAssets = tasks.register<BuildWebAssets>("buildWebAssets") {
    group = "build"
    description = "Merges and minifies src/main/assets into the WebView assets the APK ships (needs Node and npm ci)."
    sourceAssets.set(layout.projectDirectory.dir("src/main/assets"))
    buildTools.from(
        rootProject.file("tools/packaging"),
        rootProject.file("tools/qa/classic_globals.js"),
        rootProject.file("tools/qa/protected_prompts.js"),
        rootProject.file("tools/fixtures/protected_prompt_manifest.json"),
        rootProject.file("package-lock.json"),
        rootProject.file("node_modules/esbuild/package.json")
    )
    projectRoot.set(rootProject.layout.projectDirectory)
    outputDir.set(layout.buildDirectory.dir("generated/webAssets"))
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(buildWebAssets, BuildWebAssets::outputDir)
    }
}
tasks.configureEach {
    if (name == "packageRelease") {
        check(hasOriginalSigning) {
            "Original Yeyu signing settings are missing from local.properties."
        }
    }
}

dependencies { implementation("com.squareup.okhttp3:okhttp:4.12.0") }
