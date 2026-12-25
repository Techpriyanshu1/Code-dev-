package com.codedev.ide.runtime

import com.chaquo.python.Python
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File

data class ExecutionResult(
    val stdout: String,
    val stderr: String,
    val exitCode: Int,
    val durationMs: Long,
    val timedOut: Boolean = false
)

class PythonEngine {
    suspend fun executeFile(
        projectDir: File,
        scriptFile: File,
        args: List<String> = emptyList(),
        timeoutMs: Long = 10_000L
    ): ExecutionResult = withContext(Dispatchers.IO) {
        val start = System.currentTimeMillis()
        val result = withTimeoutOrNull(timeoutMs) {
            try {
                val py = Python.getInstance()
                val runner = py.getModule("codedev_runner")
                val output = runner.callAttr(
                    "run_file",
                    projectDir.absolutePath,
                    scriptFile.absolutePath,
                    args.toTypedArray()
                ).asList()
                ExecutionResult(
                    stdout = output[0].toString(),
                    stderr = output[1].toString(),
                    exitCode = output[2].toInt(),
                    durationMs = System.currentTimeMillis() - start
                )
            } catch (e: Exception) {
                ExecutionResult(
                    stdout = "",
                    stderr = e.stackTraceToString(),
                    exitCode = 1,
                    durationMs = System.currentTimeMillis() - start
                )
            }
        }
        result ?: ExecutionResult(
            stdout = "",
            stderr = "Execution timed out after ${timeoutMs / 1000}s.",
            exitCode = 124,
            durationMs = System.currentTimeMillis() - start,
            timedOut = true
        )
    }
}
