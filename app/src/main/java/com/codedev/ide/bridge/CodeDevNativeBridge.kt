package com.codedev.ide.bridge

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.os.Build
import android.webkit.JavascriptInterface
import com.chaquo.python.Python
import com.codedev.ide.runtime.PythonEngine
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

class CodeDevNativeBridge(private val context: Context) {

    private val projectsRoot: File = File(context.filesDir, "projects").apply { mkdirs() }
    private val databasesRoot: File = File(context.filesDir, "databases").apply { mkdirs() }
    private val metaFile: File = File(context.filesDir, "projects_meta.json")
    private val pythonEngine = PythonEngine()

    private val serverRunning = AtomicBoolean(false)
    private var serverSocket: ServerSocket? = null
    private var serverThread: Thread? = null
    private var serverProjectId: String? = null
    private var serverProjectName: String? = null
    private var serverPort: Int = 8080
    private var serverStartedAt: String? = null
    private val serverRequestCount = AtomicInteger(0)
    private val serverErrorCount = AtomicInteger(0)
    private val serverLogs = CopyOnWriteArrayList<JSONObject>()
    private var serverLastError: String? = null

    private val isoFormat: SimpleDateFormat
        get() = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }

    private fun nowIso(): String = isoFormat.format(Date())

    init {
        ensureSeededWorkspace()
        ensureSeededDatabase()
    }

    @JavascriptInterface
    fun invoke(action: String, payloadJson: String): String {
        return try {
            val payload = if (payloadJson.isBlank()) JSONObject() else JSONObject(payloadJson)
            val data: Any? = when (action) {
                "status" -> getStatus()
                "listProjects" -> JSONObject().put("projects", listProjectsArray())
                "createProject" -> createProject(payload)
                "updateProject" -> updateProject(payload)
                "duplicateProject" -> duplicateProject(payload)
                "deleteProject" -> deleteProject(payload)
                "importProject" -> importProject(payload)
                "listFiles" -> listFiles(payload)
                "readFile" -> readFile(payload)
                "saveFile" -> saveFile(payload)
                "createFolder" -> createFolder(payload)
                "renamePath" -> renamePath(payload)
                "deletePath" -> deletePath(payload)
                "searchProject" -> searchProject(payload)
                "runPython" -> runPython(payload)
                "runPhp" -> runPhp(payload)
                "execTerminal" -> execTerminal(payload)
                "serverStatus" -> getServerState()
                "startServer" -> startServer(payload)
                "stopServer" -> stopServer()
                "restartServer" -> restartServer(payload)
                "clearServerLogs" -> {
                    serverLogs.clear()
                    JSONObject().put("cleared", true)
                }
                "pythonPackages" -> getPythonPackages()
                "listDatabases" -> listDatabases()
                "createDatabase" -> createDatabase(payload)
                "deleteDatabase" -> deleteDatabase(payload)
                "inspectDatabase" -> inspectDatabase(payload)
                "runSqlQuery" -> runSqlQuery(payload)
                "getTableRows" -> getTableRows(payload)
                "insertTableRow" -> insertTableRow(payload)
                "deleteTableRow" -> deleteTableRow(payload)
                "createTable" -> createTable(payload)
                "dropTable" -> dropTable(payload)
                "importSql" -> importSql(payload)
                "exportDatabaseSql" -> exportDatabaseSql(payload)
                "exportProjectFiles" -> exportProjectFiles(payload)
                "buildPreviewHtml" -> buildPreviewHtml(payload)
                else -> return errorJson("Unknown native action: $action")
            }
            JSONObject().put("ok", true).put("data", data).toString()
        } catch (e: Throwable) {
            errorJson(e.message ?: e.javaClass.simpleName)
        }
    }

    fun dispose() {
        stopServer()
    }

    private fun errorJson(message: String): String =
        JSONObject().put("ok", false).put("error", message).toString()

    // -------------------------------------------------------------------------
    // Seeding
    // -------------------------------------------------------------------------

    private fun ensureSeededWorkspace() {
        val projects = loadProjectsMeta()
        if (projects.length() > 0) return

        val webId = "pixel-web-demo"
        writeProjectSeed(
            id = webId,
            name = "Pixel Web Demo",
            type = "html",
            description = "Responsive Pixel OS landing demo with HTML, CSS & JS",
            entryFile = "index.html",
            files = mapOf(
                "index.html" to """<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Pixel Web Demo</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="card">
    <span class="badge">CODE DEV · Offline</span>
    <h1>Hello from Android</h1>
    <p>Edit <code>index.html</code>, <code>style.css</code>, or <code>app.js</code> right on your phone.</p>
    <button id="tapBtn">Tap counter: <span id="count">0</span></button>
  </main>
  <script src="app.js"></script>
</body>
</html>""",
                "style.css" to """:root {
  color-scheme: light dark;
  font-family: system-ui, -apple-system, sans-serif;
}
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #f4f6fb;
  color: #111827;
  padding: 24px;
}
.card {
  max-width: 420px;
  width: 100%;
  background: #ffffff;
  border-radius: 28px;
  padding: 28px;
  box-shadow: 0 20px 45px rgba(15, 23, 42, 0.08);
}
.badge {
  display: inline-block;
  font-size: 12px;
  font-weight: 700;
  color: #2563eb;
  background: #eff6ff;
  padding: 6px 12px;
  border-radius: 999px;
}
h1 { margin: 16px 0 8px; font-size: 28px; }
p { color: #4b5563; line-height: 1.5; }
button {
  margin-top: 16px;
  border: none;
  background: #2563eb;
  color: #fff;
  font-weight: 600;
  font-size: 15px;
  padding: 12px 20px;
  border-radius: 16px;
  cursor: pointer;
}""",
                "app.js" to """let count = 0;
const btn = document.getElementById('tapBtn');
const label = document.getElementById('count');
btn?.addEventListener('click', () => {
  count += 1;
  label.textContent = String(count);
  console.log('Button tapped:', count);
});"""
            )
        )

        val pyId = "python-starter"
        writeProjectSeed(
            id = pyId,
            name = "Python Starter",
            type = "python",
            description = "On-device Python 3.11 script via Chaquopy",
            entryFile = "main.py",
            files = mapOf(
                "main.py" to """import sys
import platform

print("CODE DEV Python Runtime")
print("Version:", sys.version.split()[0])
print("Platform:", platform.platform())

squares = [n * n for n in range(1, 8)]
print("Squares:", squares)
"""
            )
        )

        val phpId = "php-local-site"
        writeProjectSeed(
            id = phpId,
            name = "PHP Local Site",
            type = "php",
            description = "PHP starter template (requires native libphp.so for on-device execution)",
            entryFile = "index.php",
            files = mapOf(
                "index.php" to (
                    "<?php\n" +
                    "\$greeting = \"Hello from CODE DEV PHP\";\n" +
                    "echo \"<h1>{\$greeting}</h1>\\n\";\n" +
                    "echo \"<p>Add libphp.so to jniLibs/<abi>/ to execute PHP directly on Android.</p>\\n\";\n"
                )
            )
        )
    }

    private fun writeProjectSeed(
        id: String,
        name: String,
        type: String,
        description: String,
        entryFile: String,
        files: Map<String, String>
    ) {
        val dir = File(projectsRoot, id)
        dir.mkdirs()
        for ((relPath, content) in files) {
            val target = resolveProjectFile(dir, relPath)
            target.parentFile?.mkdirs()
            target.writeText(content)
        }
        val ts = nowIso()
        val list = loadProjectsMeta()
        list.put(
            JSONObject()
                .put("id", id)
                .put("name", name)
                .put("type", type)
                .put("description", description)
                .put("createdAt", ts)
                .put("updatedAt", ts)
                .put("entryFile", entryFile)
                .put("lastOpenedFile", entryFile)
        )
        saveProjectsMeta(list)
    }

    private fun ensureSeededDatabase() {
        val dbFile = File(databasesRoot, "codedev_demo.sqlite")
        if (dbFile.exists()) return
        SQLiteDatabase.openOrCreateDatabase(dbFile, null).use { db ->
            db.execSQL(
                """CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    email TEXT NOT NULL,
                    role TEXT DEFAULT 'developer'
                )"""
            )
            db.execSQL(
                """CREATE TABLE IF NOT EXISTS notes (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    content TEXT,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                )"""
            )
            db.execSQL("INSERT INTO users (name, email, role) VALUES ('Aarav Mehta', 'aarav@codedev.local', 'owner')")
            db.execSQL("INSERT INTO users (name, email, role) VALUES ('Maya Lin', 'maya@codedev.local', 'maintainer')")
            db.execSQL("INSERT INTO notes (title, content) VALUES ('Welcome to SQLite Manager', 'Manage local Android SQLite databases offline right inside CODE DEV.')")
            db.execSQL("INSERT INTO notes (title, content) VALUES ('Quick Tip', 'Use the SQL tab to run CREATE, SELECT, INSERT, UPDATE, and DELETE queries.')")
        }
    }

    // -------------------------------------------------------------------------
    // Status
    // -------------------------------------------------------------------------

    private fun getPythonVersionString(): Pair<Boolean, String> {
        return try {
            val py = Python.getInstance()
            val sys = py.getModule("sys")
            val ver = sys.get("version")?.toString()?.substringBefore(" ") ?: "3.11"
            true to ver
        } catch (_: Throwable) {
            false to "Unavailable"
        }
    }

    private fun getStatus(): JSONObject {
        val (pyAvail, pyVer) = getPythonVersionString()
        val projects = listProjectsArray()
        var totalBytes = 0L
        for (i in 0 until projects.length()) {
            totalBytes += projects.getJSONObject(i).optLong("sizeBytes", 0L)
        }
        return JSONObject()
            .put(
                "python",
                JSONObject()
                    .put("available", pyAvail)
                    .put("version", pyVer)
                    .put("engine", "Chaquopy Python (On-Device)")
            )
            .put(
                "php",
                JSONObject()
                    .put("available", false)
                    .put("version", "Not bundled")
                    .put("engine", "Requires native libphp.so in jniLibs")
            )
            .put(
                "terminal",
                JSONObject()
                    .put("available", true)
                    .put("mode", "Workspace shell (Android sandbox)")
            )
            .put("server", getServerState())
            .put(
                "storage",
                JSONObject()
                    .put("workspacePath", "filesDir/projects")
                    .put("usedBytes", totalBytes)
                    .put("projectCount", projects.length())
            )
    }

    // -------------------------------------------------------------------------
    // Projects & Files
    // -------------------------------------------------------------------------

    private fun loadProjectsMeta(): JSONArray {
        return if (metaFile.exists()) {
            try {
                JSONArray(metaFile.readText())
            } catch (_: Throwable) {
                JSONArray()
            }
        } else {
            JSONArray()
        }
    }

    private fun saveProjectsMeta(arr: JSONArray) {
        metaFile.writeText(arr.toString(2))
    }

    private fun safeProjectId(raw: String): String {
        val clean = raw.trim().replace(Regex("[^A-Za-z0-9_-]"), "")
        require(clean.isNotEmpty()) { "Invalid project ID" }
        return clean
    }

    private fun getProjectDir(projectId: String): File {
        val clean = safeProjectId(projectId)
        val dir = File(projectsRoot, clean).canonicalFile
        val rootPath = projectsRoot.canonicalPath + File.separator
        require(dir.path.startsWith(rootPath)) { "Project path escapes workspace" }
        return dir
    }

    private fun resolveProjectFile(projectDir: File, rawRelPath: String): File {
        val normalized = rawRelPath.replace("\\", "/").trim().trimStart('/')
        require(normalized.isNotEmpty() && !normalized.contains("\u0000")) { "Invalid file path" }
        val rootCanon = projectDir.canonicalPath
        val target = File(projectDir, normalized).canonicalFile
        require(target.path == rootCanon || target.path.startsWith(rootCanon + File.separator)) {
            "Path traversal blocked"
        }
        return target
    }

    private fun directorySize(dir: File): Long {
        if (!dir.exists()) return 0L
        var sum = 0L
        dir.walkTopDown().forEach { if (it.isFile) sum += it.length() }
        return sum
    }

    private fun listProjectsArray(): JSONArray {
        val raw = loadProjectsMeta()
        val out = JSONArray()
        for (i in 0 until raw.length()) {
            val obj = JSONObject(raw.getJSONObject(i).toString())
            val id = obj.optString("id")
            val dir = File(projectsRoot, id)
            if (dir.exists()) {
                obj.put("sizeBytes", directorySize(dir))
                out.put(obj)
            }
        }
        return out
    }

    private fun findProjectMeta(id: String): JSONObject? {
        val clean = safeProjectId(id)
        val arr = loadProjectsMeta()
        for (i in 0 until arr.length()) {
            val obj = arr.getJSONObject(i)
            if (obj.optString("id") == clean) return obj
        }
        return null
    }

    private fun inferTypeFromFile(fileName: String): String {
        return when (fileName.substringAfterLast('.', "").lowercase(Locale.US)) {
            "py" -> "python"
            "php" -> "php"
            "html", "htm", "css", "js" -> "html"
            else -> "empty"
        }
    }

    private fun defaultStarterForFile(fileName: String): String {
        return when (fileName.substringAfterLast('.', "").lowercase(Locale.US)) {
            "html", "htm" -> """<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${fileName}</title>
</head>
<body>
  <h1>Hello from ${fileName}</h1>
</body>
</html>
"""
            "css" -> "body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  padding: 24px;\n}\n"
            "js" -> "console.log('Hello from ${fileName}');\n"
            "py" -> "print('Hello from ${fileName}')\n"
            "php" -> "<?php\necho 'Hello from ${fileName}';\n"
            "json" -> "{\n  \"name\": \"project\"\n}\n"
            "sql" -> "SELECT 1 AS ok;\n"
            else -> ""
        }
    }

    private fun createProject(payload: JSONObject): JSONObject {
        val singleFile = payload.optString("fileName").trim()
        val customFilesObj = payload.optJSONObject("files")
        val useTemplate = payload.optBoolean("useTemplate", false)

        val rawName = payload.optString("name").trim()
        val projectName = when {
            rawName.isNotEmpty() -> rawName
            singleFile.isNotEmpty() -> singleFile.substringBeforeLast('.').ifBlank { singleFile }
            else -> "New Project"
        }
        val slug = projectName.lowercase(Locale.US)
            .replace(Regex("[^a-z0-9]+"), "-")
            .trim('-')
            .ifBlank { "project" }
        val id = "$slug-${UUID.randomUUID().toString().take(6)}"
        val dir = getProjectDir(id)
        dir.mkdirs()

        val filesMap = linkedMapOf<String, String>()
        var detectedType = payload.optString("type").ifBlank { "" }

        if (customFilesObj != null && customFilesObj.length() > 0) {
            val keys = customFilesObj.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                filesMap[k] = customFilesObj.optString(k, "")
            }
            if (detectedType.isBlank()) {
                detectedType = inferTypeFromFile(filesMap.keys.first())
            }
        } else if (singleFile.isNotEmpty()) {
            // Simple mode: ONLY the requested single file!
            filesMap[singleFile] = defaultStarterForFile(singleFile)
            if (detectedType.isBlank()) {
                detectedType = inferTypeFromFile(singleFile)
            }
        } else if (useTemplate) {
            when (detectedType) {
                "python" -> {
                    filesMap["main.py"] = "print('Hello from $projectName')\n"
                    filesMap["utils.py"] = "def greet(name: str) -> str:\n    return f'Hello, {name}!'\n"
                }
                "php" -> {
                    filesMap["index.php"] = "<?php\necho '<h1>$projectName</h1>';\n"
                    filesMap["style.css"] = "body { font-family: system-ui, sans-serif; padding: 24px; }\n"
                }
                "html" -> {
                    filesMap["index.html"] = defaultStarterForFile("index.html")
                    filesMap["style.css"] = defaultStarterForFile("style.css")
                    filesMap["app.js"] = defaultStarterForFile("app.js")
                }
                else -> filesMap["notes.txt"] = ""
            }
        } else {
            val fallback = when (detectedType) {
                "python" -> "main.py"
                "php" -> "index.php"
                "html" -> "index.html"
                else -> "main.txt"
            }
            filesMap[fallback] = defaultStarterForFile(fallback)
        }

        if (detectedType.isBlank()) detectedType = "empty"

        for ((relPath, content) in filesMap) {
            val target = resolveProjectFile(dir, relPath)
            target.parentFile?.mkdirs()
            target.writeText(content)
        }

        val entryFile = filesMap.keys.first()
        val ts = nowIso()
        val meta = JSONObject()
            .put("id", id)
            .put("name", projectName)
            .put("type", detectedType)
            .put("description", payload.optString("description", ""))
            .put("createdAt", ts)
            .put("updatedAt", ts)
            .put("entryFile", entryFile)
            .put("lastOpenedFile", entryFile)
            .put("sizeBytes", directorySize(dir))

        val list = loadProjectsMeta()
        list.put(meta)
        saveProjectsMeta(list)

        return JSONObject().put("project", meta)
    }

    private fun updateProject(payload: JSONObject): JSONObject {
        val id = safeProjectId(payload.getString("id"))
        val list = loadProjectsMeta()
        for (i in 0 until list.length()) {
            val obj = list.getJSONObject(i)
            if (obj.optString("id") == id) {
                if (payload.has("name")) obj.put("name", payload.optString("name"))
                if (payload.has("description")) obj.put("description", payload.optString("description"))
                if (payload.has("lastOpenedFile")) obj.put("lastOpenedFile", payload.optString("lastOpenedFile"))
                obj.put("updatedAt", nowIso())
                saveProjectsMeta(list)
                val out = JSONObject(obj.toString())
                out.put("sizeBytes", directorySize(getProjectDir(id)))
                return JSONObject().put("project", out)
            }
        }
        error("Project not found: $id")
    }

    private fun duplicateProject(payload: JSONObject): JSONObject {
        val sourceId = safeProjectId(payload.getString("id"))
        val sourceMeta = findProjectMeta(sourceId) ?: error("Project not found: $sourceId")
        val sourceDir = getProjectDir(sourceId)
        val newId = "$sourceId-copy-${UUID.randomUUID().toString().take(4)}"
        val newDir = getProjectDir(newId)
        sourceDir.copyRecursively(newDir, overwrite = true)

        val ts = nowIso()
        val newMeta = JSONObject(sourceMeta.toString())
            .put("id", newId)
            .put("name", sourceMeta.optString("name") + " Copy")
            .put("createdAt", ts)
            .put("updatedAt", ts)
            .put("sizeBytes", directorySize(newDir))

        val list = loadProjectsMeta()
        list.put(newMeta)
        saveProjectsMeta(list)
        return JSONObject().put("project", newMeta)
    }

    private fun deleteProject(payload: JSONObject): JSONObject {
        val id = safeProjectId(payload.getString("id"))
        if (serverProjectId == id && serverRunning.get()) {
            stopServer()
        }
        val dir = getProjectDir(id)
        if (dir.exists()) dir.deleteRecursively()
        val list = loadProjectsMeta()
        val next = JSONArray()
        for (i in 0 until list.length()) {
            val obj = list.getJSONObject(i)
            if (obj.optString("id") != id) next.put(obj)
        }
        saveProjectsMeta(next)
        return JSONObject().put("deleted", id)
    }

    private fun importProject(payload: JSONObject): JSONObject {
        val name = payload.optString("name", "Imported Project").ifBlank { "Imported Project" }
        val filesObj = payload.optJSONObject("files") ?: JSONObject()
        val createPayload = JSONObject()
            .put("name", name)
            .put("files", filesObj)
        if (payload.has("type") && !payload.isNull("type")) {
            createPayload.put("type", payload.optString("type"))
        }
        return createProject(createPayload)
    }

    private fun touchProjectUpdated(projectId: String) {
        val clean = safeProjectId(projectId)
        val list = loadProjectsMeta()
        for (i in 0 until list.length()) {
            val obj = list.getJSONObject(i)
            if (obj.optString("id") == clean) {
                obj.put("updatedAt", nowIso())
                saveProjectsMeta(list)
                break
            }
        }
    }

    private fun listFiles(payload: JSONObject): JSONObject {
        val dir = getProjectDir(payload.getString("projectId"))
        require(dir.exists()) { "Project directory not found" }
        val entries = JSONArray()
        val rootPath = dir.canonicalPath + File.separator
        dir.walkTopDown()
            .filter { it.canonicalPath != dir.canonicalPath }
            .sortedWith(compareBy({ !it.isDirectory }, { it.relativeTo(dir).path.lowercase(Locale.US) }))
            .forEach { file ->
                if (file.canonicalPath.startsWith(rootPath)) {
                    val rel = file.relativeTo(dir).path.replace(File.separatorChar, '/')
                    entries.put(
                        JSONObject()
                            .put("path", rel)
                            .put("name", file.name)
                            .put("isDirectory", file.isDirectory)
                            .put("size", if (file.isFile) file.length() else 0L)
                            .put("modifiedAt", isoFormat.format(Date(file.lastModified())))
                    )
                }
            }
        return JSONObject().put("files", entries)
    }

    private fun readFile(payload: JSONObject): JSONObject {
        val dir = getProjectDir(payload.getString("projectId"))
        val rel = payload.getString("path")
        val target = resolveProjectFile(dir, rel)
        require(target.exists() && target.isFile) { "File not found: $rel" }
        return JSONObject()
            .put("path", rel.replace("\\", "/").trimStart('/'))
            .put("content", target.readText())
            .put("size", target.length())
            .put("modifiedAt", isoFormat.format(Date(target.lastModified())))
    }

    private fun saveFile(payload: JSONObject): JSONObject {
        val projectId = payload.getString("projectId")
        val dir = getProjectDir(projectId)
        val rel = payload.getString("path")
        val content = payload.optString("content", "")
        val target = resolveProjectFile(dir, rel)
        target.parentFile?.mkdirs()
        target.writeText(content)
        touchProjectUpdated(projectId)
        return JSONObject()
            .put("saved", true)
            .put("path", rel.replace("\\", "/").trimStart('/'))
            .put("size", target.length())
    }

    private fun createFolder(payload: JSONObject): JSONObject {
        val projectId = payload.getString("projectId")
        val dir = getProjectDir(projectId)
        val rel = payload.getString("path")
        val target = resolveProjectFile(dir, rel)
        target.mkdirs()
        touchProjectUpdated(projectId)
        return JSONObject().put("created", rel.replace("\\", "/").trimStart('/'))
    }

    private fun renamePath(payload: JSONObject): JSONObject {
        val projectId = payload.getString("projectId")
        val dir = getProjectDir(projectId)
        val oldRel = payload.getString("oldPath")
        val newRel = payload.getString("newPath")
        val oldFile = resolveProjectFile(dir, oldRel)
        val newFile = resolveProjectFile(dir, newRel)
        require(oldFile.exists()) { "Source path not found" }
        newFile.parentFile?.mkdirs()
        check(oldFile.renameTo(newFile)) { "Failed to rename path" }
        touchProjectUpdated(projectId)
        return JSONObject()
            .put("oldPath", oldRel)
            .put("newPath", newRel)
    }

    private fun deletePath(payload: JSONObject): JSONObject {
        val projectId = payload.getString("projectId")
        val dir = getProjectDir(projectId)
        val rel = payload.getString("path")
        val target = resolveProjectFile(dir, rel)
        require(target.canonicalPath != dir.canonicalPath) { "Cannot delete project root" }
        if (target.exists()) {
            if (target.isDirectory) target.deleteRecursively() else target.delete()
        }
        touchProjectUpdated(projectId)
        return JSONObject().put("deleted", rel)
    }

    private fun searchProject(payload: JSONObject): JSONObject {
        val dir = getProjectDir(payload.getString("projectId"))
        val query = payload.optString("q", "").trim()
        val matches = JSONArray()
        if (query.isEmpty()) return JSONObject().put("matches", matches)

        val lower = query.lowercase(Locale.US)
        dir.walkTopDown().filter { it.isFile && it.length() < 512_000L }.forEach { file ->
            if (matches.length() >= 200) return@forEach
            val rel = file.relativeTo(dir).path.replace(File.separatorChar, '/')
            try {
                file.readLines().forEachIndexed { idx, line ->
                    if (matches.length() < 200 && line.lowercase(Locale.US).contains(lower)) {
                        matches.put(
                            JSONObject()
                                .put("file", rel)
                                .put("line", idx + 1)
                                .put("text", line.trim().take(240))
                        )
                    }
                }
            } catch (_: Throwable) {
                // Skip unreadable binary files
            }
        }
        return JSONObject().put("matches", matches)
    }

    private fun exportProjectFiles(payload: JSONObject): JSONObject {
        val dir = getProjectDir(payload.getString("projectId"))
        require(dir.exists()) { "Project not found" }
        val files = JSONObject()
        dir.walkTopDown().filter { it.isFile && it.length() <= 2_000_000L }.forEach { file ->
            val rel = file.relativeTo(dir).path.replace(File.separatorChar, '/')
            files.put(rel, file.readText())
        }
        return JSONObject().put("files", files)
    }

    // -------------------------------------------------------------------------
    // Python & PHP Execution
    // -------------------------------------------------------------------------

    private fun runPython(payload: JSONObject): JSONObject {
        val projectId = payload.getString("projectId")
        val dir = getProjectDir(projectId)
        val timeoutMs = payload.optLong("timeoutMs", 10_000L).coerceIn(1_000L, 60_000L)
        val argsArr = payload.optJSONArray("args")
        val args = mutableListOf<String>()
        if (argsArr != null) {
            for (i in 0 until argsArr.length()) args.add(argsArr.optString(i))
        }

        val scriptFile: File
        var isTemp = false
        val code = payload.optString("code", "")
        val filePath = payload.optString("filePath", "")

        if (code.isNotEmpty() && payload.has("code")) {
            scriptFile = File(dir, ".codedev_run_${UUID.randomUUID().toString().take(6)}.py")
            scriptFile.writeText(code)
            isTemp = true
        } else {
            val targetRel = if (filePath.isNotEmpty()) filePath else "main.py"
            scriptFile = resolveProjectFile(dir, targetRel)
            require(scriptFile.exists()) { "Python file not found: $targetRel" }
        }

        val res = try {
            runBlocking { pythonEngine.executeFile(dir, scriptFile, args, timeoutMs) }
        } finally {
            if (isTemp) scriptFile.delete()
        }

        return JSONObject()
            .put("engine", "python")
            .put("stdout", res.stdout)
            .put("stderr", res.stderr)
            .put("exitCode", res.exitCode)
            .put("durationMs", res.durationMs)
            .put("timedOut", res.timedOut)
            .put("cancelled", false)
    }

    private fun runPhp(@Suppress("UNUSED_PARAMETER") payload: JSONObject): JSONObject {
        return JSONObject()
            .put("engine", "php")
            .put("stdout", "")
            .put(
                "stderr",
                "Native PHP execution requires libphp.so compiled for Android (arm64-v8a / x86_64) inside app/src/main/jniLibs/. PHP files can still be edited, managed, and run in the web preview."
            )
            .put("exitCode", 1)
            .put("durationMs", 0)
            .put("timedOut", false)
            .put("cancelled", false)
    }

    // -------------------------------------------------------------------------
    // Workspace Terminal Shell
    // -------------------------------------------------------------------------

    private fun execTerminal(payload: JSONObject): JSONObject {
        val projectId = payload.getString("projectId")
        val rootDir = getProjectDir(projectId)
        val rawCommand = payload.optString("command", "").trim()
        var currentRel = payload.optString("cwd", "/").replace("\\", "/")
        if (!currentRel.startsWith("/")) currentRel = "/$currentRel"

        if (rawCommand.isEmpty()) {
            return JSONObject()
                .put("stdout", "")
                .put("stderr", "")
                .put("cwd", currentRel)
                .put("exitCode", 0)
        }

        val stdoutBuf = StringBuilder()
        val stderrBuf = StringBuilder()
        var exitCode = 0
        var clearFlag = false

        val segments = splitChain(rawCommand)
        for ((op, cmdStr) in segments) {
            if (op == "&&" && exitCode != 0) continue
            val trimmed = cmdStr.trim()
            if (trimmed.isEmpty()) continue

            val redirParts = parseRedirection(trimmed)
            val tokens = tokenize(redirParts.command)
            if (tokens.isEmpty()) continue

            val cmd = tokens[0]
            val args = tokens.drop(1)
            val stepOut = StringBuilder()
            val stepErr = StringBuilder()
            val cwdFile = resolveTermPath(rootDir, currentRel, ".")

            when (cmd) {
                "clear" -> clearFlag = true
                "pwd" -> stepOut.append(currentRel).append('\n')
                "whoami" -> stepOut.append("codedev\n")
                "date" -> stepOut.append(Date().toString()).append('\n')
                "env" -> {
                    stepOut.append("USER=codedev\n")
                    stepOut.append("PWD=").append(currentRel).append('\n')
                    stepOut.append("PLATFORM=android-api-").append(Build.VERSION.SDK_INT).append('\n')
                    stepOut.append("HOME=/\n")
                }
                "which" -> {
                    val target = args.firstOrNull() ?: ""
                    when (target) {
                        "python", "python3" -> stepOut.append("chaquopy://python3.11\n")
                        "php" -> { stepErr.append("php: libphp.so not bundled in this APK\n"); exitCode = 1 }
                        else -> stepOut.append("/workspace-shell/builtin/").append(target).append('\n')
                    }
                }
                "cd" -> {
                    val targetArg = args.firstOrNull() ?: "/"
                    val nextFile = resolveTermPath(rootDir, currentRel, targetArg)
                    if (!nextFile.exists() || !nextFile.isDirectory) {
                        stepErr.append("cd: $targetArg: No such directory\n")
                        exitCode = 1
                    } else {
                        val rel = nextFile.relativeTo(rootDir).path.replace(File.separatorChar, '/')
                        currentRel = if (rel.isEmpty()) "/" else "/$rel"
                        exitCode = 0
                    }
                }
                "ls" -> {
                    val nonFlags = args.filterNot { it.startsWith("-") }
                    val target = if (nonFlags.isEmpty()) cwdFile else resolveTermPath(rootDir, currentRel, nonFlags[0])
                    if (!target.exists()) {
                        stepErr.append("ls: cannot access '${nonFlags.firstOrNull() ?: "."}': No such file or directory\n")
                        exitCode = 1
                    } else if (target.isFile) {
                        stepOut.append(target.name).append('\n')
                        exitCode = 0
                    } else {
                        val showAll = args.any { it.startsWith("-") && it.contains("a") }
                        val longFmt = args.any { it.startsWith("-") && it.contains("l") }
                        val children = (target.listFiles() ?: emptyArray())
                            .filter { showAll || !it.name.startsWith(".") }
                            .sortedWith(compareBy({ !it.isDirectory }, { it.name.lowercase(Locale.US) }))
                        if (longFmt) {
                            children.forEach {
                                val typeChar = if (it.isDirectory) "d" else "-"
                                stepOut.append("$typeChar ${it.length().toString().padStart(8)} ${it.name}${if (it.isDirectory) "/" else ""}\n")
                            }
                        } else {
                            if (children.isNotEmpty()) {
                                stepOut.append(children.joinToString("  ") { it.name + if (it.isDirectory) "/" else "" }).append('\n')
                            }
                        }
                        exitCode = 0
                    }
                }
                "mkdir" -> {
                    val names = args.filterNot { it.startsWith("-") }
                    names.forEach { name ->
                        resolveTermPath(rootDir, currentRel, name).mkdirs()
                    }
                    exitCode = 0
                }
                "touch" -> {
                    args.forEach { name ->
                        val f = resolveTermPath(rootDir, currentRel, name)
                        f.parentFile?.mkdirs()
                        if (!f.exists()) f.writeText("")
                        f.setLastModified(System.currentTimeMillis())
                    }
                    exitCode = 0
                }
                "echo" -> {
                    stepOut.append(args.joinToString(" ")).append('\n')
                    exitCode = 0
                }
                "cat" -> {
                    exitCode = 0
                    args.forEach { name ->
                        val f = resolveTermPath(rootDir, currentRel, name)
                        if (!f.exists() || !f.isFile) {
                            stepErr.append("cat: $name: No such file\n")
                            exitCode = 1
                        } else {
                            stepOut.append(f.readText())
                            if (!stepOut.endsWith("\n")) stepOut.append('\n')
                        }
                    }
                }
                "head", "tail" -> {
                    val n = 10
                    val fileName = args.lastOrNull { !it.startsWith("-") }
                    if (fileName == null) {
                        stepErr.append("$cmd: missing file operand\n"); exitCode = 1
                    } else {
                        val f = resolveTermPath(rootDir, currentRel, fileName)
                        if (!f.exists() || !f.isFile) {
                            stepErr.append("$cmd: $fileName: No such file\n"); exitCode = 1
                        } else {
                            val lines = f.readLines()
                            val slice = if (cmd == "head") lines.take(n) else lines.takeLast(n)
                            stepOut.append(slice.joinToString("\n")).append('\n')
                            exitCode = 0
                        }
                    }
                }
                "rm" -> {
                    val recursive = args.any { it.startsWith("-") && it.contains("r") }
                    val targets = args.filterNot { it.startsWith("-") }
                    exitCode = 0
                    targets.forEach { name ->
                        val f = resolveTermPath(rootDir, currentRel, name)
                        if (f.canonicalPath == rootDir.canonicalPath) {
                            stepErr.append("rm: refusing to remove workspace root\n"); exitCode = 1
                        } else if (!f.exists()) {
                            stepErr.append("rm: $name: No such file or directory\n"); exitCode = 1
                        } else if (f.isDirectory && !recursive) {
                            stepErr.append("rm: $name: is a directory (use -r)\n"); exitCode = 1
                        } else {
                            if (f.isDirectory) f.deleteRecursively() else f.delete()
                        }
                    }
                    touchProjectUpdated(projectId)
                }
                "cp", "mv" -> {
                    val targets = args.filterNot { it.startsWith("-") }
                    if (targets.size < 2) {
                        stepErr.append("$cmd: missing destination operand\n"); exitCode = 1
                    } else {
                        val src = resolveTermPath(rootDir, currentRel, targets[0])
                        var dst = resolveTermPath(rootDir, currentRel, targets[1])
                        if (!src.exists()) {
                            stepErr.append("$cmd: ${targets[0]}: No such file\n"); exitCode = 1
                        } else {
                            if (dst.isDirectory) dst = File(dst, src.name)
                            dst.parentFile?.mkdirs()
                            if (cmd == "cp") {
                                if (src.isDirectory) src.copyRecursively(dst, overwrite = true) else src.copyTo(dst, overwrite = true)
                            } else {
                                src.renameTo(dst)
                            }
                            touchProjectUpdated(projectId)
                            exitCode = 0
                        }
                    }
                }
                "find" -> {
                    val base = args.firstOrNull { !it.startsWith("-") }?.let { resolveTermPath(rootDir, currentRel, it) } ?: cwdFile
                    base.walkTopDown().forEach {
                        val rel = it.relativeTo(rootDir).path.replace(File.separatorChar, '/')
                        stepOut.append(if (rel.isEmpty()) "." else "./$rel").append('\n')
                    }
                    exitCode = 0
                }
                "grep" -> {
                    val pattern = args.firstOrNull()
                    val fileArg = args.getOrNull(1)
                    if (pattern == null || fileArg == null) {
                        stepErr.append("usage: grep <pattern> <file>\n"); exitCode = 1
                    } else {
                        val f = resolveTermPath(rootDir, currentRel, fileArg)
                        if (!f.exists() || !f.isFile) {
                            stepErr.append("grep: $fileArg: No such file\n"); exitCode = 1
                        } else {
                            f.readLines().forEachIndexed { idx, line ->
                                if (line.contains(pattern, ignoreCase = true)) {
                                    stepOut.append("${idx + 1}: $line\n")
                                }
                            }
                            exitCode = 0
                        }
                    }
                }
                "python", "python3" -> {
                    if (args.firstOrNull() == "--version" || args.firstOrNull() == "-V") {
                        val (avail, ver) = getPythonVersionString()
                        if (avail) {
                            stepOut.append("Python $ver\n"); exitCode = 0
                        } else {
                            stepErr.append("Python runtime unavailable\n"); exitCode = 1
                        }
                    } else if (args.firstOrNull() == "-c" && args.size >= 2) {
                        val pyRes = runPython(JSONObject().put("projectId", projectId).put("code", args[1]))
                        stepOut.append(pyRes.optString("stdout"))
                        stepErr.append(pyRes.optString("stderr"))
                        exitCode = pyRes.optInt("exitCode", 0)
                    } else if (args.isNotEmpty()) {
                        val script = resolveTermPath(rootDir, currentRel, args[0])
                        val relScript = script.relativeTo(rootDir).path.replace(File.separatorChar, '/')
                        val pyRes = runPython(
                            JSONObject()
                                .put("projectId", projectId)
                                .put("filePath", relScript)
                                .put("args", JSONArray(args.drop(1)))
                        )
                        stepOut.append(pyRes.optString("stdout"))
                        stepErr.append(pyRes.optString("stderr"))
                        exitCode = pyRes.optInt("exitCode", 0)
                    } else {
                        stepErr.append("Interactive REPL unavailable; run: python3 script.py or python3 -c \"print(1)\"\n")
                        exitCode = 1
                    }
                }
                "php" -> {
                    stepErr.append("php: native libphp.so is not bundled inside this APK.\n")
                    exitCode = 1
                }
                "help" -> {
                    stepOut.append("Available commands: ls, cd, pwd, mkdir, touch, cat, echo, cp, mv, rm, head, tail, find, grep, python3, php, clear, whoami, date, env, which\n")
                    exitCode = 0
                }
                else -> {
                    stepErr.append("$cmd: command not found (type 'help' for workspace shell commands)\n")
                    exitCode = 127
                }
            }

            if (redirParts.targetFile != null && stepOut.isNotEmpty()) {
                val outFile = resolveTermPath(rootDir, currentRel, redirParts.targetFile)
                outFile.parentFile?.mkdirs()
                if (redirParts.append) outFile.appendText(stepOut.toString()) else outFile.writeText(stepOut.toString())
                touchProjectUpdated(projectId)
            } else {
                stdoutBuf.append(stepOut)
            }
            stderrBuf.append(stepErr)
        }

        return JSONObject()
            .put("stdout", stdoutBuf.toString())
            .put("stderr", stderrBuf.toString())
            .put("cwd", currentRel)
            .put("clear", clearFlag)
            .put("exitCode", exitCode)
    }

    private fun resolveTermPath(rootDir: File, cwdRel: String, raw: String): File {
        val base = if (raw.startsWith("/")) {
            File(rootDir, raw.trimStart('/'))
        } else {
            val cwdClean = cwdRel.trimStart('/')
            val cwdDir = if (cwdClean.isEmpty()) rootDir else File(rootDir, cwdClean)
            File(cwdDir, raw)
        }
        val canon = base.canonicalFile
        val rootCanon = rootDir.canonicalPath
        require(canon.path == rootCanon || canon.path.startsWith(rootCanon + File.separator)) {
            "Path escapes project workspace"
        }
        return canon
    }

    private fun splitChain(input: String): List<Pair<String, String>> {
        val result = mutableListOf<Pair<String, String>>()
        val current = StringBuilder()
        var pendingOp = ""
        var quote: Char? = null
        var i = 0
        while (i < input.length) {
            val c = input[i]
            if (quote != null) {
                current.append(c)
                if (c == quote) quote = null
                i++
            } else if (c == '"' || c == '\'') {
                quote = c
                current.append(c)
                i++
            } else if (c == '&' && i + 1 < input.length && input[i + 1] == '&') {
                result.add(pendingOp to current.toString())
                current.clear()
                pendingOp = "&&"
                i += 2
            } else if (c == ';') {
                result.add(pendingOp to current.toString())
                current.clear()
                pendingOp = ";"
                i++
            } else {
                current.append(c)
                i++
            }
        }
        if (current.isNotEmpty()) result.add(pendingOp to current.toString())
        return result
    }

    private data class RedirectionResult(val command: String, val targetFile: String?, val append: Boolean)

    private fun parseRedirection(cmd: String): RedirectionResult {
        var quote: Char? = null
        var i = 0
        while (i < cmd.length) {
            val c = cmd[i]
            if (quote != null) {
                if (c == quote) quote = null
                i++
            } else if (c == '"' || c == '\'') {
                quote = c
                i++
            } else if (c == '>') {
                val append = i + 1 < cmd.length && cmd[i + 1] == '>'
                val left = cmd.substring(0, i).trim()
                val right = cmd.substring(i + if (append) 2 else 1).trim().trim('"', '\'')
                return RedirectionResult(left, right.ifEmpty { null }, append)
            } else {
                i++
            }
        }
        return RedirectionResult(cmd, null, false)
    }

    private fun tokenize(cmd: String): List<String> {
        val tokens = mutableListOf<String>()
        val current = StringBuilder()
        var quote: Char? = null
        var i = 0
        while (i < cmd.length) {
            val c = cmd[i]
            if (quote != null) {
                if (c == quote) quote = null else current.append(c)
            } else if (c == '"' || c == '\'') {
                quote = c
            } else if (c.isWhitespace()) {
                if (current.isNotEmpty()) {
                    tokens.add(current.toString())
                    current.clear()
                }
            } else {
                current.append(c)
            }
            i++
        }
        if (current.isNotEmpty()) tokens.add(current.toString())
        return tokens
    }

    // -------------------------------------------------------------------------
    // Localhost Loopback Server (127.0.0.1 only)
    // -------------------------------------------------------------------------

    private fun pushServerLog(level: String, message: String, method: String? = null, path: String? = null, status: Int? = null, durationMs: Long? = null) {
        val obj = JSONObject()
            .put("id", UUID.randomUUID().toString().take(8))
            .put("timestamp", nowIso())
            .put("level", level)
            .put("message", message)
        if (method != null) obj.put("method", method)
        if (path != null) obj.put("path", path)
        if (status != null) obj.put("statusCode", status)
        if (durationMs != null) obj.put("durationMs", durationMs)
        serverLogs.add(0, obj)
        while (serverLogs.size > 150) serverLogs.removeAt(serverLogs.size - 1)
    }

    private fun getServerState(): JSONObject {
        val logsArr = JSONArray()
        for (item in serverLogs) logsArr.put(item)
        return JSONObject()
            .put("running", serverRunning.get())
            .put("projectId", serverProjectId ?: JSONObject.NULL)
            .put("projectName", serverProjectName ?: JSONObject.NULL)
            .put("host", "127.0.0.1")
            .put("port", serverPort)
            .put("url", if (serverRunning.get()) "http://127.0.0.1:$serverPort/" else JSONObject.NULL)
            .put("startedAt", serverStartedAt ?: JSONObject.NULL)
            .put("requestCount", serverRequestCount.get())
            .put("errorCount", serverErrorCount.get())
            .put("logs", logsArr)
            .put("lastError", serverLastError ?: JSONObject.NULL)
    }

    @Synchronized
    private fun startServer(payload: JSONObject): JSONObject {
        val projectId = safeProjectId(payload.getString("projectId"))
        val requestedPort = payload.optInt("port", serverPort).coerceIn(1024, 65535)
        val projectDir = getProjectDir(projectId)
        require(projectDir.exists()) { "Project directory not found" }
        val meta = findProjectMeta(projectId)

        stopServer()

        val loopback = InetAddress.getByName("127.0.0.1")
        var boundSocket: ServerSocket? = null
        var actualPort = requestedPort
        var lastBindErr: Exception? = null
        for (candidate in listOf(requestedPort, requestedPort + 1, requestedPort + 2, 0)) {
            try {
                boundSocket = ServerSocket(candidate, 32, loopback)
                actualPort = boundSocket.localPort
                break
            } catch (e: Exception) {
                lastBindErr = e
            }
        }
        val activeSocket = boundSocket ?: run {
            val msg = lastBindErr?.message ?: "Failed to bind loopback socket"
            serverLastError = msg
            error(msg)
        }

        serverSocket = activeSocket
        serverPort = actualPort
        serverProjectId = projectId
        serverProjectName = meta?.optString("name", projectId) ?: projectId
        serverStartedAt = nowIso()
        serverRequestCount.set(0)
        serverErrorCount.set(0)
        serverLastError = null
        serverRunning.set(true)

        pushServerLog("info", "Loopback server started on http://127.0.0.1:$actualPort/ for $serverProjectName")

        serverThread = Thread({
            while (serverRunning.get() && !activeSocket.isClosed) {
                val client = try {
                    activeSocket.accept()
                } catch (_: Throwable) {
                    break
                }
                Thread { handleHttpClient(client, projectDir) }.start()
            }
        }, "CodeDev-LoopbackServer").apply {
            isDaemon = true
            start()
        }

        return getServerState()
    }

    private fun handleHttpClient(socket: Socket, docRoot: File) {
        val started = System.currentTimeMillis()
        socket.use { s ->
            try {
                s.soTimeout = 5000
                val reader = BufferedReader(InputStreamReader(s.getInputStream()))
                val reqLine = reader.readLine() ?: return
                val parts = reqLine.split(" ")
                val method = parts.getOrNull(0) ?: "GET"
                val rawTarget = parts.getOrNull(1) ?: "/"
                val cleanPath = URLDecoder.decode(rawTarget.substringBefore("?"), "UTF-8")
                val out = s.getOutputStream()

                val relName = if (cleanPath == "/" || cleanPath.isBlank()) "index.html" else cleanPath.trimStart('/')
                var target = File(docRoot, relName).canonicalFile
                val rootCanon = docRoot.canonicalPath + File.separator

                if (!target.path.startsWith(rootCanon)) {
                    val body = "403 Forbidden".toByteArray()
                    out.write("HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n".toByteArray())
                    out.write(body)
                    serverErrorCount.incrementAndGet()
                    pushServerLog("error", "Blocked path escape: $cleanPath", method, cleanPath, 403, System.currentTimeMillis() - started)
                    return
                }

                if (target.isDirectory) {
                    target = File(target, "index.html")
                }

                if (!target.exists() || !target.isFile) {
                    val body = "404 Not Found: $cleanPath".toByteArray()
                    out.write("HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n".toByteArray())
                    out.write(body)
                    serverRequestCount.incrementAndGet()
                    pushServerLog("request", "$method $cleanPath -> 404", method, cleanPath, 404, System.currentTimeMillis() - started)
                    return
                }

                val mime = mimeTypeFor(target.name)
                val bytes = target.readBytes()
                out.write("HTTP/1.1 200 OK\r\nContent-Type: $mime\r\nContent-Length: ${bytes.size}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".toByteArray())
                out.write(bytes)
                out.flush()
                serverRequestCount.incrementAndGet()
                pushServerLog("request", "$method $cleanPath -> 200", method, cleanPath, 200, System.currentTimeMillis() - started)
            } catch (e: Throwable) {
                serverErrorCount.incrementAndGet()
                pushServerLog("error", e.message ?: "Request handling error")
            }
        }
    }

    @Synchronized
    private fun stopServer(): JSONObject {
        val wasRunning = serverRunning.getAndSet(false)
        try { serverSocket?.close() } catch (_: Throwable) {}
        serverSocket = null
        serverThread = null
        if (wasRunning) {
            pushServerLog("info", "Loopback server stopped")
        }
        return getServerState()
    }

    @Synchronized
    private fun restartServer(payload: JSONObject): JSONObject {
        val projectId = payload.optString("projectId").ifBlank { serverProjectId ?: "" }
        require(projectId.isNotEmpty()) { "No project selected for server" }
        val port = if (payload.has("port")) payload.optInt("port", serverPort) else serverPort
        return startServer(JSONObject().put("projectId", projectId).put("port", port))
    }

    private fun mimeTypeFor(fileName: String): String = when (fileName.substringAfterLast('.', "").lowercase(Locale.US)) {
        "html", "htm" -> "text/html; charset=utf-8"
        "css" -> "text/css; charset=utf-8"
        "js", "mjs" -> "application/javascript; charset=utf-8"
        "json" -> "application/json; charset=utf-8"
        "svg" -> "image/svg+xml"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "webp" -> "image/webp"
        "gif" -> "image/gif"
        "woff2" -> "font/woff2"
        "wasm" -> "application/wasm"
        "txt", "md", "py", "php", "sql" -> "text/plain; charset=utf-8"
        else -> "application/octet-stream"
    }

    // -------------------------------------------------------------------------
    // Python Packages
    // -------------------------------------------------------------------------

    private fun getPythonPackages(): JSONObject {
        val (avail, ver) = getPythonVersionString()
        val stdlib = JSONArray()
        if (avail) {
            try {
                val py = Python.getInstance()
                val builtins = py.getModule("builtins")
                val sys = py.getModule("sys")
                val names = builtins.callAttr("sorted", sys.get("stdlib_module_names")).asList()
                for (item in names) {
                    stdlib.put(item.toString())
                }
            } catch (_: Throwable) {
                listOf("json", "math", "os", "sys", "re", "sqlite3", "datetime", "collections", "pathlib", "random", "urllib", "http")
                    .forEach { stdlib.put(it) }
            }
        }
        return JSONObject()
            .put("pythonVersion", ver)
            .put("pipAvailable", false)
            .put("stdlibModules", stdlib)
            .put("installedPackages", JSONArray())
    }

    // -------------------------------------------------------------------------
    // phpMyAdmin SQLite 3 Manager (Native Android SQLiteDatabase)
    // -------------------------------------------------------------------------

    private fun validateDbName(raw: String): String {
        val clean = raw.trim()
        require(clean.matches(Regex("^[A-Za-z0-9_]{1,40}$"))) {
            "Database name must use letters, numbers, or underscores (1–40 chars)"
        }
        return clean
    }

    private fun validateIdentifier(raw: String, label: String): String {
        val clean = raw.trim()
        require(clean.matches(Regex("^[A-Za-z_][A-Za-z0-9_]{0,63}$"))) {
            "Invalid $label identifier: '$clean'"
        }
        return clean
    }

    private fun dbFileFor(name: String): File {
        val clean = validateDbName(name)
        return File(databasesRoot, "$clean.sqlite")
    }

    private fun sqliteVersionString(): String {
        val temp = File(databasesRoot, "codedev_demo.sqlite")
        return try {
            SQLiteDatabase.openOrCreateDatabase(temp, null).use { db ->
                db.rawQuery("SELECT sqlite_version()", null).use { c ->
                    if (c.moveToFirst()) c.getString(0) else "Android SQLite"
                }
            }
        } catch (_: Throwable) {
            "Android SQLite"
        }
    }

    private fun listDatabases(): JSONObject {
        val files = (databasesRoot.listFiles() ?: emptyArray())
            .filter { it.isFile && it.name.endsWith(".sqlite") }
            .sortedBy { it.name.lowercase(Locale.US) }

        val arr = JSONArray()
        for (f in files) {
            val dbName = f.name.removeSuffix(".sqlite")
            val tableCount = try {
                SQLiteDatabase.openDatabase(f.absolutePath, null, SQLiteDatabase.OPEN_READONLY).use { db ->
                    db.rawQuery(
                        "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'android_metadata'",
                        null
                    ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
                }
            } catch (_: Throwable) {
                0
            }
            arr.put(
                JSONObject()
                    .put("name", dbName)
                    .put("fileName", f.name)
                    .put("sizeBytes", f.length())
                    .put("tableCount", tableCount)
                    .put("modifiedAt", isoFormat.format(Date(f.lastModified())))
            )
        }
        return JSONObject()
            .put("databases", arr)
            .put("sqliteVersion", sqliteVersionString())
    }

    private fun createDatabase(payload: JSONObject): JSONObject {
        val name = validateDbName(payload.getString("name"))
        val file = dbFileFor(name)
        require(!file.exists()) { "Database '$name' already exists" }
        SQLiteDatabase.openOrCreateDatabase(file, null).use {
            it.rawQuery("PRAGMA user_version", null).close()
        }
        return JSONObject().put("created", name)
    }

    private fun deleteDatabase(payload: JSONObject): JSONObject {
        val name = validateDbName(payload.getString("name"))
        val file = dbFileFor(name)
        require(file.exists()) { "Database '$name' not found" }
        file.delete()
        return JSONObject().put("deleted", name)
    }

    private fun inspectDatabase(payload: JSONObject): JSONObject {
        val file = dbFileFor(payload.getString("name"))
        require(file.exists()) { "Database not found" }
        val tables = JSONArray()
        SQLiteDatabase.openDatabase(file.absolutePath, null, SQLiteDatabase.OPEN_READONLY).use { db ->
            val tableNames = mutableListOf<String>()
            db.rawQuery(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'android_metadata' ORDER BY name",
                null
            ).use { c ->
                while (c.moveToNext()) tableNames.add(c.getString(0))
            }
            for (t in tableNames) {
                val rowCount = db.rawQuery("SELECT COUNT(*) FROM \"$t\"", null).use { c ->
                    if (c.moveToFirst()) c.getInt(0) else 0
                }
                val cols = JSONArray()
                db.rawQuery("PRAGMA table_info(\"$t\")", null).use { c ->
                    while (c.moveToNext()) {
                        cols.put(
                            JSONObject()
                                .put("cid", c.getInt(0))
                                .put("name", c.getString(1))
                                .put("type", c.getString(2) ?: "")
                                .put("notnull", c.getInt(3))
                                .put("dflt_value", if (c.isNull(4)) JSONObject.NULL else c.getString(4))
                                .put("pk", c.getInt(5))
                        )
                    }
                }
                tables.put(
                    JSONObject()
                        .put("name", t)
                        .put("rowCount", rowCount)
                        .put("columns", cols)
                )
            }
        }
        return JSONObject()
            .put("tables", tables)
            .put("sqliteVersion", sqliteVersionString())
    }

    private fun cursorValueToJson(c: android.database.Cursor, index: Int): Any {
        return when (c.getType(index)) {
            android.database.Cursor.FIELD_TYPE_NULL -> JSONObject.NULL
            android.database.Cursor.FIELD_TYPE_INTEGER -> c.getLong(index)
            android.database.Cursor.FIELD_TYPE_FLOAT -> c.getDouble(index)
            android.database.Cursor.FIELD_TYPE_BLOB -> "[BLOB ${c.getBlob(index).size}B]"
            else -> c.getString(index) ?: ""
        }
    }

    private fun runSqlQuery(payload: JSONObject): JSONObject {
        val file = dbFileFor(payload.getString("name"))
        require(file.exists()) { "Database not found" }
        val sql = payload.optString("sql", "").trim()
        val started = System.currentTimeMillis()
        if (sql.isEmpty()) {
            return JSONObject()
                .put("ok", false)
                .put("columns", JSONArray())
                .put("rows", JSONArray())
                .put("rowCount", 0)
                .put("message", "")
                .put("error", "SQL query is empty")
                .put("durationMs", 0)
        }

        return try {
            val colsArr = JSONArray()
            val rowsArr = JSONArray()
            var message = "Query executed successfully."
            var rowCount = 0

            SQLiteDatabase.openDatabase(file.absolutePath, null, SQLiteDatabase.OPEN_READWRITE).use { db ->
                val statements = splitSqlStatements(sql)
                for (stmt in statements) {
                    val clean = stmt.trim()
                    if (clean.isEmpty()) continue
                    val upper = clean.uppercase(Locale.US)
                    val returnsRows = upper.startsWith("SELECT") || upper.startsWith("PRAGMA") || upper.startsWith("WITH") || upper.startsWith("EXPLAIN")
                    if (returnsRows) {
                        db.rawQuery(clean, null).use { c ->
                            colsArr.putAllReset(c.columnNames)
                            while (c.moveToNext() && rowsArr.length() < 500) {
                                val row = JSONArray()
                                for (i in 0 until c.columnCount) row.put(cursorValueToJson(c, i))
                                rowsArr.put(row)
                            }
                            rowCount = rowsArr.length()
                            message = "$rowCount row(s) returned."
                        }
                    } else {
                        db.execSQL(clean)
                        message = "Statement executed successfully."
                    }
                }
            }

            JSONObject()
                .put("ok", true)
                .put("columns", colsArr)
                .put("rows", rowsArr)
                .put("rowCount", rowCount)
                .put("message", message)
                .put("durationMs", System.currentTimeMillis() - started)
        } catch (e: Throwable) {
            JSONObject()
                .put("ok", false)
                .put("columns", JSONArray())
                .put("rows", JSONArray())
                .put("rowCount", 0)
                .put("message", "")
                .put("error", e.message ?: "SQL error")
                .put("durationMs", System.currentTimeMillis() - started)
        }
    }

    private fun JSONArray.putAllReset(names: Array<String>) {
        while (length() > 0) remove(length() - 1)
        names.forEach { put(it) }
    }

    private fun splitSqlStatements(sql: String): List<String> {
        val out = mutableListOf<String>()
        val cur = StringBuilder()
        var inSingle = false
        var inDouble = false
        var i = 0
        while (i < sql.length) {
            val c = sql[i]
            when {
                c == '\'' && !inDouble -> { inSingle = !inSingle; cur.append(c) }
                c == '"' && !inSingle -> { inDouble = !inDouble; cur.append(c) }
                c == ';' && !inSingle && !inDouble -> {
                    if (cur.toString().isNotBlank()) out.add(cur.toString().trim())
                    cur.clear()
                }
                else -> cur.append(c)
            }
            i++
        }
        if (cur.toString().isNotBlank()) out.add(cur.toString().trim())
        return out
    }

    private fun getTableRows(payload: JSONObject): JSONObject {
        val file = dbFileFor(payload.getString("name"))
        val table = validateIdentifier(payload.getString("table"), "table")
        val limit = payload.optInt("limit", 100).coerceIn(1, 500)
        val offset = payload.optInt("offset", 0).coerceAtLeast(0)
        val cols = JSONArray()
        val rows = JSONArray()
        var total = 0

        SQLiteDatabase.openDatabase(file.absolutePath, null, SQLiteDatabase.OPEN_READONLY).use { db ->
            total = db.rawQuery("SELECT COUNT(*) FROM \"$table\"", null).use { c ->
                if (c.moveToFirst()) c.getInt(0) else 0
            }
            db.rawQuery("SELECT rowid AS __rowid, * FROM \"$table\" LIMIT ? OFFSET ?", arrayOf(limit.toString(), offset.toString())).use { c ->
                for (name in c.columnNames) cols.put(name)
                while (c.moveToNext()) {
                    val row = JSONArray()
                    for (i in 0 until c.columnCount) row.put(cursorValueToJson(c, i))
                    rows.put(row)
                }
            }
        }
        return JSONObject()
            .put("columns", cols)
            .put("rows", rows)
            .put("total", total)
    }

    private fun insertTableRow(payload: JSONObject): JSONObject {
        val file = dbFileFor(payload.getString("name"))
        val table = validateIdentifier(payload.getString("table"), "table")
        val valuesObj = payload.getJSONObject("values")
        val cv = ContentValues()
        val keys = valuesObj.keys()
        while (keys.hasNext()) {
            val col = validateIdentifier(keys.next(), "column")
            when {
                valuesObj.isNull(col) -> cv.putNull(col)
                valuesObj.opt(col) is Number -> {
                    val num = valuesObj.get(col) as Number
                    if (num is Double || num is Float) cv.put(col, num.toDouble()) else cv.put(col, num.toLong())
                }
                else -> cv.put(col, valuesObj.optString(col))
            }
        }
        val rowid = SQLiteDatabase.openDatabase(file.absolutePath, null, SQLiteDatabase.OPEN_READWRITE).use { db ->
            db.insertOrThrow("\"$table\"", null, cv)
        }
        return JSONObject().put("rowid", rowid)
    }

    private fun deleteTableRow(payload: JSONObject): JSONObject {
        val file = dbFileFor(payload.getString("name"))
        val table = validateIdentifier(payload.getString("table"), "table")
        val rowid = payload.getLong("rowid")
        val count = SQLiteDatabase.openDatabase(file.absolutePath, null, SQLiteDatabase.OPEN_READWRITE).use { db ->
            db.delete("\"$table\"", "rowid = ?", arrayOf(rowid.toString()))
        }
        return JSONObject().put("deleted", count > 0)
    }

    private fun createTable(payload: JSONObject): JSONObject {
        val file = dbFileFor(payload.getString("name"))
        val tableName = validateIdentifier(payload.getString("tableName"), "table")
        val colsArr = payload.getJSONArray("columns")
        require(colsArr.length() > 0) { "At least one column is required" }

        val defs = mutableListOf<String>()
        for (i in 0 until colsArr.length()) {
            val col = colsArr.getJSONObject(i)
            val colName = validateIdentifier(col.getString("name"), "column")
            val rawType = col.optString("type", "TEXT").uppercase(Locale.US)
            val safeType = if (rawType in setOf("INTEGER", "TEXT", "REAL", "BLOB", "NUMERIC")) rawType else "TEXT"
            val parts = mutableListOf("\"$colName\"", safeType)
            if (col.optBoolean("primaryKey", false)) {
                parts.add("PRIMARY KEY")
                if (col.optBoolean("autoIncrement", false) && safeType == "INTEGER") {
                    parts.add("AUTOINCREMENT")
                }
            }
            if (col.optBoolean("notNull", false)) parts.add("NOT NULL")
            defs.add(parts.joinToString(" "))
        }
        val sql = "CREATE TABLE \"$tableName\" (${defs.joinToString(", ")})"
        SQLiteDatabase.openDatabase(file.absolutePath, null, SQLiteDatabase.OPEN_READWRITE).use { db ->
            db.execSQL(sql)
        }
        return JSONObject().put("created", tableName)
    }

    private fun dropTable(payload: JSONObject): JSONObject {
        val file = dbFileFor(payload.getString("name"))
        val table = validateIdentifier(payload.getString("table"), "table")
        SQLiteDatabase.openDatabase(file.absolutePath, null, SQLiteDatabase.OPEN_READWRITE).use { db ->
            db.execSQL("DROP TABLE IF EXISTS \"$table\"")
        }
        return JSONObject().put("dropped", table)
    }

    private fun importSql(payload: JSONObject): JSONObject {
        val file = dbFileFor(payload.getString("name"))
        val sql = payload.optString("sql", "")
        SQLiteDatabase.openDatabase(file.absolutePath, null, SQLiteDatabase.OPEN_READWRITE).use { db ->
            db.beginTransaction()
            try {
                for (stmt in splitSqlStatements(sql)) {
                    val clean = stmt.trim()
                    if (clean.isNotEmpty()) db.execSQL(clean)
                }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
        }
        return JSONObject().put("imported", true)
    }

    private fun exportDatabaseSql(payload: JSONObject): JSONObject {
        val name = validateDbName(payload.getString("name"))
        val file = dbFileFor(name)
        require(file.exists()) { "Database not found" }
        val dump = StringBuilder("-- CODE DEV SQLite Dump: $name\nBEGIN TRANSACTION;\n")
        SQLiteDatabase.openDatabase(file.absolutePath, null, SQLiteDatabase.OPEN_READONLY).use { db ->
            val tables = mutableListOf<Pair<String, String>>()
            db.rawQuery(
                "SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'android_metadata' ORDER BY name",
                null
            ).use { c ->
                while (c.moveToNext()) tables.add(c.getString(0) to (c.getString(1) ?: ""))
            }
            for ((tName, createSql) in tables) {
                if (createSql.isNotBlank()) dump.append(createSql).append(";\n")
                db.rawQuery("SELECT * FROM \"$tName\"", null).use { c ->
                    val colNames = c.columnNames.joinToString(", ") { "\"$it\"" }
                    while (c.moveToNext()) {
                        val vals = (0 until c.columnCount).joinToString(", ") { i ->
                            when (c.getType(i)) {
                                android.database.Cursor.FIELD_TYPE_NULL -> "NULL"
                                android.database.Cursor.FIELD_TYPE_INTEGER -> c.getLong(i).toString()
                                android.database.Cursor.FIELD_TYPE_FLOAT -> c.getDouble(i).toString()
                                else -> "'" + (c.getString(i) ?: "").replace("'", "''") + "'"
                            }
                        }
                        dump.append("INSERT INTO \"$tName\" ($colNames) VALUES ($vals);\n")
                    }
                }
            }
        }
        dump.append("COMMIT;\n")
        return JSONObject().put("sql", dump.toString()).put("fileName", "$name.sql")
    }

    // -------------------------------------------------------------------------
    // Offline HTML Preview Builder (inlines local CSS/JS + console bridge)
    // -------------------------------------------------------------------------

    private fun buildPreviewHtml(payload: JSONObject): JSONObject {
        val projectId = payload.getString("projectId")
        val dir = getProjectDir(projectId)
        val requested = payload.optString("filePath", "").trim()
        val meta = findProjectMeta(projectId)
        val targetRel = when {
            requested.isNotEmpty() -> requested
            meta != null -> meta.optString("entryFile", "index.html")
            else -> "index.html"
        }

        val targetFile = try {
            resolveProjectFile(dir, targetRel)
        } catch (_: Throwable) {
            resolveProjectFile(dir, "index.html")
        }

        if (!targetFile.exists() || !targetFile.isFile) {
            return JSONObject()
                .put("file", targetRel)
                .put(
                    "html",
                    "<!doctype html><html><body style='font-family:system-ui;padding:24px;'><h3>Preview file not found: ${targetRel}</h3></body></html>"
                )
        }

        val ext = targetFile.extension.lowercase(Locale.US)
        var html = if (ext == "html" || ext == "htm") {
            targetFile.readText()
        } else {
            val escaped = targetFile.readText()
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
            "<!doctype html><html><body style='font-family:monospace;white-space:pre-wrap;padding:20px;'>$escaped</body></html>"
        }

        val baseDir = targetFile.parentFile ?: dir

        // Inline local <link rel="stylesheet" href="...">
        val cssLinkRegex = Regex("""<link[^>]*href=["']([^"']+)["'][^>]*>""", RegexOption.IGNORE_CASE)
        html = cssLinkRegex.replace(html) { match ->
            val tag = match.value
            val href = match.groupValues[1]
            if (!tag.lowercase(Locale.US).contains("stylesheet") || href.startsWith("http") || href.startsWith("//") || href.startsWith("data:")) {
                tag
            } else {
                try {
                    val cssFile = resolveProjectFile(dir, File(baseDir, href).relativeTo(dir).path)
                    if (cssFile.exists() && cssFile.isFile) "<style>\n${cssFile.readText()}\n</style>" else tag
                } catch (_: Throwable) {
                    tag
                }
            }
        }

        // Inline local <script src="..."></script>
        val scriptRegex = Regex("""<script[^>]*src=["']([^"']+)["'][^>]*>\s*</script>""", RegexOption.IGNORE_CASE)
        html = scriptRegex.replace(html) { match ->
            val src = match.groupValues[1]
            if (src.startsWith("http") || src.startsWith("//") || src.startsWith("data:")) {
                match.value
            } else {
                try {
                    val jsFile = resolveProjectFile(dir, File(baseDir, src).relativeTo(dir).path)
                    if (jsFile.exists() && jsFile.isFile) "<script>\n${jsFile.readText()}\n</script>" else match.value
                } catch (_: Throwable) {
                    match.value
                }
            }
        }

        val bridgeScript = """<script>(function(){
  const send = (level, args) => {
    try {
      parent.postMessage({ source: 'codedev-preview', level, message: args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ') }, '*');
    } catch (_) {}
  };
  ['log','warn','error','info'].forEach(lv => {
    const orig = console[lv];
    console[lv] = function(...args){ send(lv, args); orig && orig.apply(console, args); };
  });
  window.addEventListener('error', e => send('error', [e.message + (e.lineno ? ' (line ' + e.lineno + ')' : '')]));
})();</script>"""

        html = if (html.contains("</head>", ignoreCase = true)) {
            Regex("</head>", RegexOption.IGNORE_CASE).replaceFirst(
                html,
                Regex.escapeReplacement("$bridgeScript\n</head>")
            )
        } else {
            bridgeScript + "\n" + html
        }

        return JSONObject().put("html", html).put("file", targetRel)
    }
}
