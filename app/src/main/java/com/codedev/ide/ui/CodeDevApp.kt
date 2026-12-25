package com.codedev.ide.ui

import android.webkit.WebView
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.codedev.ide.runtime.PythonEngine
import kotlinx.coroutines.launch
import java.io.File

enum class IdeTab(val label: String, val icon: androidx.compose.ui.graphics.vector.ImageVector) {
    HOME("Home", Icons.Outlined.Home),
    PROJECTS("Projects", Icons.Outlined.Folder),
    EDITOR("Editor", Icons.Outlined.Code),
    TERMINAL("Terminal", Icons.Outlined.Terminal),
    SETTINGS("Settings", Icons.Outlined.Settings)
}

@Composable
fun CodeDevApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val workspaceDir = remember { File(context.filesDir, "projects").apply { mkdirs() } }
    val pythonEngine = remember { PythonEngine() }

    var selectedTab by remember { mutableStateOf(IdeTab.HOME) }
    var projects by remember { mutableStateOf(workspaceDir.listFiles()?.filter { it.isDirectory }?.sortedBy { it.name } ?: emptyList()) }
    var activeProject by remember { mutableStateOf<File?>(projects.firstOrNull()) }
    var activeFile by remember { mutableStateOf<File?>(null) }
    var editorText by remember { mutableStateOf("") }
    var outputText by remember { mutableStateOf("Ready. Open a .py or .html file and tap Run.") }
    var showPreview by remember { mutableStateOf(false) }

    fun refreshProjects() {
        projects = workspaceDir.listFiles()?.filter { it.isDirectory }?.sortedBy { it.name } ?: emptyList()
    }

    fun openFile(file: File) {
        activeFile = file
        editorText = if (file.exists()) file.readText() else ""
        showPreview = false
        selectedTab = IdeTab.EDITOR
    }

    Scaffold(
        bottomBar = {
            NavigationBar {
                IdeTab.entries.forEach { tab ->
                    NavigationBarItem(
                        selected = selectedTab == tab,
                        onClick = { selectedTab = tab },
                        icon = { Icon(tab.icon, contentDescription = tab.label) },
                        label = { Text(tab.label) }
                    )
                }
            }
        }
    ) { padding ->
        Box(modifier = Modifier.fillMaxSize().padding(padding)) {
            when (selectedTab) {
                IdeTab.HOME -> HomeScreen(
                    projectCount = projects.size,
                    recentProjects = projects.take(5),
                    onOpenProject = { dir ->
                        activeProject = dir
                        val first = dir.listFiles()?.firstOrNull { it.isFile }
                        if (first != null) openFile(first) else selectedTab = IdeTab.EDITOR
                    },
                    onGoProjects = { selectedTab = IdeTab.PROJECTS },
                    onGoTerminal = { selectedTab = IdeTab.TERMINAL }
                )

                IdeTab.PROJECTS -> ProjectsScreen(
                    projects = projects,
                    workspaceDir = workspaceDir,
                    onCreated = { dir, file ->
                        refreshProjects()
                        activeProject = dir
                        openFile(file)
                    },
                    onOpen = { dir ->
                        activeProject = dir
                        val first = dir.listFiles()?.firstOrNull { it.isFile }
                        if (first != null) openFile(first) else selectedTab = IdeTab.EDITOR
                    },
                    onDelete = { dir ->
                        dir.deleteRecursively()
                        refreshProjects()
                        if (activeProject == dir) {
                            activeProject = null
                            activeFile = null
                        }
                    }
                )

                IdeTab.EDITOR -> EditorScreen(
                    project = activeProject,
                    activeFile = activeFile,
                    editorText = editorText,
                    outputText = outputText,
                    showPreview = showPreview,
                    onTextChange = { editorText = it },
                    onSelectFile = { openFile(it) },
                    onSave = {
                        activeFile?.let {
                            it.writeText(editorText)
                            outputText = "Saved ${it.name}"
                        }
                    },
                    onTogglePreview = { showPreview = !showPreview },
                    onRun = {
                        val file = activeFile ?: return@EditorScreen
                        val proj = activeProject ?: workspaceDir
                        file.writeText(editorText)
                        if (file.name.endsWith(".py", ignoreCase = true)) {
                            outputText = "Running Python..."
                            scope.launch {
                                val res = pythonEngine.executeFile(proj, file)
                                outputText = buildString {
                                    if (res.stdout.isNotEmpty()) append(res.stdout)
                                    if (res.stderr.isNotEmpty()) append("\n").append(res.stderr)
                                    append("\n[Exit ${res.exitCode} · ${res.durationMs}ms]")
                                }.trim()
                            }
                        } else if (file.name.endsWith(".html", ignoreCase = true) || file.name.endsWith(".htm", ignoreCase = true)) {
                            showPreview = true
                        } else {
                            outputText = "Saved ${file.name}. Use .py to run Python or .html to preview."
                        }
                    }
                )

                IdeTab.TERMINAL -> TerminalScreen(
                    projectDir = activeProject ?: workspaceDir,
                    pythonEngine = pythonEngine
                )

                IdeTab.SETTINGS -> SettingsScreen()
            }
        }
    }
}

@Composable
private fun HomeScreen(
    projectCount: Int,
    recentProjects: List<File>,
    onOpenProject: (File) -> Unit,
    onGoProjects: () -> Unit,
    onGoTerminal: () -> Unit
) {
    Column(
        modifier = Modifier.fillMaxSize().padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text("CODE DEV", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text(
            "Your complete development environment, directly on Android.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Workspace", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("$projectCount project(s) · Python 3.11 ready offline", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Button(onClick = onGoProjects, shape = RoundedCornerShape(50)) { Text("Projects") }
            OutlinedButton(onClick = onGoTerminal, shape = RoundedCornerShape(50)) { Text("Terminal") }
        }
        Text("Recent Projects", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(recentProjects) { dir ->
                ElevatedCard(onClick = { onOpenProject(dir) }, shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                    Text(dir.name, modifier = Modifier.padding(16.dp), fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}

@Composable
private fun ProjectsScreen(
    projects: List<File>,
    workspaceDir: File,
    onCreated: (File, File) -> Unit,
    onOpen: (File) -> Unit,
    onDelete: (File) -> Unit
) {
    var fileName by remember { mutableStateOf("") }
    Column(modifier = Modifier.fillMaxSize().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Projects", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = fileName,
                onValueChange = { fileName = it },
                placeholder = { Text("File name (e.g. main.py)") },
                singleLine = true,
                modifier = Modifier.weight(1f)
            )
            Button(
                onClick = {
                    val clean = fileName.trim().replace("/", "_")
                    if (clean.isNotEmpty()) {
                        val slug = clean.replace(Regex("[^a-zA-Z0-9_-]"), "-").take(28).ifEmpty { "project" }
                        val dir = File(workspaceDir, "$slug-${System.currentTimeMillis() % 10000}").apply { mkdirs() }
                        val target = File(dir, clean).apply { writeText("") }
                        fileName = ""
                        onCreated(dir, target)
                    }
                },
                shape = RoundedCornerShape(50)
            ) { Text("Create") }
        }
        Text(
            "Creates only the file name you enter—no extra HTML, CSS, or JS files.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(projects) { dir ->
                Card(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(dir.name, fontWeight = FontWeight.SemiBold)
                            Text("${dir.listFiles()?.size ?: 0} file(s)", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            TextButton(onClick = { onOpen(dir) }) { Text("Open") }
                            TextButton(onClick = { onDelete(dir) }) { Text("Delete") }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun EditorScreen(
    project: File?,
    activeFile: File?,
    editorText: String,
    outputText: String,
    showPreview: Boolean,
    onTextChange: (String) -> Unit,
    onSelectFile: (File) -> Unit,
    onSave: () -> Unit,
    onTogglePreview: () -> Unit,
    onRun: () -> Unit
) {
    Column(modifier = Modifier.fillMaxSize().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(activeFile?.name ?: "No file open", fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Monospace)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                TextButton(onClick = onSave) { Text("Save") }
                TextButton(onClick = onTogglePreview) { Text(if (showPreview) "Code" else "Preview") }
                Button(onClick = onRun, shape = RoundedCornerShape(50)) { Text("Run") }
            }
        }
        val files = project?.listFiles()?.filter { it.isFile }?.sortedBy { it.name } ?: emptyList()
        if (files.size > 1) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                files.take(4).forEach { f ->
                    FilterChip(selected = activeFile == f, onClick = { onSelectFile(f) }, label = { Text(f.name) })
                }
            }
        }
        if (showPreview && activeFile != null) {
            AndroidView(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                factory = { ctx ->
                    WebView(ctx).apply {
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        loadDataWithBaseURL(
                            "file://${activeFile.parentFile?.absolutePath}/",
                            editorText,
                            "text/html",
                            "UTF-8",
                            null
                        )
                    }
                },
                update = { view ->
                    view.loadDataWithBaseURL(
                        "file://${activeFile.parentFile?.absolutePath}/",
                        editorText,
                        "text/html",
                        "UTF-8",
                        null
                    )
                }
            )
        } else {
            OutlinedTextField(
                value = editorText,
                onValueChange = onTextChange,
                textStyle = LocalTextStyle.current.copy(fontFamily = FontFamily.Monospace),
                modifier = Modifier.weight(1f).fillMaxWidth()
            )
        }
        Surface(tonalElevation = 2.dp, shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth().heightIn(min = 90.dp, max = 160.dp)) {
            Text(outputText, modifier = Modifier.padding(12.dp), fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun TerminalScreen(projectDir: File, pythonEngine: PythonEngine) {
    val scope = rememberCoroutineScope()
    var cwd by remember { mutableStateOf(projectDir) }
    var command by remember { mutableStateOf("") }
    var log by remember { mutableStateOf("Code Dev Shell — pwd, ls, cd, mkdir, touch, cat, rm, python3 <file>") }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Terminal", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Surface(tonalElevation = 2.dp, shape = RoundedCornerShape(20.dp), modifier = Modifier.weight(1f).fillMaxWidth()) {
            Text(log, modifier = Modifier.padding(14.dp), fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.bodySmall)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = command,
                onValueChange = { command = it },
                placeholder = { Text("Enter command...") },
                singleLine = true,
                modifier = Modifier.weight(1f)
            )
            Button(
                onClick = {
                    val raw = command.trim()
                    if (raw.isEmpty()) return@Button
                    command = ""
                    val parts = raw.split(Regex("\\s+"))
                    val cmd = parts[0]
                    val arg = parts.getOrNull(1) ?: ""
                    when (cmd) {
                        "pwd" -> log += "\n$ $raw\n${cwd.absolutePath}"
                        "ls" -> log += "\n$ $raw\n" + (cwd.listFiles()?.joinToString("  ") { it.name + if (it.isDirectory) "/" else "" } ?: "")
                        "mkdir" -> { File(cwd, arg).mkdirs(); log += "\n$ $raw" }
                        "touch" -> { File(cwd, arg).createNewFile(); log += "\n$ $raw" }
                        "cat" -> { val f = File(cwd, arg); log += "\n$ $raw\n" + (if (f.exists()) f.readText() else "Not found") }
                        "rm" -> { File(cwd, arg).deleteRecursively(); log += "\n$ $raw" }
                        "cd" -> {
                            val next = if (arg == "..") cwd.parentFile ?: projectDir else File(cwd, arg)
                            if (next.exists() && next.isDirectory) cwd = next
                            log += "\n$ $raw"
                        }
                        "python", "python3" -> {
                            val f = File(cwd, arg)
                            if (f.exists()) {
                                scope.launch {
                                    val r = pythonEngine.executeFile(cwd, f)
                                    log += "\n$ $raw\n${r.stdout}${r.stderr}"
                                }
                            } else {
                                log += "\n$ $raw\nFile not found: $arg"
                            }
                        }
                        "clear" -> log = ""
                        else -> log += "\n$ $raw\nUnsupported command: $cmd"
                    }
                },
                shape = RoundedCornerShape(50)
            ) { Text("Run") }
        }
    }
}

@Composable
private fun SettingsScreen() {
    Column(modifier = Modifier.fillMaxSize().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Settings", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Card(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("CODE DEV v1.0.0", fontWeight = FontWeight.SemiBold)
                Text("Creator & Owner: u30216997", style = MaterialTheme.typography.bodySmall)
                Text("Core Engineering Contributor: Code Dev Architecture Team", style = MaterialTheme.typography.bodySmall)
                Text("Runtime: Embedded Python 3.11 (Chaquopy 17.2.0) · Offline WebView", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
